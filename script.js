// Reuse the legacy wallpaper's storage slot so migration can replace it in one write.
const settingsKey = "launchspace.appearance";
const appearanceKey = settingsKey;
const panelStorageKey = "launchspace.panels";
const shortcutKeyPrefix = "launchspace.shortcuts.";

const searchForm = document.querySelector(".search-form");
const searchInput = document.getElementById("search-query");
const searchHistory = document.getElementById("search-history");
const recentQueries = document.getElementById("recent-queries");
const searchHistoryStatus = document.getElementById("search-history-status");
const searchHistoryKey = "launchspace.search-history";
const searchHistoryLimit = 25;
let searchPending = false;

function readSearchHistory() {
  try {
    const entries = JSON.parse(localStorage.getItem(searchHistoryKey));
    if (Array.isArray(entries)) {
      return entries.filter(query => typeof query === "string" && query.trim()).slice(0, searchHistoryLimit);
    }
  } catch {
    // Search remains available when local history cannot be read.
  }
  return [];
}

function refreshSearchHistory() {
  const queries = readSearchHistory();
  recentQueries.replaceChildren();
  for (const query of queries) {
    const item = document.createElement("li");
    const runSearch = actionButton(query, "", () => {
      searchInput.value = query;
      searchForm.requestSubmit();
    });
    item.append(runSearch);
    recentQueries.append(item);
  }
  searchHistory.hidden = queries.length === 0;
  if (searchHistory.hidden) {
    searchHistory.open = false;
  }
}

searchForm.addEventListener("submit", async event => {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (!query || searchPending) {
    return;
  }

  searchPending = true;
  try {
    await navigator.locks.request(searchHistoryKey, () => {
      const previous = readSearchHistory().filter(entry => entry !== query);
      localStorage.setItem(searchHistoryKey, JSON.stringify([query, ...previous].slice(0, searchHistoryLimit)));
    });
  } catch {
    // A storage failure should still allow the search to go through.
  } finally {
    searchInput.value = query;
    searchForm.submit();
    searchPending = false;
  }
});

document.getElementById("clear-search-history").addEventListener("click", async () => {
  try {
    await navigator.locks.request(searchHistoryKey, () => localStorage.removeItem(searchHistoryKey));
    searchHistoryStatus.textContent = "";
    refreshSearchHistory();
    searchInput.focus();
  } catch {
    searchHistoryStatus.textContent = "Could not clear recent searches. Try again.";
  }
});

function storedSnapshot(raw) {
  try {
    const saved = JSON.parse(raw);
    return saved?.version === 1 && saved.values ? saved.values : null;
  } catch {
    return null;
  }
}

function readSettings() {
  const raw = localStorage.getItem(settingsKey);
  const snapshot = storedSnapshot(raw);
  if (snapshot) {
    return snapshot;
  }

  const values = { [appearanceKey]: raw, [panelStorageKey]: localStorage.getItem(panelStorageKey) };
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith(shortcutKeyPrefix)) {
      values[key] = localStorage.getItem(key);
    }
  }
  return values;
}

function writeSettings(values) {
  localStorage.setItem(settingsKey, JSON.stringify({ version: 1, values }));
}

const shortcutEditor = document.getElementById("shortcut-editor");
const shortcutForm = document.getElementById("shortcut-form");
const labelInput = shortcutForm.elements.label;
const urlInput = shortcutForm.elements.url;
const iconInput = shortcutForm.elements.icon;
const shortcutPanelSelect = document.getElementById("shortcut-panel");
const shortcutPanelField = document.getElementById("shortcut-panel-field");
const addShortcutButton = document.getElementById("add-shortcut");
const editorStatus = document.getElementById("shortcut-editor-status");
const saveButton = shortcutForm.querySelector('[type="submit"]');
const cancelButton = document.getElementById("cancel-shortcut");
let activeEdit;

function httpUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.href;
    }
  } catch {
    // Invalid URLs are handled by the form or ignored when reading storage.
  }
}

function readShortcuts(key, defaults, settings = readSettings()) {
  const saved = settings[key];
  if (saved != null) {
    try {
      const entries = JSON.parse(saved);
      if (Array.isArray(entries)) {
        return entries.filter(entry =>
          typeof entry?.label === "string" && entry.label.trim() &&
          typeof entry.url === "string" && httpUrl(entry.url)
        );
      }
    } catch {
      // Restore the starter list if the saved JSON is unreadable.
    }
  }
  return defaults;
}

function actionButton(text, label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  if (label) {
    button.setAttribute("aria-label", label);
  }
  button.addEventListener("click", onClick);
  return button;
}

