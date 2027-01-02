# Fermentation

*[English below](#english)*

## Français

### Avertissement — sécurité alimentaire

Les dates limites sont des **repères de qualité**, calculés à partir d'une durée que vous choisissez. Elles ne garantissent pas qu'un bocal est sain. Jetez sans goûter un bocal bombé, qui fuit, qui n'est plus étanche ou qui sent mauvais. Les conserves peu acides (légumes, viandes) mal stérilisées peuvent transmettre le botulisme sans aucun signe visible : voir les [conseils de l'Anses](https://www.anses.fr/fr/content/le-botulisme-comment-se-premunir).

Durées fournies au départ : 12 mois pour les confitures, conserves, olives et cornichons (le [NCHFP](https://nchfp.uga.edu/how/can/general-information/storing-home-canned-foods) conseille de consommer les conserves maison dans l'année), 9 mois pour les légumes fermentés **gardés au réfrigérateur** ([University of Minnesota](https://extension.umn.edu/food-preservation/fermentation)). En cave, plus chaude, choisissez une durée plus courte.

### Faire l'inventaire

1. **Ajouter des bocaux** : un lot = des bocaux identiques faits en même temps. Choisissez le produit, une précision (abricot, au basilic…), le nombre et la date.
2. La date peut être précise, au mois, à la saison, à l'année ou **inconnue**. Pour une période, la date limite est comptée depuis son **premier jour**, par prudence. Un lot sans date va dans *À vérifier* ; vous pouvez lui fixer une date limite à la main.
3. Après l'ajout, le produit et la date restent remplis pour saisir le lot suivant.
4. À la fin, l'accueil propose d'**imprimer toutes les étiquettes** en un seul PDF. Cliquez sur *C'est imprimé* quand elles sont sorties.

Chaque bocal a un code : `B12-3` est le bocal 3 du lot B12.

### Sortir un bocal

- **Scanner** : ouvrez l'onglet *Scanner* et visez le QR code. Appuyez sur **Sortir aujourd'hui**, puis passez au bocal suivant.
- La caméra en direct demande que Home Assistant soit ouvert en **https** (Nabu Casa, par exemple). En http, le bouton *Prendre le QR code en photo* fait la même chose. On peut aussi taper le code du bocal.
- **Appareil photo du téléphone** : le QR code ouvre la fiche du lot avec le bouton *Sortir aujourd'hui*. Il faut être connecté à Home Assistant.
- **Sans étiquette** : bouton *Sortir* sur la fiche du lot.
- Une erreur ? *Annuler la sortie*, sur la fiche du lot ou dans l'onglet *Sorties*.

### Étiquettes

*Réglages → Étiquettes* : taille en mm (90 × 29 par défaut, Brother DK-11201), rouleau ou planche A4. Le QR code ouvre Home Assistant dans le navigateur ou dans son application mobile : essayez une étiquette avant d'imprimer une série. Si vous changez la date d'un lot, réimprimez ses étiquettes ; le QR code, lui, reste valable.

### Rappels et entités

Une fois par jour au plus, à l'heure réglée, une notification liste les bocaux si un nouveau lot est à manger bientôt (30 jours par défaut) ou vient de dépasser sa date. Elle peut aussi partir sur le téléphone (*Réglages → Rappels*).

| Entité | Valeur |
|---|---|
| `sensor.fermentation_bocaux_en_stock` | bocaux en cave |
| `sensor.fermentation_bocaux_a_manger` | bocaux à manger bientôt (liste dans l'attribut `bocaux`) |
| `sensor.fermentation_bocaux_date_depassee` | bocaux à date dépassée (idem) |

### Données

Tout est dans `/data/fermentation.db`, inclus dans les sauvegardes Home Assistant. Le lecteur de QR code est [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) ; les images ne quittent pas le téléphone.

## English

### Warning — food safety

Best-before dates are **quality guidelines** computed from a duration you choose. They do not guarantee that a jar is safe. Discard, without tasting, any jar that is bulging, leaking, unsealed or smells off. Poorly sterilised low-acid preserves (vegetables, meat) can cause botulism with no visible sign.

Built-in durations: 12 months for jams, preserves, olives and pickles ([NCHFP](https://nchfp.uga.edu/how/can/general-information/storing-home-canned-foods)), 9 months for **refrigerated** fermented vegetables ([University of Minnesota](https://extension.umn.edu/food-preservation/fermentation)). Use a shorter one in a warmer cellar.

### Usage

- **Ajouter des bocaux**: add a batch of identical jars, with a date known to the day, month, season, year, or unknown. For a period, the limit is counted from its first day. Jars without a date are listed under *À vérifier*.
- **Labels**: the home page prints all pending QR labels as one PDF; click *C'est imprimé* once done. `B12-3` is jar 3 of batch B12.
- **Scanner**: point the phone at a label and tap **Sortir aujourd'hui** to check the jar out. Live camera needs Home Assistant over **https**; over http, take a photo of the code instead, or type it. *Annuler la sortie* undoes it.
- **Réglages**: label size, roll or A4 sheet, what the QR code opens, reminder threshold and time, phone notification.
- **Entities**: `sensor.fermentation_bocaux_en_stock`, `sensor.fermentation_bocaux_a_manger`, `sensor.fermentation_bocaux_date_depassee`.

Data lives in `/data/fermentation.db`, included in Home Assistant backups. QR decoding uses [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0), in the browser.
