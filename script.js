// Reuse the legacy wallpaper's storage slot so migration can replace it in one write.
const settingsKey = "launchspace.appearance";
const appearanceKey = settingsKey;
const panelStorageKey = "launchspace.panels";
const shortcutKeyPrefix = "launchspace.shortcuts.";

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

function openEditor(shortcuts, index, save) {
  const shortcut = shortcuts[index];
  activeEdit = { shortcuts, index, save };
  document.getElementById("shortcut-editor-title").textContent =
    shortcut ? "Edit shortcut" : "Add shortcut";
  shortcutForm.reset();
  labelInput.setCustomValidity("");
  urlInput.setCustomValidity("");
  labelInput.value = shortcut?.label ?? "";
  urlInput.value = shortcut?.url ?? "";
  iconInput.value = shortcut?.icon ?? "";
  editorStatus.textContent = "";
  shortcutEditor.showModal();
}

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

  const { shortcuts, index, save } = activeEdit;
  const next = [...shortcuts];
  next[index] = { label, url };
  if (icon) {
    next[index].icon = icon;
  }
  saveButton.disabled = true;
  cancelButton.disabled = true;
  try {
    const saved = await save(shortcuts, next, "Shortcut saved.");
    if (saved === null) {
      editorStatus.textContent = "Could not save the shortcut. Try again.";
      return;
    }
    shortcutEditor.close();
    if (saved) {
      saved.children[index]?.querySelector("button")?.focus();
    }
  } finally {
    saveButton.disabled = false;
    cancelButton.disabled = false;
  }
});

function setupShortcuts(panel, defaults) {
  const grid = panel.querySelector(".shortcut-grid");
  const key = shortcutKeyPrefix + panel.id;
  const manager = document.createElement("details");
  manager.className = "shortcut-manager";
  const heading = document.createElement("summary");
  heading.textContent = "Manage shortcuts";
  const controls = document.createElement("ul");
  controls.className = "shortcut-controls";
  const status = document.createElement("p");
  status.className = "shortcut-status";
  status.setAttribute("role", "status");
  let shortcuts = defaults;
  const add = actionButton("Add shortcut", "", () => openEditor(shortcuts, shortcuts.length, save));
  manager.append(heading, add, controls, status);
  panel.append(manager);

  async function save(previous, next, message) {
    try {
      return await navigator.locks.request(settingsKey, () => {
        const settings = readSettings();
        const current = readShortcuts(key, defaults, settings);
        if (!readPanelNames(settings).has(panel.id) || JSON.stringify(current) !== JSON.stringify(previous)) {
          render(current);
          status.textContent = "Shortcuts changed in another tab. Try again.";
          add.focus();
          return;
        }
        settings[key] = JSON.stringify(next);
        writeSettings(settings);
        render(next);
        status.textContent = message;
        return controls;
      });
    } catch {
      status.textContent = "Could not save shortcuts. Try again.";
      return null;
    }
  }

  function render(entries) {
    shortcuts = entries;
    grid.replaceChildren();
    controls.replaceChildren();

    entries.forEach(({ label, url, icon }, index) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      if (typeof icon === "string" && icon) {
        const badge = document.createElement("span");
        badge.className = "shortcut-icon";
        badge.setAttribute("aria-hidden", "true");
        badge.textContent = icon;
        link.append(badge);
      }
      const title = document.createElement("span");
      title.textContent = label;
      link.append(title);
      link.href = url;
      item.append(link);
      grid.append(item);

      const row = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = label;
      const actions = document.createElement("div");
      const edit = actionButton("Edit", `Edit ${label}`, () => openEditor(entries, index, save));
      const remove = actionButton("Delete", `Delete ${label}`, async () => {
        const next = entries.filter((_, position) => position !== index);
        if (await save(entries, next, "Shortcut deleted.")) {
          const neighbor = controls.children[Math.min(index, next.length - 1)];
          (neighbor?.querySelector("button") ?? add).focus();
        }
      });

      function moveButton(text, offset) {
        const destination = index + offset;
        const button = actionButton(text, `${text}: ${label}`, async () => {
          const next = [...entries];
          [next[index], next[destination]] = [next[destination], next[index]];
          if (await save(entries, next, "Shortcut moved.")) {
            const rowButtons = controls.children[destination].querySelectorAll("button");
            const movedButton = rowButtons[offset < 0 ? 1 : 2];
            (movedButton.disabled ? rowButtons[0] : movedButton).focus();
          }
        });
        button.disabled = destination < 0 || destination >= entries.length;
        return button;
      }

      actions.append(edit, moveButton("Move earlier", -1), moveButton("Move later", 1), remove);
      row.append(name, actions);
      controls.append(row);
    });
  }

  function refresh(settings) {
    try {
      render(readShortcuts(key, defaults, settings));
    } catch {
      render(defaults);
      status.textContent = "Saved shortcuts are unavailable.";
    }
  }

  refresh();
  return { key, refresh };
}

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
  panelNameInput.value = panel?.querySelector("summary").textContent ?? "";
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
    panel.querySelector("summary").textContent = name;

    if (!shortcutManagers.has(id)) {
      const rename = actionButton("Rename panel", "Rename " + name, () => openPanelEditor(panel));
      rename.className = "rename-panel";
      panel.append(rename);
      shortcutManagers.set(id, setupShortcuts(panel, DEFAULT_SHORTCUTS[id] ?? []));
    }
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
const wallpaperInput = document.getElementById("wallpaper-file");
const resetWallpaper = document.getElementById("reset-wallpaper");
const spacingInput = document.getElementById("shortcut-spacing");
const transparencyInput = document.getElementById("panel-transparency");
const spacingValue = document.getElementById("spacing-value");
const transparencyValue = document.getElementById("transparency-value");
const appearanceStatus = document.getElementById("appearance-status");
const cancelAppearance = document.getElementById("cancel-appearance");
const saveAppearance = appearanceForm.querySelector('[type="submit"]');
const defaultAppearance = {
  wallpaper: "",
  spacing: Number(spacingInput.defaultValue),
  transparency: Number(transparencyInput.defaultValue),
};
const wallpaperData = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const maxWallpaperBytes = 2_000_000;
let appearanceAtOpen = defaultAppearance;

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
      wallpaper: typeof saved?.wallpaper === "string" && wallpaperData.test(saved.wallpaper)
        ? saved.wallpaper
        : "",
      spacing: savedRange(saved?.spacing, spacingInput),
      transparency: savedRange(saved?.transparency, transparencyInput),
    };
  } catch {
    return defaultAppearance;
  }
}

