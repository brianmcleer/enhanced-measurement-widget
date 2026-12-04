# enhanced-measurement-widget

[![License](https://img.shields.io/github/license/brianmcleer/enhanced-measurement-widget)](LICENSE) [![Release](https://img.shields.io/github/v/release/brianmcleer/enhanced-measurement-widget?display_name=tag)](https://github.com/brianmcleer/enhanced-measurement-widget/releases) [![Issues](https://img.shields.io/github/issues/brianmcleer/enhanced-measurement-widget)](https://github.com/brianmcleer/enhanced-measurement-widget/issues)

Comprehensive measurement widget for ArcGIS Experience Builder, by Brian McLeer (GIS Administrator/Developer, City of Grand Junction, CO).

The widget supports eight measurement tool types (point, distance, area, circle, rectangle, triangle, freehand polyline, freehand polygon), with session persistence, multi-select bulk operations, a sortable and searchable measurement list, live measurement readout while drawing, copy-to-clipboard on every stat, custom units, segment labeling, statistics, multiple export formats (JSON, CSV, GeoJSON, PDF), XML import/export of widget settings, undo/redo, vertex editing, optional dark mode, and extensive UI customization.

## Download

Latest release: https://github.com/brianmcleer/enhanced-measurement-widget/releases

You can also browse the post on Esri Community:
https://community.esri.com/t5/experience-builder-custom-widgets/enhanced-measurement-widget/ba-p/1664211

### The release zip and the editor shims

The zip is the widget only. The Visual Studio type shims in the repo (`enhanced-measurement/src/exb-editor-shims.d.ts`) are left out on purpose: their ambient `declare module` blocks are not file-scoped and would rewrite the react, jimu and esri types for every other widget in your `your-extensions` folder.

If you clone the repository instead of using the zip, delete `enhanced-measurement/src/exb-editor-shims.d.ts` before building; nothing else depends on it.

## What's new in v1.1.0

- Session persistence: measurements can be saved in the browser and restored after a page reload (opt-in, configured by the developer in settings)
- Live measurement readout in the drawing banner
- Multi-select mode with bulk delete (one-click undo for the whole batch) and bulk GeoJSON export
- Sortable measurement list (newest, oldest, name, type)
- Copy-to-clipboard button on every value in the measurement detail view
- New Power Features section in settings to toggle each of the above

## Repository layout

```
enhanced-measurement-widget/
├── README.md             <- this file (GitHub landing page)
├── LICENSE               <- Apache-2.0
├── .gitignore
├── publish.ps1           <- one-command sync + push + release script
└── enhanced-measurement/ <- the actual widget (drops into your-extensions/widgets)
    ├── package.json
    ├── package-lock.json
    ├── manifest.json
    ├── config.json
    ├── icon.svg
    ├── README.md
    ├── LICENSE
    ├── .gitignore
    ├── .npmignore
    └── src/
        ├── runtime/
        │   ├── widget.tsx
        │   └── style.css
        └── setting/
            └── setting.tsx
```

The `enhanced-measurement` subfolder is the shippable widget. Drop it into your Experience Builder install at `client/your-extensions/widgets/enhanced-measurement/`. See [enhanced-measurement/README.md](./enhanced-measurement/README.md) for full install steps and troubleshooting.

## Requirements

- Experience Builder Developer Edition 1.19, 1.20, 1.21 or 1.22 (React 19). EB 1.18 and earlier are not supported.
- The widget's dependencies (`@turf/turf`, `jspdf`) install automatically with the standard EB client install, because they are listed in the widget's `package.json` inside `your-extensions/widgets/`.

## Updating the widget on GitHub

Use `publish.ps1` from the repo root. The script syncs the widget files from your EB install (skipping `node_modules` and `.vs`), commits, pushes, and optionally cuts a versioned release.

Normal update:

```
powershell -ExecutionPolicy Bypass -File .\publish.ps1
```

Update plus a new tagged release:

```
powershell -ExecutionPolicy Bypass -File .\publish.ps1 -Release v1.1.0
```

Edit the three variables at the top of `publish.ps1` once (widget name, repo name, EB widget path) if you ever rename the widget or move your EB install.

## Feedback

Open an issue on the Esri Community post above for bug reports and enhancement requests:
https://community.esri.com/t5/experience-builder-custom-widgets/enhanced-measurement-widget/ba-p/1664211

<!-- exb-i18n:languages -->
## Languages

The widget follows the Experience Builder app language: the ArcGIS profile language, the browser, `?locale=xx` in the URL, or the Language Switcher widget. Interface text lives in `src/runtime/translations/default.ts` (and `src/setting/translations/default.ts` for the settings panel), with language files for all 39 Experience Builder locales made by [exb-i18n-kit](https://github.com/brianmcleer/exb-i18n-kit).

- Esri's own Experience Builder translations are used first, so shared words match the out-of-the-box widgets.
- Other strings come from the kit's shared translation memory. Machine translations are marked for review.
- Anything not translated yet shows in English.
- Coverage per language: `enhanced-measurement/i18n/STATUS.md`.
- To fix a translation for every widget that uses it, open a pull request on `memory/<locale>.json` in exb-i18n-kit.

## License

Apache License, Version 2.0. See [LICENSE](./LICENSE).

Copyright (c) 2026 City of Grand Junction, CO
