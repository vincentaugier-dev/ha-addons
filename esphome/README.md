# Firmware ESPHome — séchoir à salaisons

[Français](#français) · [English](#english)

---

## Français

Firmware [ESPHome](https://esphome.io) pour un ESP32 qui lit **4 cellules de charge** (HX711) et affiche les poids sur un **écran LCD 1602**. Les poids remontent dans Home Assistant ; l'app **Salaisons** les associe aux pièces et calcule la perte.

### Matériel

| Élément | Remarque |
|---|---|
| ESP32 (ESP32-WROOM-32 / 32U, carte 38 broches) | La version 32U à antenne externe passe mieux dans une cave. |
| 4 × module HX711 | Un par cellule. |
| 2 × cellule 1 kg, 2 × cellule 5 kg | Cellules « barre » à 4 fils. |
| LCD 1602 + **module I²C PCF8574** | Le module I²C (soudé au dos) réduit le câblage à 2 fils de données. |
| Alimentation 5 V | Voir *Installation dans la cave*. |

### Câblage

![Schéma de câblage](../docs/img/cablage-sechoir.png)

Version vectorielle, à imprimer : [cablage-sechoir.svg](../docs/img/cablage-sechoir.svg).

HX711 alimentés en **3,3 V** (VCC → 3V3, GND → GND), pour rester au niveau logique de l'ESP32. Une horloge (SCK) par HX711 : ne pas la partager.

| Cellule | Capacité | HX711 DT | HX711 SCK |
|---|---|---|---|
| 1 | 5 kg | GPIO39 (SVN) | GPIO26 |
| 2 | 1 kg | GPIO34 | GPIO27 |
| 3 | 1 kg | GPIO36 (SVP) | GPIO25 |
| 4 | 5 kg | GPIO35 | GPIO32 |

Les cellules sont numérotées dans l'ordre des crochets, de gauche à droite.

Cellule → HX711 (code couleur le plus courant) : **rouge E+**, **noir E−**, **vert A+**, **blanc A−**. Poids négatif ? Inversez A+ et A−.

Écran : module PCF8574 → **SDA GPIO21**, **SCL GPIO22**, **VCC 5 V**, GND. Réglez le contraste au potentiomètre du module.

### Montage mécanique

- Fixez la cellule **en porte-à-faux** : une extrémité vissée sur un support rigide **avec une entretoise**, l'autre libre avec le crochet. Rien ne doit toucher la partie centrale (les trous).
- La **flèche** gravée indique le sens de la charge : vers le bas.
- Ne dépassez pas la capacité (crochet + pièce), et évitez les chocs en accrochant.

### Installation dans la cave

- ESP32 et HX711 dans un **boîtier étanche**, câbles par **presse-étoupes** ; un vernis de protection (tropicalisation) sur les cartes prolonge leur vie en air humide.
- **Fils cellule → HX711 aussi courts que possible** (signal de quelques millivolts). Pour rallonger : câble blindé 4 conducteurs, blindage relié au GND côté HX711.
- Alimentation : prise hors de la cave → bloc 5 V ; au-delà de 2–3 m, câble de bonne section (0,75 mm²) ou bloc 12 V + convertisseur 12 → 5 V dans le boîtier.

### Mise en service

1. Dans Home Assistant : **ESPHome Builder** → *New device*, nom `sechoir-salaisons`, puis remplacez le YAML par [`sechoir-salaisons.yaml`](sechoir-salaisons.yaml).
2. Adaptez les `substitutions` : les entités de **température** et d'**hygrométrie** de votre cave, l'adresse I²C de l'écran (`0x27`, parfois `0x3F`).
3. Ajoutez dans vos secrets ESPHome : `wifi_ssid`, `wifi_password`, `sechoir_api_key` (clé de 32 octets en base64, générée par ESPHome). Les mises à jour sans fil sont chiffrées avec cette même clé : pas de mot de passe OTA.
4. Premier flash **en USB**, les suivants par le réseau. Acceptez l'appareil dans *Paramètres → Appareils et services*.

### Tare et étalonnage (une fois par cellule, depuis Home Assistant)

1. **Crochet vide** → bouton **« Cellule N tarer »**.
2. Accrochez un **poids connu** (par exemple une bouteille d'eau pesée sur une balance de cuisine), saisissez sa valeur dans **« Poids étalon »** (en g), attendez 10 s → **« Cellule N étalonner »**.
3. Vérifiez : le capteur **« Cellule N poids »** doit afficher le poids étalon.

Pendant ces réglages, activez l'interrupteur **« Mode étalonnage »** : les capteurs « Cellule N poids » remontent alors chaque mesure (toutes les 10 s) au lieu d'une moyenne toutes les 5 min. Désactivez-le ensuite ; il repasse de lui-même à l'arrêt au redémarrage de l'ESP32.

Les réglages sont conservés dans l'ESP32 (reflash compris). Avant d'accrocher une nouvelle pièce, **tarez la cellule crochet vide**. Le capteur « Cellule N brut » (désactivé par défaut) aide au diagnostic.

### Ce que voit Home Assistant

| Entité | Rôle |
|---|---|
| `sensor.sechoir_salaisons_cellule_N_poids` | Poids en g, moyenne sur 5 min (mesure toutes les 10 s, filtre médian), ou chaque mesure en mode étalonnage. |
| `button.…_cellule_N_tarer` / `…_etalonner`, `number.…_poids_etalon`, `switch.…_mode_etalonnage` | Tare et étalonnage. |
| `sensor.salaisons_cellule_N` | **Publié par l'app** : perte en %, avec les attributs `nom`, `lot`, `poids_g`, `depart_g`, `cible_g`, `objectif_pct`, `objectif_atteint`. Lu par l'écran, utilisable dans vos automatisations. |

Si vous renommez l'appareil, reportez les nouveaux noms d'entités dans l'onglet *Configuration* de l'app (option `cellules`).

Exemple d'automatisation (notification quand une pièce atteint son objectif) :

```yaml
triggers:
  - trigger: template
    value_template: "{{ state_attr('sensor.salaisons_cellule_1', 'objectif_atteint') }}"
actions:
  - action: notify.notify
    data:
      message: "{{ state_attr('sensor.salaisons_cellule_1', 'nom') }} a atteint son objectif de perte."
```

### Écran

Une page toutes les 4 s : cellules 1 à 4 (nom de la pièce, poids en direct, perte calculée par l'app), puis la cave (température, hygrométrie). Les accents sont retirés (l'écran ne les affiche pas).

---

## English

[ESPHome](https://esphome.io) firmware for an ESP32 reading **4 load cells** (HX711) and showing weights on a **1602 LCD**. Weights go to Home Assistant; the **Salaisons** app links them to pieces and computes weight loss.

### Hardware

| Item | Note |
|---|---|
| ESP32 (ESP32-WROOM-32 / 32U, 38-pin board) | The 32U (external antenna) copes better in a cellar. |
| 4 × HX711 module | One per cell. |
| 2 × 1 kg cell, 2 × 5 kg cell | 4-wire bar load cells. |
| 1602 LCD + **PCF8574 I²C backpack** | The backpack cuts wiring down to 2 data wires. |
| 5 V supply | See *Cellar installation*. |

### Wiring

Wiring diagram (French labels): [PNG](../docs/img/cablage-sechoir.png) · [SVG, printable](../docs/img/cablage-sechoir.svg).

HX711s powered from **3.3 V** (VCC → 3V3, GND → GND) to match the ESP32 logic level. One clock (SCK) per HX711: do not share it.

| Cell | Capacity | HX711 DT | HX711 SCK |
|---|---|---|---|
| 1 | 5 kg | GPIO39 (SVN) | GPIO26 |
| 2 | 1 kg | GPIO34 | GPIO27 |
| 3 | 1 kg | GPIO36 (SVP) | GPIO25 |
| 4 | 5 kg | GPIO35 | GPIO32 |

Cells are numbered in hook order, left to right.

Cell → HX711 (most common colour code): **red E+**, **black E−**, **green A+**, **white A−**. Negative weight? Swap A+ and A−.

Display: PCF8574 backpack → **SDA GPIO21**, **SCL GPIO22**, **VCC 5 V**, GND. Adjust contrast with the backpack's trimmer.

### Mechanical mounting

- Mount the cell **cantilevered**: one end bolted to a rigid support **with a spacer**, the other end free with the hook. Nothing may touch the centre section (the holes).
- The engraved **arrow** shows the load direction: downwards.
- Stay below capacity (hook + piece) and avoid shocks when hanging.

### Cellar installation

- ESP32 and HX711s in a **sealed enclosure**, cables through **cable glands**; conformal coating on the boards helps in humid air.
- **Keep cell → HX711 wires as short as possible** (millivolt-level signal). To extend: shielded 4-core cable, shield to GND at the HX711 end.
- Power: socket outside the cellar → 5 V supply; beyond 2–3 m, use thicker cable (0.75 mm²) or a 12 V supply + 12 → 5 V converter in the enclosure.

### Commissioning

1. In Home Assistant: **ESPHome Builder** → *New device*, name `sechoir-salaisons`, then replace the YAML with [`sechoir-salaisons.yaml`](sechoir-salaisons.yaml).
2. Adjust the `substitutions`: your cellar **temperature** and **humidity** entities, the display I²C address (`0x27`, sometimes `0x3F`).
3. Add to your ESPHome secrets: `wifi_ssid`, `wifi_password`, `sechoir_api_key` (32-byte base64 key, generated by ESPHome). Over-the-air updates are encrypted with that same key: no OTA password.
4. First flash **over USB**, then over the network. Adopt the device in *Settings → Devices & services*.

### Tare and calibration (once per cell, from Home Assistant)

1. **Empty hook** → **"Cellule N tarer"** (tare) button.
2. Hang a **known weight** (e.g. a water bottle weighed on a kitchen scale), enter it in **"Poids étalon"** (reference weight, g), wait 10 s → **"Cellule N étalonner"** (calibrate).
3. Check: the **"Cellule N poids"** sensor should read the reference weight.

While doing this, turn on the **"Mode étalonnage"** (calibration mode) switch: the "Cellule N poids" sensors then report every reading (every 10 s) instead of a 5-minute average. Turn it off afterwards; it also goes back to off when the ESP32 restarts.

Settings are stored on the ESP32 (they survive reflashing). Before hanging a new piece, **tare the cell with the hook empty**. The "Cellule N brut" (raw) sensor, disabled by default, helps with diagnostics.

### What Home Assistant sees

| Entity | Role |
|---|---|
| `sensor.sechoir_salaisons_cellule_N_poids` | Weight in g, 5-minute average (read every 10 s, median filter), or every reading in calibration mode. |
| `button.…_cellule_N_tarer` / `…_etalonner`, `number.…_poids_etalon`, `switch.…_mode_etalonnage` | Tare and calibration. |
| `sensor.salaisons_cellule_N` | **Published by the app**: loss in %, with attributes `nom`, `lot`, `poids_g`, `depart_g`, `cible_g`, `objectif_pct`, `objectif_atteint`. Read by the display, usable in your automations. |

If you rename the device, enter the new entity names in the app's *Configuration* tab (`cellules` option).

Example automation (notification when a piece reaches its target) — see the YAML in the French section above.

### Display

One page every 4 s: cells 1 to 4 (piece name, live weight, loss computed by the app), then the cellar (temperature, humidity). Accents are stripped (the display cannot show them).

---

Licence / License: AGPL-3.0-or-later — Copyright (C) 2026 Vincent Augier