function renderShortcutIcon(link, icon, url, label) {
  const badge = document.createElement("span");
  badge.className = "shortcut-icon";
  badge.setAttribute("aria-hidden", "true");
  link.append(badge);

  if (typeof icon === "string" && icon.trim()) {
    badge.textContent = icon;
    return;
  }

  const site = new URL(url);
  const bundled = SHORTCUT_SITE_ICONS.get(site.hostname);
  const sources = [new URL("/favicon.ico", site.origin).href];
  if (bundled) {
    sources.unshift(`icons/${bundled}.png`);
  }
  const hostname = site.hostname.replace(/\.$/, "");
  const publicHost = /\.[a-z][a-z0-9-]*$/i.test(hostname) &&
    !/\.(?:localhost|local|internal|lan|home|corp|test|invalid|example|onion|arpa)$/i.test(hostname);
  if (publicHost && !site.port) {
    const lookup = new URL("https://www.google.com/s2/favicons");
    lookup.searchParams.set("domain", hostname);
    lookup.searchParams.set("sz", "64");
    sources.push(lookup.href);
  }

  badge.classList.add("shortcut-icon--site", "shortcut-icon--fallback");
  badge.dataset.initial = Array.from(label.trim())[0].toUpperCase();
  const image = document.createElement("img");
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("load", () => {
    badge.classList.remove("shortcut-icon--fallback");
    badge.replaceChildren(image);
  }, { once: true });
  let sourceIndex = 0;
  image.addEventListener("error", () => {
    sourceIndex++;
    if (badge.isConnected && sourceIndex < sources.length) {
      image.src = sources[sourceIndex];
    }
  });
  image.src = sources[sourceIndex];
}

const shortcutFieldTitles = { label: "Rename shortcut", url: "Change shortcut URL", icon: "Change shortcut icon" };

function populateShortcutPanels() {
  shortcutPanelSelect.replaceChildren(...Array.from(panels.children, panel =>
    new Option(panel.querySelector(".panel-title").textContent, panel.id)
  ));
}

function openEditor(edit = null) {
  const field = edit?.field;
  const shortcut = edit?.entries?.[edit.index];
  activeEdit = edit;
  document.getElementById("shortcut-editor-title").textContent =
    shortcutFieldTitles[field] ??
    (edit ? `Add shortcut to ${edit.manager.panel.querySelector(".panel-title").textContent}` : "Add shortcut");
  shortcutForm.reset();
  labelInput.setCustomValidity("");
  urlInput.setCustomValidity("");
  labelInput.value = shortcut?.label ?? "";
  urlInput.value = shortcut?.url ?? "";
  iconInput.value = shortcut?.icon ?? "";
  shortcutPanelField.hidden = Boolean(edit);
  shortcutPanelSelect.disabled = Boolean(edit);
  if (!edit) {
    populateShortcutPanels();
  }
  for (const input of [labelInput, urlInput, iconInput]) {
    input.closest(".shortcut-field").hidden = Boolean(field && field !== input.name);
  }
  editorStatus.textContent = "";
  shortcutEditor.showModal();
  (field ? shortcutForm.elements.namedItem(field) : labelInput).focus();
}

addShortcutButton.addEventListener("click", () => openEditor());
labelInput.addEventListener("input", () => labelInput.setCustomValidity(""));
urlInput.addEventListener("input", () => urlInput.setCustomValidity(""));
cancelButton.addEventListener("click", () => shortcutEditor.close());
shortcutEditor.addEventListener("cancel", event => {
  if (saveButton.disabled) {
    event.preventDefault();
  }
});

shortcutForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (saveButton.disabled) {
    return;
  }
  const label = labelInput.value.trim();
  const url = httpUrl(urlInput.value.trim());
  const icon = iconInput.value.trim();
  labelInput.setCustomValidity(label ? "" : "Enter a shortcut label.");
  urlInput.setCustomValidity(url ? "" : "Enter an HTTP or HTTPS URL.");
  if (!shortcutForm.reportValidity()) {
    return;
  }

  const manager = activeEdit?.manager ?? shortcutManagers.get(shortcutPanelSelect.value);
  if (!manager) {
    populateShortcutPanels();
    editorStatus.textContent = "Choose a panel and try again.";
    shortcutPanelSelect.focus();
    return;
  }
  const shortcuts = activeEdit?.entries ?? manager.entries;
  const index = activeEdit?.index ?? shortcuts.length;
  const next = [...shortcuts];
  next[index] = { label, url };
  if (icon) {
    next[index].icon = icon;
  }
  saveButton.disabled = true;
  cancelButton.disabled = true;
  try {
    const saved = await manager.save(shortcuts, next, "Shortcut saved.");
    if (saved === null) {
      editorStatus.textContent = "Could not save the shortcut. Try again.";
      return;
    }
    shortcutEditor.close();
    if (saved) {
      manager.panel.open = true;
      saved.children[index]?.querySelector("a")?.focus();
    }
  } finally {
    saveButton.disabled = false;
    cancelButton.disabled = false;
  }
});

const shortcutMenu = document.getElementById("shortcut-menu");
const settingsMenu = document.getElementById("settings-menu");
let shortcutMenuTarget;
let draggedShortcut;
let dropMarker;

