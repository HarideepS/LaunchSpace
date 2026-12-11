# LaunchSpace

LaunchSpace replaces Brave’s New Tab page with collapsible shortcut panels, Google Search, and rotating landscape wallpapers. It uses Manifest V3, HTML, CSS, and vanilla JavaScript. You can load the source folder directly with no build step or dependencies.

## Before and after

### Before · Original Brave New Tab

![Brave’s original New Tab page in a clean profile](docs/screenshots/before-brave.png)

### After · LaunchSpace v0.2.0

![LaunchSpace with organized shortcut panels and Google Search](docs/screenshots/after-launchspace.png)

<details>
<summary>More LaunchSpace screenshots</summary>

#### Collapsed panels

![LaunchSpace with all shortcut panels collapsed](docs/screenshots/after-collapsed-panels.png)

#### Settings menu

![LaunchSpace settings menu with Appearance, backups, and Add panel](docs/screenshots/after-settings-menu.png)

#### Recent searches

![The Google search bar with Recent searches expanded](docs/screenshots/after-recent-searches.png)

#### Appearance

![Appearance controls for theme, wallpaper, spacing, icon size, and transparency](docs/screenshots/after-appearance.png)

</details>

## Install in Brave

1. Clone this repository or download it as a ZIP and extract it.
2. Open `brave://extensions` in Brave.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the LaunchSpace folder that contains `manifest.json`.
5. Open a new tab to see LaunchSpace.

After updating the files, return to `brave://extensions`, click **Reload** on the LaunchSpace card, and open a new tab.

## Customize your new tab

- Right-click a panel header and choose **Add shortcut** to add directly to that panel. Use the plus beside the settings gear to choose a panel manually. Right-click a shortcut for its name, URL, icon, and delete actions. Drag a shortcut to reorder it or move it into another panel.
- Shortcuts pick up site icons automatically. When a site's own favicon is unavailable, LaunchSpace can look up its hostname through Google's favicon service. Custom shortcut icons take priority.
- With a shortcut focused, press Shift+F10 for its actions or Shift+Left and Shift+Right to reorder it within its panel.
- Use **Add panel** to create a panel or the pencil beside a panel name to rename it.
- Open the gear menu for appearance, backups, and new panels. **Appearance** has theme, wallpaper, spacing, icon size, and transparency settings.
- The Google search bar sits near the center and moves below the panels as they expand. **Recent searches** lets you repeat or clear searches saved by LaunchSpace on this device.
- Use **Export backup** to download your settings as JSON. **Import backup** restores a saved file and replaces the current LaunchSpace settings.

LaunchSpace saves settings locally in your Brave profile.
