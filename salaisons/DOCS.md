# Salaisons

[Français](#français) · [English](#english)

---

## Français

### Avertissement — sécurité alimentaire

Salaisons est un outil de **suivi**. Il ne remplace ni les bonnes pratiques d'hygiène, ni la réglementation, ni l'avis d'un professionnel. Les doses (notamment de sel nitrité), durées, températures et objectifs de perte que vous saisissez restent sous votre seule responsabilité ; les valeurs des exemples ne sont pas des recommandations. L'app calcule et alerte, elle ne valide pas une recette. Logiciel fourni sans garantie (AGPL-3.0).

### Principe

| Objet | Rôle |
|---|---|
| **Ingrédient** | Élément du catalogue (sel, sucre, épice, aromate, ferment, autre), avec une dose max facultative. |
| **Recette** | Ingrédients en g/kg, objectif de perte, règle de salage, consignes de sèche. Versionnée. |
| **Lot** | Une fabrication : une recette, une date de début, des pièces. Code automatique `S-2026-01` (S saucisson, C coppa, L lonzo, M magret). |
| **Pièce** | Un morceau du lot, avec son **poids avant salage** (référence de toutes les pertes). |
| **Étape** | Phase du lot, avec dates de début et de fin. |
| **Pesée** | Poids d'une pièce à une date : pré-sèche, manuelle, finale (puis cellule de charge, à venir). |

### Parcours d'un lot

1. **Ingrédients** — vérifiez le catalogue (onglet *Ingrédients*). Ajoutez vos épices ; indiquez une *dose max* pour les ingrédients à surveiller : toute recette qui la dépasse affiche une alerte. Un ingrédient *inactif* n'est plus proposé mais reste dans les recettes existantes.
2. **Recette** — *Recettes → Nouvelle recette* : produit, objectif de perte, ingrédients en g/kg. Cochez *Salage sous vide* pour indiquer la durée en **jours/kg** et, si besoin, une **durée minimale**. Les consignes de température et d'hygrométrie de sèche sont indicatives.
3. **Lot** — *Lots → Nouveau lot* : choisissez la recette et la date, saisissez le poids de **chaque pièce avant salage** (la touche Entrée ajoute une ligne). Le panneau de droite calcule en direct le poids total, la cible, les **quantités à peser** et la date de fin de salage.
4. **Étapes** — sur la fiche du lot, *Passer à l'étape suivante* :
   - ordre : salage sous vide → préparation / embossage → étuvage → fumage → sèche → homogénéisation sous vide → terminé ;
   - on peut **sauter** des étapes, pas revenir en arrière ;
   - **fumage** : mélange de bois et durée en heures ;
   - **sèche** : saisissez la **pesée pré-sèche** de chaque pièce (recommandé) ;
   - **terminer** : saisissez la pesée finale ; le lot passe en *Terminé*.
5. **Pesées** — *Tour de cave* liste toutes les pièces des lots en cours : saisissez les poids du jour (laissez vide ce que vous ne pesez pas) et enregistrez.
6. **Fiche PDF** — bouton *Fiche PDF* sur la fiche du lot : pièces, étapes, quantités, historique des pesées, photo.

### Photos et produits

- Chaque produit a une **illustration** fournie. Dans *Produits*, *Mettre ma photo* la remplace par votre **photo par défaut**, utilisée par tous les lots de ce produit ; *Illustration* revient au dessin.
- Sur la fiche d'un lot, *Photo du lot* donne au lot sa **propre photo** (sur téléphone, l'appareil photo est proposé) ; *Retirer* revient à la photo du produit.
- Les photos sont réduites (1600 px) avant l'envoi, réencodées en JPEG et **débarrassées de leurs métadonnées** (EXIF, position GPS). Formats : ceux que votre navigateur sait ouvrir (JPEG, PNG, WebP ; HEIC selon le navigateur).
- *Produits* permet aussi d'**ajouter un produit** (ventrèche, bresaola…) avec son **code de lot** (1 à 3 lettres, unique) : `V-2026-01`.