async function saveShortcutChanges(changes, message) {
  try {
    return await navigator.locks.request(settingsKey, () => {
      const settings = readSettings();
      const names = readPanelNames(settings);
      for (const { manager, previous } of changes) {
        const current = readShortcuts(manager.key, manager.defaults, settings);
        if (!names.has(manager.panel.id) || JSON.stringify(current) !== JSON.stringify(previous)) {
          refreshSettings(settings);
          panelStatus.textContent = "Shortcuts changed in another tab. Try again.";
          return false;
        }
      }
      for (const { manager, next } of changes) {
        settings[manager.key] = JSON.stringify(next);
      }
      writeSettings(settings);
      for (const { manager, next } of changes) {
        manager.render(next);
      }
      panelStatus.textContent = message;
      return true;
    });
  } catch {
    panelStatus.textContent = "Could not save shortcuts. Try again.";
    return null;
  }
}

function openShortcutMenu(target, x, y) {
  if (shortcutMenu.matches(":popover-open")) {
    shortcutMenu.hidePopover();
  }
  shortcutMenuTarget = target;
  for (const item of shortcutMenu.querySelectorAll("button")) {
    item.hidden = (item.id === "add-panel-shortcut") !== Boolean(target.panelMenu);
  }
  shortcutMenu.setAttribute("aria-label", target.panelMenu ? "Panel actions" : "Shortcut actions");
  target.link.focus({ preventScroll: true });
  shortcutMenu.showPopover();
  const { offsetWidth, offsetHeight } = shortcutMenu;
  shortcutMenu.style.left = `${Math.max(4, Math.min(x, document.documentElement.clientWidth - offsetWidth - 4))}px`;
  shortcutMenu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - offsetHeight - 4))}px`;
  shortcutMenu.querySelector("button:not([hidden])").focus();
}

shortcutMenu.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button || !shortcutMenuTarget) {
    return;
  }
  const { manager, entries, index, link } = shortcutMenuTarget;
  shortcutMenu.hidePopover();
  if (!link.isConnected) {
    return;
  }
  if (button.id === "add-panel-shortcut") {
    openEditor({ manager });
    return;
  }
  if (button.dataset.shortcutField) {
    openEditor({ entries, index, manager, field: button.dataset.shortcutField });
    return;
  }
  const next = entries.filter((_, position) => position !== index);
  if (await manager.save(entries, next, "Shortcut deleted.")) {
    const neighbor = manager.grid.children[Math.min(index, next.length - 1)];
    (neighbor?.querySelector("a") ?? addShortcutButton).focus();
  }
});

shortcutMenu.addEventListener("keydown", event => {
  const items = Array.from(shortcutMenu.querySelectorAll("button:not([hidden])"));
  const current = items.indexOf(document.activeElement);
  const next = {
    ArrowDown: (current + 1) % items.length,
    ArrowUp: (current + items.length - 1) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (next !== undefined) {
    event.preventDefault();
    items[next].focus();
  }
});

function clearDropMarker() {
  dropMarker?.classList.remove("drop-before", "drop-after", "drop-empty");
  dropMarker = null;
}

function endShortcutDrag() {
  draggedShortcut?.link.classList.remove("dragging");
  draggedShortcut = null;
  document.body.classList.remove("dragging-shortcut");
  clearDropMarker();
}

function shortcutDropPosition(grid, x, y) {
  let nearest;
  let distance = Infinity;
  for (const [index, tile] of Array.from(grid.children).entries()) {
    const bounds = tile.getBoundingClientRect();
    const dx = Math.max(bounds.left - x, x - bounds.right, 0);
    const dy = Math.max(bounds.top - y, y - bounds.bottom, 0);
    const candidate = dx ** 2 + dy ** 2;
    if (candidate < distance) {
      distance = candidate;
      const after = y > bounds.bottom || (y >= bounds.top && x >= (bounds.left + bounds.right) / 2);
      nearest = { index: index + Number(after), tile, marker: after ? "drop-after" : "drop-before" };
    }
  }
  return nearest ?? { index: 0, tile: grid, marker: "drop-empty" };
}

async function moveShortcut(source, destination, insertionIndex) {
  const { manager, entries, index } = source;
  const remaining = [...entries];
  const [shortcut] = remaining.splice(index, 1);
  const samePanel = manager === destination;
  const target = samePanel ? remaining : [...destination.entries];
  const targetIndex = samePanel && insertionIndex > index ? insertionIndex - 1 : insertionIndex;
  if (samePanel && targetIndex === index) {
    return;
  }
  target.splice(targetIndex, 0, shortcut);
  const changes = [{ manager, previous: entries, next: remaining }];
  if (!samePanel) {
    changes.push({ manager: destination, previous: destination.entries, next: target });
  }
  if (await saveShortcutChanges(changes, "Shortcut moved.")) {
    destination.grid.children[targetIndex]?.querySelector("a")?.focus({ preventScroll: true });
  }
}

function setupShortcuts(panel, defaults) {
  const grid = panel.querySelector(".shortcut-grid");
  const count = panel.querySelector(".panel-count");
  const key = shortcutKeyPrefix + panel.id;
  const manager = { panel, grid, key, defaults, entries: defaults, render, refresh, save };

  async function save(previous, next, message) {
    const saved = await saveShortcutChanges([{ manager, previous, next }], message);
    return saved ? grid : saved;
  }

  function render(entries) {
    manager.entries = entries;
    count.textContent = `${entries.length} ${entries.length === 1 ? "shortcut" : "shortcuts"}`;
    grid.replaceChildren();
    entries.forEach(({ label, url, icon }, index) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      renderShortcutIcon(link, icon, url, label);
      const title = document.createElement("span");
      title.textContent = label;
      link.append(title);
      link.href = url;
      link.draggable = true;
      link.setAttribute("aria-haspopup", "menu");
      link.setAttribute("aria-keyshortcuts", "Shift+ArrowLeft Shift+ArrowRight");
      const target = { manager, index, entries, link };
      link.addEventListener("contextmenu", event => {
        event.preventDefault();
        const bounds = link.getBoundingClientRect();
        openShortcutMenu(target, event.clientX || bounds.left, event.clientY || bounds.bottom);
      });
      link.addEventListener("keydown", event => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          event.preventDefault();
          const bounds = link.getBoundingClientRect();
          openShortcutMenu(target, bounds.left, bounds.bottom);
        } else if (event.shiftKey && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.preventDefault();
          const insertion = event.key === "ArrowLeft" ? Math.max(0, index - 1) : Math.min(entries.length, index + 2);
          void moveShortcut(target, manager, insertion);
        }
      });
      link.addEventListener("dragstart", event => {
        draggedShortcut = target;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("application/x-launchspace-shortcut", String(index));
        link.classList.add("dragging");
        document.body.classList.add("dragging-shortcut");
      });
      link.addEventListener("dragend", endShortcutDrag);
      item.append(link);
      grid.append(item);
    });
  }

  grid.addEventListener("dragover", event => {
    if (!draggedShortcut) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const { tile, marker } = shortcutDropPosition(grid, event.clientX, event.clientY);
    clearDropMarker();
    dropMarker = tile;
    tile.classList.add(marker);
  });
  grid.addEventListener("dragleave", event => {
    if (!grid.contains(event.relatedTarget)) {
      clearDropMarker();
    }
  });
  grid.addEventListener("drop", event => {
    if (!draggedShortcut) {
      return;
    }
    event.preventDefault();
    const source = draggedShortcut;
    const { index } = shortcutDropPosition(grid, event.clientX, event.clientY);
    endShortcutDrag();
    void moveShortcut(source, manager, index);
  });

  function refresh(settings) {
    try {
      render(readShortcuts(key, defaults, settings));
    } catch {
      render(defaults);
      panelStatus.textContent = "Saved shortcuts are unavailable.";
    }
  }

  refresh();
  return manager;
}

settingsMenu.addEventListener("click", event => {
  if (event.target.closest("button") && settingsMenu.matches(":popover-open")) {
    settingsMenu.hidePopover();
  }
}, { capture: true });

const panels = document.querySelector(".panels");
const starterPanels = new Map(Array.from(panels.children, panel => [
  panel.id, panel.querySelector("summary").textContent,
]));
const shortcutManagers = new Map();
const panelEditor = document.getElementById("panel-editor");
const panelForm = document.getElementById("panel-form");
const panelNameInput = document.getElementById("panel-name");
const panelStatus = document.getElementById("panel-status");
const panelEditorStatus = document.getElementById("panel-editor-status");
const addPanelButton = document.getElementById("add-panel");
const cancelPanelButton = document.getElementById("cancel-panel");
const savePanelButton = panelForm.querySelector('[type="submit"]');
let panelBeingRenamed;

function isPanelId(id) {
  return typeof id === "string" && (starterPanels.has(id) || /^panel-[0-9a-f-]{36}$/.test(id));
}

function readPanelNames(settings = readSettings()) {
  const saved = settings[panelStorageKey];
  const names = new Map(starterPanels);
  if (saved == null) {
    return names;
  }
  try {
    for (const [id, name] of Object.entries(JSON.parse(saved) ?? {})) {
      if (isPanelId(id) && typeof name === "string" && name.trim()) {
        names.set(id, name);
      }
    }
  } catch {
    // Use the starter panels if the saved names are unreadable.
  }
  return names;
}

function openPanelEditor(panel) {
  panelBeingRenamed = panel;
  document.getElementById("panel-editor-title").textContent = panel ? "Rename panel" : "Add panel";
  panelNameInput.value = panel?.querySelector(".panel-title").textContent ?? "";
  panelNameInput.setCustomValidity("");
  panelEditorStatus.textContent = "";
  panelEditor.showModal();
}

function renderPanels(names) {
  for (const panel of Array.from(panels.children)) {
    if (!names.has(panel.id)) {
      shortcutManagers.delete(panel.id);
      panel.remove();
    }
  }

  let index = 0;
  for (const [id, name] of names) {
    let panel = document.getElementById(id);
    if (!panel) {
      panel = document.createElement("details");
      panel.id = id;
      panel.className = "panel";
      panel.open = true;
      const grid = document.createElement("ul");
      grid.className = "shortcut-grid";
      panel.append(document.createElement("summary"), grid);
    }
    if (panels.children[index] !== panel) {
      panels.insertBefore(panel, panels.children[index] ?? null);
    }
    index++;
    if (!shortcutManagers.has(id)) {
      const summary = panel.querySelector("summary");
      const title = document.createElement("span");
      title.className = "panel-title";
      title.id = `${id}-title`;
      summary.setAttribute("aria-labelledby", title.id);
      const heading = document.createElement("span");
      heading.className = "panel-heading";
      const details = document.createElement("span");
      details.className = "panel-summary-end";
      const count = document.createElement("span");
      count.className = "panel-count";
      count.id = `${id}-count`;
      summary.setAttribute("aria-describedby", count.id);
      const chevron = document.createElement("span");
      chevron.className = "panel-chevron";
      chevron.setAttribute("aria-hidden", "true");
      const rename = actionButton("", "Rename " + name, event => {
        event.stopPropagation();
        event.preventDefault();
        openPanelEditor(panel);
      });
      rename.className = "rename-panel";
      rename.title = "Rename panel";
      const pencil = document.createElement("img");
      pencil.src = "icons/edit.svg";
      pencil.alt = "";
      rename.append(pencil);
      heading.append(title, rename);
      details.append(count, chevron);
      summary.replaceChildren(heading, details);
      const manager = setupShortcuts(panel, DEFAULT_SHORTCUTS[id] ?? []);
      shortcutManagers.set(id, manager);
      summary.title = "Right-click to add a shortcut to this panel";
      summary.setAttribute("aria-haspopup", "menu");
      const panelMenu = { manager, link: summary, panelMenu: true };
      const showPanelMenu = event => {
        event.preventDefault();
        const bounds = summary.getBoundingClientRect();
        openShortcutMenu(panelMenu, event.clientX || bounds.left, event.clientY || bounds.bottom);
      };
      summary.addEventListener("contextmenu", showPanelMenu);
      summary.addEventListener("keydown", event => {
        if (event.target === summary && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) {
          showPanelMenu(event);
        }
      });
    }
    panel.querySelector(".panel-title").textContent = name;
    panel.querySelector(".rename-panel").setAttribute("aria-label", "Rename " + name);
  }
}

function refreshPanels(settings) {
  try {
    renderPanels(readPanelNames(settings));
  } catch {
    renderPanels(starterPanels);
    panelStatus.textContent = "Saved panels are unavailable.";
  }
}

addPanelButton.addEventListener("click", () => openPanelEditor());
panelNameInput.addEventListener("input", () => panelNameInput.setCustomValidity(""));
cancelPanelButton.addEventListener("click", () => panelEditor.close());
panelEditor.addEventListener("cancel", event => {
  if (savePanelButton.disabled) {
    event.preventDefault();
  }
});

panelForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (savePanelButton.disabled) {
    return;
  }
  const name = panelNameInput.value.trim();
  panelNameInput.setCustomValidity(name ? "" : "Enter a panel name.");
  if (!panelForm.reportValidity()) {
    return;
  }

  const existingId = panelBeingRenamed?.id;
  const id = existingId ?? `panel-${crypto.randomUUID()}`;
  savePanelButton.disabled = true;
  cancelPanelButton.disabled = true;
  try {
    const saved = await navigator.locks.request(settingsKey, () => {
      const settings = readSettings();
      const current = readPanelNames(settings);
      if (existingId && !current.has(existingId)) {
        return;
      }
      current.set(id, name);
      settings[panelStorageKey] = JSON.stringify(Object.fromEntries(current));
      writeSettings(settings);
      renderPanels(current);
      return true;
    });
    if (!saved) {
      panelEditorStatus.textContent = "This panel is no longer available.";
      return;
    }
    panelEditor.close();
    panelStatus.textContent = existingId ? "Panel renamed." : "Panel added.";
    document.getElementById(id).querySelector(existingId ? ".rename-panel" : "summary").focus();
  } catch {
    panelEditorStatus.textContent = "Could not save the panel. Try again.";
  } finally {
    savePanelButton.disabled = false;
    cancelPanelButton.disabled = false;
  }
});

const appearanceEditor = document.getElementById("appearance-editor");
const appearanceForm = document.getElementById("appearance-form");
const themeInput = document.getElementById("appearance-theme");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const supportedThemes = ["system", "light", "dark"];
let selectedTheme = "system";
const wallpaperInput = document.getElementById("wallpaper-file");
const resetWallpaper = document.getElementById("reset-wallpaper");
const spacingInput = document.getElementById("shortcut-spacing");
const iconSizeInput = document.getElementById("shortcut-icon-size");
const transparencyInput = document.getElementById("panel-transparency");
const spacingValue = document.getElementById("spacing-value");
const iconSizeValue = document.getElementById("icon-size-value");
const transparencyValue = document.getElementById("transparency-value");
const appearanceStatus = document.getElementById("appearance-status");
const cancelAppearance = document.getElementById("cancel-appearance");
const saveAppearance = appearanceForm.querySelector('[type="submit"]');
const defaultAppearance = {
  theme: "system",
  wallpaper: "",
  spacing: Number(spacingInput.defaultValue),
  iconSize: Number(iconSizeInput.defaultValue),
  transparency: Number(transparencyInput.defaultValue),
};
const wallpaperData = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const maxWallpaperBytes = 2_000_000;
const rotatingWallpapers = ["coastal-headlands.webp", "desert-at-dusk.webp"];
const wallpaperRotationKey = "launchspace.wallpaper-rotation";
let appearanceAtOpen = defaultAppearance;

async function chooseRotatingWallpaper() {
  let index;
  try {
    index = await navigator.locks.request(wallpaperRotationKey, () => {
      const saved = Number(localStorage.getItem(wallpaperRotationKey));
      const current = Number.isInteger(saved) && saved >= 0 ? saved % rotatingWallpapers.length : 0;
      localStorage.setItem(wallpaperRotationKey, String((current + 1) % rotatingWallpapers.length));
      return current;
    });
  } catch {
    index = Math.floor(Math.random() * rotatingWallpapers.length);
  }
  document.documentElement.style.setProperty(
    "--rotating-wallpaper",
    `url("wallpapers/${rotatingWallpapers[index]}")`,
  );
}

function savedRange(value, input) {
  return Number.isInteger(value) && value >= Number(input.min) && value <= Number(input.max)
    ? value
    : Number(input.defaultValue);
}

function readAppearance(settings = readSettings()) {
  const raw = settings[appearanceKey];
  try {
    const saved = JSON.parse(raw);
    return {
      theme: supportedThemes.includes(saved?.theme) ? saved.theme : defaultAppearance.theme,
      wallpaper: typeof saved?.wallpaper === "string" && wallpaperData.test(saved.wallpaper)
        ? saved.wallpaper
        : "",
      spacing: savedRange(saved?.spacing, spacingInput),
      iconSize: savedRange(saved?.iconSize, iconSizeInput),
      transparency: savedRange(saved?.transparency, transparencyInput),
    };
  } catch {
    return defaultAppearance;
  }
}

function applyTheme(theme) {
  selectedTheme = theme;
  const mode = theme === "system" ? (systemTheme.matches ? "dark" : "light") : theme;
  const root = document.documentElement;
  if (root.dataset.theme === mode) {
    return;
  }
  root.dataset.theme = mode;
  const iconBase = `icons/launchspace-${mode}`;
  document.getElementById("launchspace-logo").src = `${iconBase}-128.png`;
  globalThis.chrome?.action?.setIcon({ path: { 16: `${iconBase}-16.png`, 32: `${iconBase}-32.png` } })
    ?.catch(error => console.warn("Could not update the toolbar icon.", error));
}

systemTheme.addEventListener("change", () => applyTheme(selectedTheme));

function applyAppearance({ wallpaper, spacing, iconSize, transparency, theme }) {
  applyTheme(theme);
  const style = document.documentElement.style;
  style.setProperty("--shortcut-gap", `${spacing}px`);
  style.setProperty("--shortcut-icon-size", `${iconSize}px`);
  style.setProperty("--panel-opacity", `${100 - transparency}%`);
  if (wallpaper) {
    style.setProperty("--custom-wallpaper", `url("${wallpaper}")`);
  } else {
    style.removeProperty("--custom-wallpaper");
  }
}

function refreshAppearance(settings) {
  try {
    applyAppearance(readAppearance(settings));
  } catch {
    applyAppearance(defaultAppearance);
  }
}

function updateAppearanceValues() {
  spacingValue.value = `${spacingInput.value} px`;
  iconSizeValue.value = `${iconSizeInput.value} px`;
  transparencyValue.value = `${transparencyInput.value}%`;
}

function decodeWallpaper(data) {
  const image = new Image();
  image.src = data;
  return image.decode();
}

function encodeWallpaper(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("error", reject);
    reader.addEventListener("load", async () => {
      try {
        await decodeWallpaper(reader.result);
        resolve(reader.result);
      } catch (error) {
        reject(error);
      }
    });
    reader.readAsDataURL(file);
  });
}

document.getElementById("open-appearance").addEventListener("click", () => {
  appearanceForm.reset();
  try {
    appearanceAtOpen = readAppearance();
    appearanceStatus.textContent = appearanceAtOpen.wallpaper ? "A custom wallpaper is saved." : "";
  } catch {
    appearanceAtOpen = defaultAppearance;
    appearanceStatus.textContent = "Saved appearance settings are unavailable.";
  }
  spacingInput.value = appearanceAtOpen.spacing;
  iconSizeInput.value = appearanceAtOpen.iconSize;
  transparencyInput.value = appearanceAtOpen.transparency;
  themeInput.value = appearanceAtOpen.theme;
  updateAppearanceValues();
  appearanceEditor.showModal();
});
spacingInput.addEventListener("input", updateAppearanceValues);
iconSizeInput.addEventListener("input", updateAppearanceValues);
transparencyInput.addEventListener("input", updateAppearanceValues);
wallpaperInput.addEventListener("change", () => {
  if (wallpaperInput.files.length) {
    resetWallpaper.checked = false;
  }
});
resetWallpaper.addEventListener("change", () => {
  if (resetWallpaper.checked) {
    wallpaperInput.value = "";
  }
});
cancelAppearance.addEventListener("click", () => appearanceEditor.close());
appearanceEditor.addEventListener("cancel", event => {
  if (saveAppearance.disabled) {
    event.preventDefault();
  }
});

appearanceForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (saveAppearance.disabled) {
    return;
  }
  const file = wallpaperInput.files[0];
  if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > maxWallpaperBytes)) {
    appearanceStatus.textContent = "Choose a JPEG, PNG, or WebP image up to 2 MB.";
    return;
  }

  const spacing = spacingInput.valueAsNumber;
  const iconSize = iconSizeInput.valueAsNumber;
  const transparency = transparencyInput.valueAsNumber;
  const theme = themeInput.value;
  let wallpaper = resetWallpaper.checked ? "" : undefined;
  saveAppearance.disabled = true;
  cancelAppearance.disabled = true;
  try {
    if (file) {
      try {
        wallpaper = await encodeWallpaper(file);
      } catch {
        appearanceStatus.textContent = "This image could not be opened. Choose another file.";
        return;
      }
    }
    await navigator.locks.request(settingsKey, () => {
      const settings = readSettings();
      const current = readAppearance(settings);
      const next = {
        theme: theme === appearanceAtOpen.theme ? current.theme : theme,
        wallpaper: wallpaper ?? current.wallpaper,
        spacing: spacing === appearanceAtOpen.spacing ? current.spacing : spacing,
        iconSize: iconSize === appearanceAtOpen.iconSize ? current.iconSize : iconSize,
        transparency: transparency === appearanceAtOpen.transparency ? current.transparency : transparency,
      };
      settings[appearanceKey] = JSON.stringify(next);
      writeSettings(settings);
      applyAppearance(next);
    });
    appearanceEditor.close();
  } catch {
    appearanceStatus.textContent = "Could not save appearance settings. Try a smaller image or try again.";
  } finally {
    saveAppearance.disabled = false;
    cancelAppearance.disabled = false;
  }
});

function refreshSettings(settings, previous) {
  if (!previous || previous[appearanceKey] !== settings[appearanceKey]) {
    refreshAppearance(settings);
  }
  if (!previous || previous[panelStorageKey] !== settings[panelStorageKey]) {
    refreshPanels(settings);
  }
  for (const { key, refresh } of shortcutManagers.values()) {
    if (!previous || previous[key] !== settings[key]) {
      refresh(settings);
    }
  }
}

const backupEditor = document.getElementById("backup-editor");
const backupForm = document.getElementById("backup-form");
const backupFile = document.getElementById("backup-file");
const backupStatus = document.getElementById("backup-status");
const restoreButton = backupForm.querySelector('[type="submit"]');
const cancelBackup = document.getElementById("cancel-backup");
let pendingBackup;

document.getElementById("export-backup").addEventListener("click", () => {
  try {
    const settings = readSettings();
    const backup = {
      version: 1,
      panels: Array.from(readPanelNames(settings), ([id, name]) => ({
        id,
        name,
        shortcuts: readShortcuts(shortcutKeyPrefix + id, DEFAULT_SHORTCUTS[id] ?? [], settings),
      })),
      appearance: readAppearance(settings),
    };
    const file = new Blob([JSON.stringify(backup, null, 2) + "\n"], { type: "application/json" });
    const download = document.createElement("a");
    download.href = URL.createObjectURL(file);
    download.download = "LaunchSpace-backup.json";
    download.click();
    setTimeout(() => URL.revokeObjectURL(download.href), 1000);
    panelStatus.textContent = "Backup download started.";
  } catch {
    panelStatus.textContent = "Could not export LaunchSpace settings.";
  }
});

async function parseBackup(file) {
  if (file.size > 10_000_000) {
    throw new Error("This backup is too large to import.");
  }
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw new Error("Choose a valid JSON backup.");
  }
  if (backup?.version !== 1 || !Array.isArray(backup.panels)) {
    throw new Error("This file is not a supported LaunchSpace backup.");
  }

  const names = new Map();
  const settings = {};
  let shortcutCount = 0;
  for (const panel of backup.panels) {
    if (!isPanelId(panel?.id) || names.has(panel.id) ||
        typeof panel.name !== "string" || !panel.name.trim() || !Array.isArray(panel.shortcuts)) {
      throw new Error("The backup contains an invalid panel.");
    }
    names.set(panel.id, panel.name);
    const shortcuts = panel.shortcuts.map(shortcut => {
      if (typeof shortcut?.label !== "string" || !shortcut.label.trim() ||
          typeof shortcut.url !== "string" || !httpUrl(shortcut.url) ||
          (shortcut.icon !== undefined && typeof shortcut.icon !== "string")) {
        throw new Error("The backup contains an invalid shortcut.");
      }
      const { label, url, icon } = shortcut;
      return icon ? { label, url, icon } : { label, url };
    });
    shortcutCount += shortcuts.length;
    settings[shortcutKeyPrefix + panel.id] = JSON.stringify(shortcuts);
  }
  const ids = Array.from(names.keys());
  if (Array.from(starterPanels.keys()).some((id, index) => ids[index] !== id)) {
    throw new Error("The backup is missing the starter panels in their original order.");
  }
  settings[panelStorageKey] = JSON.stringify(Object.fromEntries(names));

  const appearance = backup.appearance;
  if (!appearance || savedRange(appearance.spacing, spacingInput) !== appearance.spacing ||
      (appearance.iconSize !== undefined && savedRange(appearance.iconSize, iconSizeInput) !== appearance.iconSize) ||
      savedRange(appearance.transparency, transparencyInput) !== appearance.transparency ||
      typeof appearance.wallpaper !== "string" ||
      (appearance.theme !== undefined && !supportedThemes.includes(appearance.theme))) {
    throw new Error("The backup contains invalid appearance settings.");
  }
  const { wallpaper, spacing, iconSize = defaultAppearance.iconSize, transparency, theme = defaultAppearance.theme } = appearance;
  if (wallpaper) {
    if (wallpaper.length > Math.ceil(maxWallpaperBytes / 3) * 4 + 23 || !wallpaperData.test(wallpaper)) {
      throw new Error("The backup contains an invalid wallpaper.");
    }
    try {
      await decodeWallpaper(wallpaper);
    } catch {
      throw new Error("The wallpaper in this backup could not be opened.");
    }
  }
  settings[appearanceKey] = JSON.stringify({ wallpaper, spacing, iconSize, transparency, theme });
  return { settings, panelCount: names.size, shortcutCount };
}

document.getElementById("import-backup").addEventListener("click", () => {
  backupForm.reset();
  pendingBackup = null;
  restoreButton.disabled = true;
  backupStatus.textContent = "";
  backupEditor.showModal();
});
cancelBackup.addEventListener("click", () => backupEditor.close());
backupEditor.addEventListener("cancel", event => {
  if (cancelBackup.disabled) {
    event.preventDefault();
  }
});
backupFile.addEventListener("change", async () => {
  const file = backupFile.files[0];
  pendingBackup = null;
  restoreButton.disabled = true;
  backupStatus.textContent = file ? "Checking backup…" : "";
  if (!file) {
    return;
  }
  try {
    const backup = await parseBackup(file);
    if (backupEditor.open && file === backupFile.files[0]) {
      pendingBackup = backup;
      backupStatus.textContent = `Ready to restore ${backup.panelCount} panels and ${backup.shortcutCount} shortcuts.`;
      restoreButton.disabled = false;
    }
  } catch (error) {
    if (backupEditor.open && file === backupFile.files[0]) {
      backupStatus.textContent = error.message;
    }
  }
});

backupForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!pendingBackup || restoreButton.disabled) {
    return;
  }
  const { settings } = pendingBackup;
  restoreButton.disabled = true;
  cancelBackup.disabled = true;
  backupFile.disabled = true;
  try {
    await navigator.locks.request(settingsKey, () => {
      const previous = readSettings();
      writeSettings(settings);
      refreshSettings(settings, previous);
    });
    backupEditor.close();
    panelStatus.textContent = "LaunchSpace backup restored.";
  } catch {
    backupStatus.textContent = "Could not save this backup. Your existing settings are still available.";
  } finally {
    restoreButton.disabled = false;
    cancelBackup.disabled = false;
    backupFile.disabled = false;
  }
});

void chooseRotatingWallpaper();
refreshSearchHistory();
refreshAppearance();
refreshPanels();
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    refreshSearchHistory();
  }
});
window.addEventListener("storage", event => {
  if (event.key === null || event.key === searchHistoryKey) {
    refreshSearchHistory();
  }
  if (event.key === settingsKey || event.key === null) {
    refreshSettings(readSettings(), storedSnapshot(event.oldValue));
  } else if ((event.key === panelStorageKey || event.key?.startsWith(shortcutKeyPrefix)) &&
             !storedSnapshot(localStorage.getItem(settingsKey))) {
    refreshSettings(readSettings());
  }
});
