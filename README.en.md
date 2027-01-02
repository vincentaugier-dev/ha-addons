<p align="center"><img src="salaisons/logo.png" alt="Salaisons" width="320"></p>

<p align="center">
  <a href="README.md">Français</a> · <b>English</b>
</p>

> This repository holds two Home Assistant apps: **Salaisons** (below) and **[Fermentation](fermentation/DOCS.md)**, a cellar jar inventory with best-before dates and QR labels.

# Salaisons — Home Assistant app

Track home-cured meats (*salaisons*) in Home Assistant: recipes, batches, vacuum curing, fermentation, smoking, drying, weighings and weight loss, PDF sheet.

The app runs on your Home Assistant (Home Assistant OS), opens in the sidebar and in the Home Assistant mobile app, and keeps all its data on your own system.

> The user interface is currently in **French** only. This documentation is available in both languages.

> [!WARNING]
> **Food safety.** Salaisons is a tracking tool. It does not replace good hygiene practice, regulations, or professional advice. The recipes, doses (curing salt / nitrite in particular), durations, temperatures and weight-loss targets entered or displayed — including in the examples and screenshots on this page — **are not recommendations**. Making raw dry-cured products carries real health risks; you alone are responsible for them. The software comes with no warranty whatsoever (see the [license](LICENSE)).

![Batch list](docs/img/lots.png)

## Features

- **Ingredient catalogue** by category (salt, sugar, spice, aromatic, starter culture), with an optional **maximum dose**: any recipe exceeding it is flagged.
- **Recipes**: ingredients in g/kg, weight-loss target, vacuum curing time in **days per kg** or **days per cm of thickness + n days**, with a **minimum duration**, drying set-points. A recipe is **corrected in place**, or saved as a **new version** if you want past batches to keep the old one.
- **Batches** entered **piece by piece** (weight before salting). Ingredient quantities, curing time per piece and release date are computed as you type.
- **Stages**: editable list (vacuum curing, preparation, fermentation, smoking, drying, equalisation… plus your own).
- **Processes** per product: stages in order with a duration rule (fixed, recipe curing rule, days/kg, until the loss target). The next stage is set and its planned date computed.
- **Log** for each batch: observations, problems and tastings rated out of 5, throughout the process and afterwards.
- **Batch history** with final loss, gap to target, tasting ratings and problems, plus a **per-recipe comparison**.
- **Alerts**: drying too fast, loss stalling, drying finished, end of stage, temperature or humidity out of range, silent load cell; Home Assistant and phone notifications.
- **Cellar conditions**: temperature and humidity read from your Home Assistant sensors, shown on each batch next to the loss curve, with a *good / fair / poor* indicator in the history.
- **Editable batches** after creation (date, recipe, pieces) and **renamable recipes**.
- Monthly **calendar** of done, current and planned stages for every batch.
- **QR labels** (batch and pieces) as PDF, for roll printers or A4 sheets: the QR code opens the batch page.
- **Pre-drying weighing** when moving to drying: the app shows both **total loss** (from the weight before salting) and **loss during drying**.
- **Cellar round** (*Tour de cave*): one screen to record the weighings of every piece in progress.
- **"Weight increase" check**: a weighing heavier than the previous one must be confirmed (typing error or drifting sensor).
- **PDF sheet** per batch: pieces, stages, quantities, weighing history, comments, photo.
- **Photos**: a built-in illustration per product, replaceable by your own default photo; a photo for each batch, taken straight from the phone. Metadata (including GPS location) is stripped on save.
- **Custom products** (ventrèche, bresaola…) with their batch code letter.
- **Load cells** (ESP32 + HX711, ESPHome firmware included): one reference piece per cell, automatic weighing, estimated loss for the rest of the batch, **weight-loss curve**, loss rate and estimated date for reaching the target, Home Assistant entities for the dryer display and automations.
- Clean interface on desktop and phone; data in a local SQLite database included in Home Assistant backups.

| Batch | Cellar round |
|---|---|
| ![Batch](docs/img/lot-coppa.png) | ![Cellar round](docs/img/tour-de-cave.png) |

| New batch | Recipe |
|---|---|
| ![New batch](docs/img/nouveau-lot.png) | ![Recipe](docs/img/recette.png) |

| History | Alerts |
|---|---|
| ![History](docs/img/historique.png) | ![Alerts](docs/img/alertes.png) |

| Products | Ingredients |
|---|---|
| ![Products](docs/img/produits.png) | ![Ingredients](docs/img/ingredients.png) |

| On a phone | PDF sheet |
|---|---|
| ![Mobile](docs/img/mobile-lot.png) | ![PDF sheet](docs/img/fiche-pdf-1.png) |

*Screenshots taken with demo data.*

## Installation

Requirements: **Home Assistant OS** (or a Supervised install) on an **x86-64** machine. "Container" and "Core" installs have no apps.

1. Settings → **Apps** → **Install app** → ⋮ → **Repositories**.
2. Add `https://github.com/vincentaugier-dev/ha-addons`.
3. Install **Salaisons**, then **Start**. Enable "Show in sidebar".

> Add the URL in the **Apps** store, not in the **Marketplace** (which installs integrations and cards, not apps).

## Usage

The full guide — batch workflow, calculations, options, backup, troubleshooting — is in the app's **Documentation** tab, and here: [salaisons/DOCS.md](salaisons/DOCS.md#english).

## Updates

Settings → Apps → Install app → ⋮ → **Check for updates**, then **Update** on the app page (tick the backup option). The database schema is migrated automatically on start-up. Keeping **automatic updates disabled** and reading the [changelog](salaisons/CHANGELOG.md) before each update is recommended.

## Load cells

The dryer's ESPHome firmware (4 cells, LCD), wiring, mounting and calibration are described in [esphome/README.md](esphome/README.md#english).

## Roadmap

- Humidity control (humidifier, dehumidifier) from the set-points.
- English user interface.

## Contributing

Bug reports and suggestions are welcome in the [issues](https://github.com/vincentaugier-dev/ha-addons/issues). Code contributions go through a pull request.

Local development:

```bash
cd salaisons
pip install -r requirements.txt
SALAISONS_DATA=/tmp/salaisons python -m uvicorn app.main:app --port 8099
```

In Home Assistant, the **Development mode** option loads the code from `/share/salaisons-dev/` instead of the image: restarting the app is enough to test a change.

### Releasing (maintainer)

1. Bump `version` in `salaisons/config.yaml` and update `salaisons/CHANGELOG.md`.
2. Push to `main`.
3. The GitHub Action builds `ghcr.io/vincentaugier-dev/amd64-addon-salaisons:<version>` and creates the `salaisons-v<version>` tag.

A push without a version change rebuilds nothing. Forced rebuild: Actions → Build add-on → Run workflow → *force*.

## License

Copyright (C) 2026 Vincent Augier

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed **without any warranty**. See [LICENSE](LICENSE).