function applyAppearance({ wallpaper, spacing, transparency }) {
  const style = document.documentElement.style;
  style.setProperty("--shortcut-gap", `${spacing}px`);
  style.setProperty("--panel-opacity", `${100 - transparency}%`);
  if (wallpaper) {
    style.setProperty("--custom-wallpaper", `var(--wallpaper-shade), url("${wallpaper}")`);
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
  transparencyInput.value = appearanceAtOpen.transparency;
  updateAppearanceValues();
  appearanceEditor.showModal();
});
spacingInput.addEventListener("input", updateAppearanceValues);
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
  const transparency = transparencyInput.valueAsNumber;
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
        wallpaper: wallpaper ?? current.wallpaper,
        spacing: spacing === appearanceAtOpen.spacing ? current.spacing : spacing,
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
      savedRange(appearance.transparency, transparencyInput) !== appearance.transparency ||
      typeof appearance.wallpaper !== "string") {
    throw new Error("The backup contains invalid appearance settings.");
  }
  const { wallpaper, spacing, transparency } = appearance;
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
  settings[appearanceKey] = JSON.stringify({ wallpaper, spacing, transparency });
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

refreshAppearance();
refreshPanels();
window.addEventListener("storage", event => {
  if (event.key === settingsKey || event.key === null) {
    refreshSettings(readSettings(), storedSnapshot(event.oldValue));
  } else if ((event.key === panelStorageKey || event.key?.startsWith(shortcutKeyPrefix)) &&
             !storedSnapshot(localStorage.getItem(settingsKey))) {
    refreshSettings(readSettings());
  }
});