### Cellules de charge

Matériel, câblage, firmware ESPHome et étalonnage : voir `esphome/README.md` dans le [dépôt](https://github.com/vincentaugier-dev/ha-addons/tree/main/esphome).

1. **Tarez** la cellule crochet vide (bouton *Cellule N tarer* dans Home Assistant), puis accrochez la pièce.
2. Sur la fiche du lot, colonne **Cellule**, choisissez le numéro de la cellule : la pièce devient **témoin**. Une cellule ne porte qu'une pièce à la fois ; une cellule occupée est indiquée dans la liste.
3. L'app lit le poids toutes les `intervalle_collecte` secondes (option, 120 s par défaut) et récupère aussi l'**historique** de Home Assistant : une coupure de l'app ne fait pas perdre de mesures (dans la limite de conservation du recorder, 10 jours par défaut).
4. Les **autres pièces du lot** reçoivent un poids **estimé** (≈) : même perte que la moyenne des témoins, tant qu'elles n'ont pas de pesée manuelle plus récente.
5. La fiche du lot affiche la **courbe de perte**, la **vitesse** sur 72 h et la **date estimée** d'atteinte de l'objectif au rythme actuel (la perte ralentit en fin de sèche : la date réelle est en général plus tardive).
6. À la fin du lot, les cellules sont libérées automatiquement.

*Tour de cave* montre l'état des 4 cellules (valeur en direct, pièce affectée) et permet une collecte immédiate.

**Entités publiées** : `sensor.salaisons_cellule_1` à `_4` — état = perte en % ; attributs `nom`, `lot`, `piece`, `poids_g`, `depart_g`, `cible_g`, `objectif_pct`, `objectif_atteint`, `mesure_le`. Elles alimentent l'écran du séchoir et vos automatisations ; elles sont recréées par l'app quelques minutes après un redémarrage de Home Assistant.

### Calculs

| Valeur | Formule |
|---|---|
| Quantité d'un ingrédient | dose (g/kg) × poids total des pièces au départ (kg) |
| Durée de salage d'une pièce | max(durée minimale ; ⌈poids (kg) × jours/kg⌉), au moins 1 jour |
| Fin de salage du lot | date de début + durée de la pièce la plus longue |
| Poids cible | poids avant salage × (1 − objectif) |
| Perte totale | 1 − dernier poids / poids avant salage |
| Perte en sèche | 1 − dernier poids / poids pré-sèche |
| Poids estimé (pièce sans cellule) | poids avant salage × (1 − perte moyenne des témoins) |
| Vitesse de perte | (poids il y a 72 h − dernier poids) / poids avant salage, par jour |

### Contrôle « poids en hausse »

Une pesée plus lourde que la précédente de la même pièce est refusée tant que vous ne la confirmez pas ; pour une toute première pesée, la référence est le poids avant salage + 5 % (enrobage d'épices). Cela attrape les fautes de frappe et, plus tard, un capteur qui dérive.

### Versions de recette

Modifier une recette **non utilisée** la met à jour. Modifier une recette **déjà utilisée** par un lot crée la version suivante (v2, v3…) et archive l'ancienne : chaque lot garde la recette exacte avec laquelle il a été fait. Une recette utilisée ne peut pas être supprimée.

### Options

| Option | Rôle |
|---|---|
| `cellules` | Entités de poids (en g) des cellules 1 à 4, dans l'ordre. Par défaut, celles du firmware fourni. |
| `intervalle_collecte` | Fréquence de lecture des cellules, en secondes (30 à 3600). |
| `dev_mode` | Charge le code depuis `/share/salaisons-dev/app` au lieu de l'image. Un redémarrage de l'app applique les modifications. Laisser désactivé en usage normal. |
| `log_level` | Niveau de détail du journal de l'app. |

### Données et sauvegarde

La base SQLite et les photos (`/data/photos`) sont dans `/data` de l'app : elles sont conservées lors des mises à jour et incluse dans les **sauvegardes Home Assistant** (complètes, ou partielles en cochant l'app). Rien n'est envoyé à l'extérieur.

### Dépannage

- **« Format d'image non pris en charge »** : le navigateur ne sait pas lire ce fichier (souvent du HEIC hors Safari). Réglez l'appareil photo en JPEG (« le plus compatible ») ou envoyez une capture.

- **« API injoignable » / page vide** : consultez le journal de l'app (onglet *Journal*), puis redémarrez-la.
- **La mise à jour n'apparaît pas** : *Apps → Installer une app → ⋮ → Vérifier les mises à jour*, puis rechargez la page (Ctrl+F5).
- **Revenir à la version précédente** : restaurez la sauvegarde partielle de l'app faite avant la mise à jour.

---

## English

> The user interface is currently in French. Main labels: *Lots* = batches, *Recettes* = recipes, *Tour de cave* = cellar round, *Produits* = products, *Ingrédients* = ingredients, *Étape* = stage, *Pesée* = weighing.

### Warning — food safety

Salaisons is a **tracking** tool. It does not replace good hygiene practice, regulations, or professional advice. The doses (curing salt / nitrite in particular), durations, temperatures and loss targets you enter are your sole responsibility; example values are not recommendations. The app calculates and warns; it does not validate a recipe. Software provided without warranty (AGPL-3.0).

### Concepts

| Object | Role |
|---|---|
| **Ingredient** | Catalogue item (salt, sugar, spice, aromatic, starter culture, other), with an optional max dose. |
| **Recipe** | Ingredients in g/kg, loss target, curing rule, drying set-points. Versioned. |
| **Batch** (*lot*) | One production run: a recipe, a start date, pieces. Automatic code `S-2026-01` (S saucisson, C coppa, L lonzo, M magret). |
| **Piece** | One piece of meat in the batch, with its **weight before salting** (the reference for every loss figure). |
| **Stage** (*étape*) | A phase of the batch, with start and end dates. |
| **Weighing** (*pesée*) | A piece's weight on a date: pre-drying, manual, final (load cell to come). |

### Batch workflow

1. **Ingredients** — check the catalogue (*Ingrédients* tab). Add your spices; set a *max dose* on ingredients you want to watch: any recipe exceeding it shows a warning. An *inactive* ingredient is no longer offered but stays in existing recipes.
2. **Recipe** — *Recettes → Nouvelle recette*: product, loss target, ingredients in g/kg. Tick *Salage sous vide* (vacuum curing) to enter the time in **days per kg** and, if needed, a **minimum duration**. Drying temperature and humidity are indicative.
3. **Batch** — *Lots → Nouveau lot*: pick the recipe and the date, enter the weight of **each piece before salting** (Enter adds a row). The right-hand panel computes live the total weight, the target, the **quantities to weigh out** and the end of curing.
4. **Stages** — on the batch page, *Passer à l'étape suivante* (next stage):
   - order: vacuum curing → preparation / casing → fermentation → smoking → drying → vacuum equalisation → done;
   - stages can be **skipped**, not reversed;
   - **smoking**: wood blend and duration in hours;
   - **drying**: enter each piece's **pre-drying weight** (recommended);
   - **finish**: enter the final weighing; the batch becomes *Terminé* (done).
5. **Weighings** — *Tour de cave* lists every piece of the batches in progress: enter today's weights (leave blank what you don't weigh) and save.
6. **PDF sheet** — *Fiche PDF* button on the batch page: pieces, stages, quantities, weighing history, photo.

