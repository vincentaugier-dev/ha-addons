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
| **Étape** | Phase du lot, avec dates de début et de fin. La liste des étapes se modifie dans *Réglages → Étapes*. |
| **Process** | Enchaînement d'étapes connu pour un produit (ex. coppa), avec une règle de durée par étape. Facultatif. |
| **Commentaire** | Note datée dans le journal du lot : observation, problème ou dégustation notée sur 5. |
| **Pesée** | Poids d'une pièce à une date : pré-sèche, manuelle, finale, ou mesure d'une cellule de charge. |

### Parcours d'un lot

1. **Ingrédients** — vérifiez le catalogue (*Réglages → Ingrédients*). Ajoutez vos épices ; indiquez une *dose max* pour les ingrédients à surveiller : toute recette qui la dépasse affiche une alerte. Un ingrédient *inactif* n'est plus proposé mais reste dans les recettes existantes.
2. **Recette** — *Recettes → Nouvelle recette* : produit, objectif de perte, ingrédients en g/kg, **process par défaut**. Cochez *Salage sous vide* et choisissez la règle : **jours par kg**, ou **jours par cm d'épaisseur + n jours** (n = 1 par défaut), avec si besoin une **durée minimale**. Les consignes de température et d'hygrométrie de sèche sont indicatives.
   La recette peut aussi garder la **composition de la viande** (ex. maigre de porc 85 %, gras de bardière 15 % ; le total doit faire 100 %) et le **temps de préparation** (« 2h30 » ou « 45 » minutes).
3. **Lot** — *Lots → Nouveau lot* : choisissez la recette, la date et le **process** (celui de la recette est proposé ; « Aucun » laisse les étapes au choix). Saisissez le poids de **chaque pièce avant salage**, et son **épaisseur** si la recette sale en jours/cm (la touche Entrée ajoute une ligne). Le panneau de droite calcule en direct le poids total, la cible, les **quantités à peser**, la date de fin de salage et les étapes du process.
   **Poids brut de viande** (facultatif) : la viande pesée avant préparation. S'il est saisi, les quantités d'ingrédients et le poids de chaque viande de la composition sont calculés dessus (sinon sur le poids des pièces), et le **rendement** pièces / brut s'affiche. Le **temps de préparation** réel se saisit aussi (celui de la recette est proposé).
   **Fabrication commune** : si la mêlée est faite à plusieurs et partagée, cochez *Fabrication commune* et indiquez le poids total de viande, le nombre total de pièces et les participants. Saisissez seulement **vos** pièces : les quantités d'ingrédients sont calculées sur toute la mêlée, tandis que la perte, les alertes et les étiquettes ne portent que sur vos pièces.
4. **Étapes** — sur la fiche du lot :
   - **avec un process**, l'étape suivante est proposée et sa fin prévue se calcule toute seule (voir *Process*) ; pour **sauter** une étape (ex. pas d'étuvage), choisissez une étape plus loin dans la liste. *Terminer le lot* reste possible à tout moment, et *Quitter le process* repasse le lot en étapes libres ;
   - **sans process**, *Passer à l'étape suivante* propose les étapes actives placées après l'étape en cours (ordre de *Réglages → Étapes*) ; on peut **sauter** des étapes, pas revenir en arrière ;
   - le bloc *Étapes* montre les étapes faites, en cours et **prévues** ; *Corriger* modifie les dates ou les notes d'une étape déjà saisie ;
   - **fumage** : mélange de bois et durée en heures ;
   - **sèche** : saisissez la **pesée pré-sèche** de chaque pièce (recommandé) ;
   - **terminer** : saisissez la pesée finale ; le lot passe en *Terminé*.