### Photos and products

- Each product comes with an **illustration**. In *Produits* (products), *Mettre ma photo* replaces it with your **default photo**, used by every batch of that product; *Illustration* switches back to the drawing.
- On a batch page, *Photo du lot* gives the batch **its own photo** (phones offer the camera); *Retirer* (remove) falls back to the product photo.
- Photos are downscaled (1600 px) before upload, re-encoded as JPEG and **stripped of metadata** (EXIF, GPS location). Formats: whatever your browser can open (JPEG, PNG, WebP; HEIC depending on the browser).
- *Produits* also lets you **add a product** (ventrèche, bresaola…) with its **batch code** (1–3 letters, unique): `V-2026-01`.

### Load cells

Hardware, wiring, ESPHome firmware and calibration: see `esphome/README.md` in the [repository](https://github.com/vincentaugier-dev/ha-addons/tree/main/esphome).

1. **Tare** the cell with the hook empty (*Cellule N tarer* button in Home Assistant), then hang the piece.
2. On the batch page, **Cellule** column, pick the cell number: the piece becomes a **reference piece**. A cell holds one piece at a time; occupied cells are shown in the list.
3. The app reads the weight every `intervalle_collecte` seconds (option, 120 s by default) and also fetches Home Assistant **history**, so an app outage loses no readings (within the recorder retention, 10 days by default).
4. The **other pieces of the batch** get an **estimated** weight (≈): the average loss of the reference pieces, until they have a more recent manual weighing.
5. The batch page shows the **loss curve**, the 72-hour **loss rate** and the **estimated date** for reaching the target at the current rate (loss slows down near the end of drying: the real date is usually later).
6. When the batch is finished, its cells are released automatically.

*Tour de cave* shows the state of the 4 cells (live value, assigned piece) and can trigger an immediate collection.

**Published entities**: `sensor.salaisons_cellule_1` to `_4` — state = loss in %; attributes `nom`, `lot`, `piece`, `poids_g`, `depart_g`, `cible_g`, `objectif_pct`, `objectif_atteint`, `mesure_le`. They feed the dryer display and your automations; the app recreates them a few minutes after a Home Assistant restart.

### Calculations

| Value | Formula |
|---|---|
| Ingredient quantity | dose (g/kg) × total starting weight of the pieces (kg) |
| Curing time of a piece | max(minimum duration; ⌈weight (kg) × days/kg⌉), at least 1 day |
| End of batch curing | start date + time of the longest piece |
| Target weight | weight before salting × (1 − target) |
| Total loss | 1 − latest weight / weight before salting |
| Loss during drying | 1 − latest weight / pre-drying weight |
| Estimated weight (piece without a cell) | weight before salting × (1 − average loss of the reference pieces) |
| Loss rate | (weight 72 h ago − latest weight) / weight before salting, per day |

### "Weight increase" check

A weighing heavier than the previous one for the same piece is rejected until you confirm it; for the very first weighing the reference is the weight before salting + 5 % (spice coating). This catches typos and, later on, a drifting sensor.

### Recipe versions

Editing an **unused** recipe updates it. Editing a recipe **already used** by a batch creates the next version (v2, v3…) and archives the old one, so every batch keeps the exact recipe it was made with. A recipe in use cannot be deleted.

### Options

| Option | Role |
|---|---|
| `cellules` | Weight entities (in g) of cells 1 to 4, in order. Defaults match the supplied firmware. |
| `intervalle_collecte` | How often the cells are read, in seconds (30–3600). |
| `dev_mode` | Loads the code from `/share/salaisons-dev/app` instead of the image. Restarting the app applies changes. Keep it off in normal use. |
| `log_level` | Log verbosity. |

### Data and backup

The SQLite database and the photos (`/data/photos`) live in the app's `/data` folder: they are kept across updates and included in **Home Assistant backups** (full, or partial with the app selected). Nothing is sent outside your system.

### Troubleshooting

- **"Format d'image non pris en charge" (unsupported image format)**: the browser cannot read the file (often HEIC outside Safari). Set the camera to JPEG ("most compatible") or upload a screenshot.
- **"API injoignable" (API unreachable) / blank page**: check the app log (*Log* tab), then restart the app.
- **Update not showing**: *Apps → Install app → ⋮ → Check for updates*, then reload the page (Ctrl+F5).
- **Roll back**: restore the partial backup of the app taken before the update.