5. **Pesées** — *Tour de cave* liste toutes les pièces des lots en cours : saisissez les poids du jour (laissez vide ce que vous ne pesez pas) et enregistrez. Une pièce qui quitte la cave avant les autres (consommée, donnée…) : bouton **Sortir** sur sa ligne dans la fiche du lot, avec la date et une pesée de sortie facultative. Elle libère sa cellule, n'est plus projetée ni proposée au tour de cave, et sa ligne reste grisée ; *Annuler la sortie* la remet en cave. Plus rapide : **scannez le QR de l'étiquette de la pièce** avec le téléphone ; la fiche du lot s'ouvre avec un bandeau *Sortir aujourd'hui* (un appui) ou *Juste consulter*. Les étiquettes déjà imprimées conviennent (QR en lien ou vers l'app Home Assistant, pas en texte).
6. **Journal** — sur la fiche du lot, ajoutez des commentaires datés tout au long du process et après : *Observation*, *Problème* (signalé sur la carte du lot et dans l'historique) ou *Dégustation* avec une **note sur 5**. Chaque commentaire retient l'étape en cours à sa date et peut viser une pièce. Ils restent modifiables, même lot terminé.
7. **Modifier** — bouton *Modifier* sur la fiche du lot : date de début, recette (même produit), notes, poids et épaisseur des pièces ; ajout ou retrait de pièces (les pesées d'une pièce retirée sont supprimées). La durée prévue de l'étape en cours est recalculée ; le code du lot ne change pas.
8. **Fiche PDF** — bouton *Fiche PDF* sur la fiche du lot : pièces, étapes, quantités, historique des pesées, commentaires, photo.
9. **Étiquettes QR** — bouton *Étiquettes QR* : un PDF avec une étiquette par pièce (*Étiquette du lot* en fait une seule pour tout le lot) (code du lot, numéro de pièce, recette, date de début, poids de départ, cible) et un **QR code** qui ouvre la fiche du lot dans Home Assistant.

### Process et étapes

- **Réglages → Étapes** : la liste des étapes proposées. Renommez, réordonnez (colonne *Ordre*), ajoutez vos étapes (ex. *Bridage*), cochez *Pesée* pour qu'une pesée soit demandée en y entrant, désactivez celles que vous n'utilisez pas. Les étapes fournies ne se suppriment pas ; une étape déjà utilisée non plus (désactivez-la).
- **Réglages → Process** : un process par produit, avec ses étapes dans l'ordre et une **règle de durée** pour chacune :

| Règle | Fin prévue de l'étape |
|---|---|
| Durée fixe | début + n jours |
| Règle de salage de la recette | début + durée de salage de la pièce la plus longue (jours/kg ou jours/cm) |
| Jours par kg | début + n jours × poids de la pièce la plus lourde (kg) |
| Jusqu'à l'objectif de perte | date estimée d'après la vitesse de perte des cellules ; à défaut, le minimum |
| Pas de durée prévue | aucune |

  Chaque règle accepte un **minimum** en jours et une **consigne** (température, hygrométrie…). Quatre process d'exemple sont fournis (coppa, lonzo, magret, saucisson) avec des durées libres : réglez-les selon vos habitudes. Modifier un process s'applique aux prochaines étapes des lots qui le suivent.

### Historique

*Historique* liste tous les lots, en cours et terminés : durée totale et durée de sèche, perte finale et **écart à l'objectif**, **conditions de cave pendant la sèche** (température et hygrométrie moyennes, part du temps dans la consigne), **indicateur** *Bon / Moyen / Mauvais*, note de dégustation moyenne, nombre de problèmes et de commentaires. L'indicateur retient le moins bon de ces critères, affichés au survol : temps dans la consigne, alertes de vitesse de sèche, écart à l'objectif d'un lot terminé (≤ 3 points bon, ≤ 6 moyen), note de dégustation, problèmes signalés. Recherche (code, recette, texte des commentaires), filtres par statut, produit et recette, tri par colonne. Les lignes avec un problème ou une note ≤ 2 sont surlignées. Le tableau *Comparaison par recette* fait les moyennes des lots terminés de chaque recette, toutes versions confondues (les versions utilisées sont indiquées).

### Cave et alertes

*Réglages → Cave et alertes* :

- **Capteurs de la cave** : choisissez les entités `sensor.` de température et d'hygrométrie de la cave (la liste propose les capteurs de Home Assistant). Leurs relevés sont copiés à chaque collecte, par tranches de 10 minutes (10 jours d'historique rattrapés au premier passage, selon la durée de conservation du recorder).
- **Consignes** : température et hygrométrie visées. Les consignes de sèche d'une recette remplacent celles-ci pour ses lots.
- **Seuils** : écart toléré autour de chaque consigne, durée hors consigne avant alerte, vitesse de sèche maximale et minimale (en points de perte par jour, calculée sur les 7 derniers jours de sèche avec les cellules et les pesées), délai sans mesure d'une cellule. Un seuil vide coupe l'alerte correspondante.

| Alerte | Niveau | Quand |
|---|---|---|
| Sèche trop rapide | Alerte | vitesse > seuil max (risque de croûtage) |
| Perte qui stagne | Attention | vitesse < seuil min après 3 jours de sèche, objectif non atteint |
| Sèche terminée | Info | perte moyenne ≥ objectif pendant la sèche |
| Fin d'étape | Info | fin prévue de l'étape en cours atteinte |
| Température / hygrométrie | Alerte | toutes les valeurs hors consigne ± écart pendant la durée réglée, avec au moins un lot en sèche |
| Cellule muette | Attention | une cellule avec une pièce ne mesure plus depuis le délai réglé |

Les alertes sont vérifiées à chaque collecte (*Alertes → Vérifier maintenant* pour le faire tout de suite). Une alerte s'ouvre quand sa condition apparaît et se ferme d'elle-même quand elle disparaît. Chaque nouvelle alerte crée une **notification Home Assistant** ; avec un **service de notification** (ex. `notify.mobile_app_mon_telephone`), elle arrive aussi sur le téléphone, à partir du niveau choisi. Les alertes en cours s'affichent en haut de *Lots* et de la fiche du lot ; l'onglet *Alertes* garde aussi les alertes terminées. *Vu* retire une alerte du compteur.

Sur la fiche du lot, le graphique **Conditions de cave** montre la température et l'hygrométrie depuis le début du lot, sur la même échelle de jours que la courbe de perte, avec les zones de consigne. Le bilan donne les moyennes, minimums et maximums **pendant la sèche** et la part du temps passée dans la consigne : *Bon* à partir de 90 %, *Moyen* à partir de 70 %, *Mauvais* en dessous. Une heure compte dans la consigne si la température et l'hygrométrie restent dans l'écart toléré (Réglages). Pendant la sèche, la même part est aussi donnée sur les **dernières 24 h et 7 jours**, plus parlante au quotidien ; l'indicateur reste calculé sur toute la sèche.

### Calendrier

*Calendrier* affiche un mois : une ligne par lot, une barre par étape (pleine = faite ou en cours, hachurée = prévue d'après le process ; contour rouge = fin prévue dépassée), une ligne verticale pour aujourd'hui. Sous la frise, la liste des **échéances** du mois (fins d'étapes prévues, étapes en retard, lots terminés) et des commentaires. Flèches pour changer de mois.

### Étiquettes et QR code

- **Réglages → Étiquettes** : taille de l'étiquette en mm (90 × 29, en drapeau, par défaut : Brother DK-11201). Par défaut, une étiquette par page pour une imprimante à rouleau ; cochez *Planche A4* pour imprimer sur des planches d'étiquettes.
- **Drapeau** : pour accrocher l'étiquette au fil de suspension. D'un côté du pli central en pointillé, le QR code avec le code du lot, le numéro de pièce, la date de début et le poids cible ; de l'autre, le logo et le nom du produit en majuscules, à la verticale (6 mm laissés libres pour le fil). Le logo se change dans *Réglages → Étiquettes* : une image carrée (un logo rond y tient parfaitement), imprimée en noir et blanc à la taille du QR code. Pliez l'étiquette en deux autour du fil, faces collantes l'une contre l'autre : une face de chaque côté. Formats testés : 90 × 29 mm (DK-11201), 100 × 62 mm (DK-11202) et 102 × 51 mm ; sur les formats hauts, le QR code est agrandi au-dessus du code.
- **Logo** : *Rotation du logo* le tourne par quart de tour (ex. 90° sens antihoraire) et *Taille du logo* l'agrandit ou le réduit (100 % = taille du QR code, jusqu'à 150 %).
- **Contenu du QR code** : *Lien vers la fiche* (navigateur, il faut se connecter à Home Assistant), *Lien vers l'application* (ouvre l'app Home Assistant du téléphone, déjà connectée, sur la fiche du lot ; testez sur votre téléphone avant d'imprimer une série) ou *Texte* (produit, recette, lot, pièce, date, poids de départ et cible, lisible par n'importe quel lecteur sans réseau ni compte, mais sans ouvrir la fiche).
- Le QR code contient l'adresse du panneau Salaisons dans Home Assistant suivie de `?lot=CODE` : en l'ouvrant, l'app affiche directement la fiche du lot. Par défaut l'adresse est celle utilisée pour ouvrir l'app ; pour scanner depuis l'extérieur de la maison, indiquez dans *Adresse ouverte par le QR code* l'adresse externe du panneau (Nabu Casa ou votre domaine). Il faut être connecté à Home Assistant pour voir la fiche.

### Photos et produits

- Chaque produit a une **illustration** fournie. Dans *Réglages → Produits*, *Mettre ma photo* la remplace par votre **photo par défaut**, utilisée par tous les lots de ce produit ; *Illustration* revient au dessin.
- Sur la fiche d'un lot, *Photo du lot* donne au lot sa **propre photo** (sur téléphone, l'appareil photo est proposé) ; *Retirer* revient à la photo du produit.
- Les photos sont réduites (1600 px) avant l'envoi, réencodées en JPEG et **débarrassées de leurs métadonnées** (EXIF, position GPS). Formats : ceux que votre navigateur sait ouvrir (JPEG, PNG, WebP ; HEIC selon le navigateur).
- *Produits* permet aussi d'**ajouter un produit** (ventrèche, bresaola…) avec son **code de lot** (1 à 3 lettres, unique) : `V-2026-01`.

### Cellules de charge

Matériel, câblage, firmware ESPHome et étalonnage : voir `esphome/README.md` dans le [dépôt](https://github.com/vincentaugier-dev/ha-addons/tree/main/esphome).

1. **Tarez** la cellule crochet vide (bouton *Cellule N tarer* dans Home Assistant), puis accrochez la pièce.
2. Sur la fiche du lot, colonne **Cellule**, choisissez le numéro de la cellule : la pièce devient **témoin**. Une cellule ne porte qu'une pièce à la fois ; une cellule occupée est indiquée dans la liste.
3. L'app lit le poids toutes les `intervalle_collecte` secondes (option, 120 s par défaut) et récupère aussi l'**historique** de Home Assistant : une coupure de l'app ne fait pas perdre de mesures (dans la limite de conservation du recorder, 10 jours par défaut).
4. Les **autres pièces du lot** reçoivent un poids **estimé** (≈) : même perte que la moyenne des témoins, tant qu'elles n'ont pas de pesée manuelle plus récente.
5. La fiche du lot affiche la **courbe de perte**, la **vitesse** sur les 7 derniers jours, et pour chaque pièce sa **projection** et la **date estimée** d'atteinte de l'objectif au rythme actuel (reprise dans le calendrier et l'historique) (la perte ralentit en fin de sèche : la date réelle est en général plus tardive).
6. À la fin du lot, les cellules sont libérées automatiquement.

*Tour de cave* montre l'état des 4 cellules (valeur en direct, pièce affectée) et permet une collecte immédiate.

**Entités publiées** : `sensor.salaisons_cellule_1` à `_4` — état = perte en % ; attributs `nom`, `lot`, `piece`, `poids_g`, `depart_g`, `cible_g`, `objectif_pct`, `objectif_atteint`, `mesure_le`. Elles alimentent l'écran du séchoir et vos automatisations ; elles sont recréées par l'app quelques minutes après un redémarrage de Home Assistant.

### Calculs

| Valeur | Formule |
|---|---|
| Quantité d'un ingrédient | dose (g/kg) × poids total des pièces au départ (kg) |
| Durée de salage d'une pièce (jours/kg) | max(durée minimale ; ⌈poids (kg) × jours/kg⌉), au moins 1 jour |
| Durée de salage d'une pièce (jours/cm) | max(durée minimale ; ⌈épaisseur (cm) × jours/cm + n⌉), au moins 1 jour |
| Fin de salage du lot | date de début + durée de la pièce la plus longue |
| Poids cible | poids avant salage × (1 − objectif) |
| Perte totale | 1 − dernier poids / poids avant salage |
| Perte en sèche | 1 − dernier poids / poids pré-sèche |
| Poids estimé (pièce sans cellule) | poids avant salage × (1 − perte moyenne des témoins) |
| Vitesse de perte | pente (moindres carrés) de la perte sur les 7 derniers jours de sèche, un point par jour : la dernière mesure du jour, cellule ou pesée du tour de cave |
| Courbe type | perte au début de la sèche L0 + (objectif − L0) × (1 − e^(−2t/D)) / (1 − e^(−2)), D = durée de sèche typique de la recette (par défaut : saucisson 5 sem., magret 3, lonzo 10, coppa ≈ 14) : à titre indicatif |
| Objectif atteint vers | pour chaque pièce : dernière mesure + (objectif − perte) / vitesse ; pour le lot : la pièce la plus lente |

### Contrôle « poids en hausse »

Une pesée plus lourde que la précédente de la même pièce est refusée tant que vous ne la confirmez pas ; pour une toute première pesée, la référence est le poids avant salage + 5 % (enrobage d'épices). Cela attrape les fautes de frappe et, plus tard, un capteur qui dérive.

### Versions de recette

Une recette se **corrige sur place** : *Corriger cette version* met à jour la version actuelle, y compris pour les lots qui l'utilisent (la date de correction est affichée). Pour garder l'ancienne recette intacte sur les lots déjà faits, *Enregistrer en v2* crée la version suivante et archive l'ancienne ; les nouveaux lots prennent la nouvelle version. Une recette utilisée ne peut pas être supprimée. Changer le **nom** renomme la recette et toutes ses versions.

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
- **Relevés de cave faux (mauvais capteur choisi)** : corrigez les capteurs dans *Réglages → Cave et alertes* ; l'app propose alors d'effacer les relevés de l'ancien capteur et relit 10 jours d'historique du nouveau. Le bouton *Effacer les relevés de cave* fait la même chose pour les deux mesures.
- **Pas de courbe « Conditions de cave »** : vérifiez les capteurs dans *Réglages → Cave et alertes* et que le recorder de Home Assistant les enregistre ; les relevés arrivent à la collecte suivante.
- **Pas de notification sur le téléphone** : le service doit exister dans *Outils de développement → Actions* (ex. `notify.mobile_app_…`) ; vérifiez aussi le niveau choisi.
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
| **Stage** (*étape*) | A phase of the batch, with start and end dates. The stage list is edited in *Réglages → Étapes*. |
| **Process** | A known sequence of stages for a product (e.g. coppa), with a duration rule per stage. Optional. |
| **Comment** (*commentaire*) | A dated note in the batch log: observation, problem, or tasting rated out of 5. |
| **Weighing** (*pesée*) | A piece's weight on a date: pre-drying, manual, final, or a load-cell reading. |

### Batch workflow

1. **Ingredients** — check the catalogue (*Réglages → Ingrédients*). Add your spices; set a *max dose* on ingredients you want to watch: any recipe exceeding it shows a warning. An *inactive* ingredient is no longer offered but stays in existing recipes.
2. **Recipe** — *Recettes → Nouvelle recette*: product, loss target, ingredients in g/kg, **default process**. Tick *Salage sous vide* (vacuum curing) and pick the rule: **days per kg**, or **days per cm of thickness + n days** (n = 1 by default), plus an optional **minimum duration**. Drying temperature and humidity are indicative.
   The recipe can also keep the **meat composition** (e.g. lean pork 85 %, back fat 15 %; the total must be 100 %) and the **preparation time** ("2h30" or "45" minutes).
3. **Batch** — *Lots → Nouveau lot*: pick the recipe, the date and the **process** (the recipe's one is suggested; "Aucun" leaves stages free). Enter the weight of **each piece before salting**, and its **thickness** if the recipe cures in days/cm (Enter adds a row). The right-hand panel computes live the total weight, the target, the **quantities to weigh out**, the end of curing and the process stages.
   **Raw meat weight** (optional): the meat weighed before preparation. When entered, ingredient quantities and the weight of each meat of the composition are computed from it (otherwise from the pieces), and the pieces / raw **yield** is shown. The actual **preparation time** can be entered too (the recipe's is suggested).
   **Shared batch** (*Fabrication commune*): if the meat mix is made by several people and shared, tick it and enter the total meat weight, the total number of pieces and the participants. Enter only **your** pieces: ingredient quantities are computed for the whole mix, while loss, alerts and labels cover only your pieces.
4. **Stages** — on the batch page:
   - **with a process**, the next stage is suggested and its planned end is computed (see *Process*); to **skip** a stage (e.g. no fermentation), pick a later stage in the list. *Terminer le lot* (finish) is always available, and *Quitter le process* switches the batch back to free stages;
   - **without a process**, *Passer à l'étape suivante* offers the active stages placed after the current one (order from *Réglages → Étapes*); stages can be **skipped**, not reversed;
   - the *Étapes* block shows done, current and **planned** stages; *Corriger* edits the dates or notes of a stage already entered;
   - **smoking**: wood blend and duration in hours;
   - **drying**: enter each piece's **pre-drying weight** (recommended);
   - **finish**: enter the final weighing; the batch becomes *Terminé* (done).
5. **Weighings** — *Tour de cave* lists every piece of the batches in progress: enter today's weights (leave blank what you don't weigh) and save. A piece leaving the cellar before the others (eaten, given away…): **Sortir** button on its row in the batch page, with the date and an optional exit weighing. It frees its load cell, is no longer projected or listed for weighing, and its row stays greyed out; *Annuler la sortie* puts it back. Faster: **scan the QR on the piece's label** with your phone; the batch page opens with a banner *Sortir aujourd'hui* (exit today, one tap) or *Juste consulter* (just look). Labels already printed work (QR as a link or to the Home Assistant app, not as text).
6. **Log** (*Journal*) — on the batch page, add dated comments throughout the process and afterwards: *Observation*, *Problème* (problem, flagged on the batch card and in the history) or *Dégustation* (tasting) with a **rating out of 5**. Each comment records the stage in progress on its date and can target one piece. They stay editable, even after the batch is finished.
7. **Edit** — *Modifier* button on the batch page: start date, recipe (same product), notes, weight and thickness of the pieces; add or remove pieces (a removed piece's weighings are deleted). The current stage's planned end is recomputed; the batch code does not change.
8. **PDF sheet** — *Fiche PDF* button on the batch page: pieces, stages, quantities, weighing history, comments, photo.
9. **QR labels** — *Étiquettes QR* button: a PDF with one label per piece (*Étiquette du lot* makes a single one for the whole batch) (batch code, piece number, recipe, start date, starting weight, target) and a **QR code** that opens the batch page in Home Assistant.

### Processes and stages

- **Réglages → Étapes**: the list of stages offered. Rename, reorder (*Ordre* column), add your own (e.g. *Bridage*, tying), tick *Pesée* to ask for a weighing when entering it, deactivate the ones you don't use. Built-in stages can't be deleted, nor can a stage already in use (deactivate it).
- **Réglages → Process**: one process per product, with its stages in order and a **duration rule** for each:

| Rule | Planned end of the stage |
|---|---|
| Fixed duration | start + n days |
| Recipe curing rule | start + curing time of the longest piece (days/kg or days/cm) |
| Days per kg | start + n days × weight of the heaviest piece (kg) |
| Until the loss target | date estimated from the load cells' loss rate; otherwise the minimum |
| No planned duration | none |

  Every rule accepts a **minimum** in days and a **set-point** note (temperature, humidity…). Four example processes are provided (coppa, lonzo, magret, saucisson) with free durations: adjust them to your own practice. Editing a process applies to the next stages of the batches that follow it.

### History

*Historique* lists every batch, in progress and finished: total and drying duration, final loss and **gap to target**, **cellar conditions during drying** (average temperature and humidity, share of time within set-points), a *Bon / Moyen / Mauvais* (good / fair / poor) **indicator**, average tasting rating, number of problems and comments. The indicator keeps the worst of these criteria, shown on hover: time within set-points, drying-rate alerts, gap to target of a finished batch (≤ 3 points good, ≤ 6 fair), tasting rating, reported problems. Search (code, recipe, comment text), filters by status, product and recipe, sortable columns. Rows with a problem or a rating ≤ 2 are highlighted. The *Comparaison par recette* table averages the finished batches of each recipe across versions (the versions used are listed).

### Cellar and alerts

*Réglages → Cave et alertes*:

- **Cellar sensors**: pick the temperature and humidity `sensor.` entities of the cellar (the list offers Home Assistant's sensors). Their readings are copied at every collection, in 10-minute buckets (10 days of history caught up on the first run, within the recorder's retention).
- **Set-points**: target temperature and humidity. A recipe's drying set-points override them for its batches.
- **Thresholds**: allowed deviation around each set-point, time out of range before alerting, maximum and minimum drying rate (loss points per day, computed over the last 7 days of drying from load cells and weighings), time without readings from a cell. An empty threshold turns that alert off.

| Alert | Level | When |
|---|---|---|
| Drying too fast | Alerte | rate > max threshold (case-hardening risk) |
| Loss stalling | Attention | rate < min threshold after 3 days of drying, target not reached |
| Drying finished | Info | mean loss ≥ target during drying |
| End of stage | Info | planned end of the current stage reached |
| Temperature / humidity | Alerte | every reading outside set-point ± deviation for the set duration, with at least one batch drying |
| Silent cell | Attention | a cell holding a piece has not reported for the set delay |

Alerts are checked at every collection (*Alertes → Vérifier maintenant* to run it now). An alert opens when its condition appears and closes by itself when it goes away. Every new alert creates a **Home Assistant notification**; with a **notify service** (e.g. `notify.mobile_app_my_phone`) it also reaches your phone, from the chosen level up. Active alerts show at the top of *Lots* and of the batch page; the *Alertes* tab also keeps past alerts. *Vu* (seen) removes an alert from the counter.

On the batch page, the **Conditions de cave** chart shows temperature and humidity since the batch started, on the same day scale as the loss curve, with the set-point bands. The summary gives averages, minimums and maximums **during drying** and the share of time spent within the set-points: *Bon* (good) from 90 %, *Moyen* (fair) from 70 %, *Mauvais* (poor) below. An hour counts as within set-points if temperature and humidity stay inside the allowed margin (Réglages). While drying, the same share is also shown over the **last 24 h and 7 days**, more telling day to day; the indicator is still computed over the whole drying phase.

### Calendar

*Calendrier* shows one month: a row per batch, a bar per stage (solid = done or in progress, hatched = planned from the process; red outline = planned end overdue), and a vertical line for today. Below, the month's **due dates** (planned stage ends, overdue stages, finished batches) and comments. Arrows change month.

### Labels and QR code

- **Logo**: *Rotation du logo* turns it by quarter turns (e.g. 90° counter-clockwise) and *Taille du logo* scales it (100 % = QR code size, up to 150 %).
- **QR code content**: link to the batch page (browser, Home Assistant login needed), link to the app (opens the Home Assistant Companion app, already signed in, on the batch page; test it on your phone before printing a series), or plain text (product, recipe, batch, piece, date, starting and target weight, readable by any scanner offline, but it does not open the page).

- **Réglages → Étiquettes**: label size in mm (90 × 29, flag layout, by default: Brother DK-11201). One label per page for a roll printer by default; tick *Planche A4* to print on A4 label sheets.
- **Flag** (*Drapeau*): to hang the label on the hanging string. One side of the dotted centre fold holds the QR code with the batch code, piece number, start date and target weight; the other holds the logo and the product name in capitals, set vertically (6 mm left free for the string). The logo is set in *Réglages → Étiquettes*: a square image (a round logo fits perfectly), printed in black and white at the size of the QR code. Fold the label around the string, adhesive sides together: one face on each side. Tested sizes: 90 × 29 mm (DK-11201), 100 × 62 mm (DK-11202) and 102 × 51 mm; on taller sizes the QR code is enlarged above the code.
- The QR code holds the address of the Salaisons panel in Home Assistant followed by `?lot=CODE`: opening it takes the app straight to the batch page. By default the address is the one used to open the app; to scan from outside your home, enter the panel's external address (Nabu Casa or your own domain) in *Adresse ouverte par le QR code*. You must be signed in to Home Assistant to see the page.

### Photos and products

- Each product comes with an **illustration**. In *Réglages → Produits* (products), *Mettre ma photo* replaces it with your **default photo**, used by every batch of that product; *Illustration* switches back to the drawing.
- On a batch page, *Photo du lot* gives the batch **its own photo** (phones offer the camera); *Retirer* (remove) falls back to the product photo.
- Photos are downscaled (1600 px) before upload, re-encoded as JPEG and **stripped of metadata** (EXIF, GPS location). Formats: whatever your browser can open (JPEG, PNG, WebP; HEIC depending on the browser).
- *Produits* also lets you **add a product** (ventrèche, bresaola…) with its **batch code** (1–3 letters, unique): `V-2026-01`.

### Load cells

Hardware, wiring, ESPHome firmware and calibration: see `esphome/README.md` in the [repository](https://github.com/vincentaugier-dev/ha-addons/tree/main/esphome).

1. **Tare** the cell with the hook empty (*Cellule N tarer* button in Home Assistant), then hang the piece.
2. On the batch page, **Cellule** column, pick the cell number: the piece becomes a **reference piece**. A cell holds one piece at a time; occupied cells are shown in the list.
3. The app reads the weight every `intervalle_collecte` seconds (option, 120 s by default) and also fetches Home Assistant **history**, so an app outage loses no readings (within the recorder retention, 10 days by default).
4. The **other pieces of the batch** get an **estimated** weight (≈): the average loss of the reference pieces, until they have a more recent manual weighing.
5. The batch page shows the **loss curve**, the **loss rate** over the last 7 days and, for each piece, its **projection** and the **estimated date** for reaching the target at the current rate (also shown in the calendar and history) (loss slows down near the end of drying: the real date is usually later).
6. When the batch is finished, its cells are released automatically.

*Tour de cave* shows the state of the 4 cells (live value, assigned piece) and can trigger an immediate collection.

**Published entities**: `sensor.salaisons_cellule_1` to `_4` — state = loss in %; attributes `nom`, `lot`, `piece`, `poids_g`, `depart_g`, `cible_g`, `objectif_pct`, `objectif_atteint`, `mesure_le`. They feed the dryer display and your automations; the app recreates them a few minutes after a Home Assistant restart.

### Calculations

| Value | Formula |
|---|---|
| Ingredient quantity | dose (g/kg) × total starting weight of the pieces (kg) |
| Curing time of a piece (days/kg) | max(minimum duration; ⌈weight (kg) × days/kg⌉), at least 1 day |
| Curing time of a piece (days/cm) | max(minimum duration; ⌈thickness (cm) × days/cm + n⌉), at least 1 day |
| End of batch curing | start date + time of the longest piece |
| Target weight | weight before salting × (1 − target) |
| Total loss | 1 − latest weight / weight before salting |
| Loss during drying | 1 − latest weight / pre-drying weight |
| Estimated weight (piece without a cell) | weight before salting × (1 − average loss of the reference pieces) |
| Loss rate | least-squares slope of the loss over the last 7 days of drying, one point per day: the day's latest reading, load cell or manual weighing |
| Reference curve | loss at drying start L0 + (target − L0) × (1 − e^(−2t/D)) / (1 − e^(−2)), D = the recipe's typical drying time (defaults: saucisson 5 weeks, magret 3, lonzo 10, coppa ≈ 14): a rough guide |
| Target reached around | per piece: latest reading + (target − loss) / rate; for the batch: the slowest piece |

### "Weight increase" check

A weighing heavier than the previous one for the same piece is rejected until you confirm it; for the very first weighing the reference is the weight before salting + 5 % (spice coating). This catches typos and, later on, a drifting sensor.

### Recipe versions

A recipe is **corrected in place**: *Corriger cette version* updates the current version, including for the batches that use it (the correction date is shown). To keep the old recipe untouched on batches already made, *Enregistrer en v2* creates the next version and archives the old one; new batches use the new version. A recipe in use cannot be deleted. Changing the **name** renames the recipe and all its versions.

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
- **Wrong cellar readings (wrong sensor picked)**: fix the sensors in *Réglages → Cave et alertes*; the app then offers to delete the old sensor's readings and reads 10 days of history from the new one. The *Effacer les relevés de cave* button does the same for both measurements.
- **No "Conditions de cave" chart**: check the sensors in *Réglages → Cave et alertes* and that Home Assistant's recorder keeps them; readings arrive at the next collection.
- **No phone notification**: the service must exist in *Developer tools → Actions* (e.g. `notify.mobile_app_…`); also check the chosen level.
- **Roll back**: restore the partial backup of the app taken before the update.
