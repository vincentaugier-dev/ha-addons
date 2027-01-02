# Changelog

## 0.8.5

- Sortie par scan : scanner le QR de l'étiquette d'une pièce avec le téléphone ouvre la fiche du lot avec un bandeau « Pièce #N scannée » : **Sortir aujourd'hui** en un appui, ou *Juste consulter*. Une fois sortie, *Annuler la sortie* reste disponible. Fonctionne avec les étiquettes déjà imprimées (QR en lien ou vers l'app Home Assistant).

## 0.8.4

- Correctif cellules de charge : après une coupure de plus de 24 h, la collecte restait bloquée sur une journée vide (Home Assistant ne renvoie qu'un jour d'historique si on ne précise pas la fin). Les mesures manquées sont relues depuis l'historique, dans la limite de conservation du recorder (10 jours par défaut).
- Bouton « Sortir » sur chaque pièce d'un lot en cours : date et pesée de sortie facultative. La pièce libère sa cellule, n'est plus projetée ni pesée au tour de cave, et sa ligne est grisée dans le lot et le tour de cave. « Annuler la sortie » la remet en cave.
- Migration du schéma v10 → v11.

## 0.8.3

- Conditions de cave : pendant la sèche, « Dans la consigne, récemment » sur les dernières 24 h et 7 jours, à côté du temps dans la consigne depuis le début de la sèche (qui reste la base de l'indicateur bon / moyen / mauvais).

## 0.8.2

- Courbe type superposée à la courbe de perte : allure habituelle d'une sèche (perte rapide au début, puis ralentissement), de la perte au début de la sèche jusqu'à l'objectif au bout de la durée de sèche typique.
- Recettes : « Durée de sèche typique (semaines) » ; par défaut saucisson 5 semaines, magret 3, lonzo 10, coppa environ 14.
- Migration du schéma v9 → v10.

## 0.8.1

- Projection de la perte refaite : vitesse calculée sur les 7 derniers jours de sèche pour chaque pièce, avec un point par jour (dernière mesure du jour, cellule ou pesée du tour de cave), au lieu des 72 dernières heures de la cellule seule ; projection tracée depuis la dernière mesure de chaque pièce, dans sa couleur. L'objectif du lot est atteint quand la pièce la plus lente l'atteint.
- Fiche du lot : colonne « Objectif vers » (date et vitesse de chaque pièce).
- Calendrier : la sèche sans process va jusqu'à l'objectif estimé ; losange et échéance « objectif de perte atteint ».
- Historique : colonne « Objectif estimé » pour les lots en cours.

## 0.8.0

- Recettes : composition de la viande (ex. maigre de porc 85 %, gras de bardière 15 %, total contrôlé) et temps de préparation (« 2h30 », « 45 »).
- Lots : poids brut de viande sur tout lot (plus seulement en fabrication commune) ; les quantités d'ingrédients et le poids de chaque viande sont calculés dessus, rendement pièces / brut affiché ; temps de préparation réel, proposé d'après la recette. Repris sur la fiche PDF.
- Process : on peut sauter une étape (ex. pas d'étuvage) en choisissant une étape plus loin.
- Courbe de perte : une couleur par pièce (cellules et pesées manuelles), numéro de pièce au bout de chaque courbe, légende par pièce.
- Conditions de cave : zones de consigne tracées en pointillés de la couleur de la mesure ; « Effacer les relevés de cave » (Réglages), proposé aussi quand on change de capteur, puis relecture de 10 jours d'historique du nouveau capteur.
- Migration du schéma v8 → v9.

## 0.7.2

- Étiquettes : rotation du logo (par quart de tour) et taille du logo (50 à 150 % du QR code) réglables dans Réglages → Étiquettes.
- Contenu du QR code au choix : lien vers la fiche (navigateur), lien qui ouvre l'application Home Assistant du téléphone (`homeassistant://navigate/…`), ou texte lisible sans connexion (produit, recette, lot, pièce, date, poids de départ et cible).

## 0.7.1

- Fabrication commune : une mêlée faite à plusieurs (poids total de viande, nombre total de pièces, participants) ; les quantités d'ingrédients sont calculées sur toute la mêlée, seules les pièces gardées chez soi sont suivies. Repris sur la fiche PDF.
- Cartes, fiche et PDF des lots : le produit (Coppa, Magret séché…) en titre, le nom de la recette en petit.
- Migration du schéma v7 → v8.

## 0.7.0

- Conditions de cave : température et hygrométrie lues sur les capteurs Home Assistant choisis (Réglages → Cave et alertes), graphique sur la fiche du lot à côté de la courbe de perte, bilan pendant la sèche (moyennes, temps dans la consigne).
- Alertes : sèche trop rapide, perte qui stagne, sèche terminée, fin d'étape prévue, température ou hygrométrie hors consigne, cellule muette. Seuils réglables, notification Home Assistant et service notify (téléphone) au choix ; onglet Alertes, compteur dans le menu, alertes en haut des lots.
- Historique : conditions de cave pendant la sèche et indicateur bon / moyen / mauvais par lot ; comparaison par recette avec température, hygrométrie et temps dans la consigne.
- Modifier un lot : date de début, recette, notes, poids et épaisseurs, ajout ou retrait de pièces ; la durée de l'étape en cours est recalculée.
- Renommer une recette (toutes ses versions).
- L'interface utilise toute la largeur de l'écran sur ordinateur.
- Migration du schéma v6 → v7.

## 0.6.3

- Étiquettes drapeau : nom du produit en gras majuscules, à la verticale à côté du logo, taille adaptée à sa longueur.
- Marges élargies pour la zone non imprimable des imprimantes à rouleau (Brother QL).

## 0.6.2

- Étiquettes drapeau : QR code, lot, pièce, date de début et poids cible d'un côté ; logo et nom du produit de l'autre.
- Logo des étiquettes personnalisable (Réglages → Étiquettes), converti en noir et blanc.
- « Étiquettes QR » imprime une étiquette par pièce ; « Étiquette du lot » en imprime une pour tout le lot.

## 0.6.1

- Étiquettes « drapeau » à plier autour du fil de suspension (ex. 90 × 29 mm) : QR code, code du lot et numéro de pièce d'un côté ; logo, recette, lot, date de début et poids de l'autre.
- Format d'étiquette par défaut : 90 × 29 mm en drapeau (Brother DK-11201).

## 0.6.0

- Historique des lots : tous les lots en cours et terminés, durée, perte finale et écart à l'objectif, note de dégustation, problèmes ; recherche, filtres, tri ; comparaison par recette.
- Journal du lot : commentaires datés pendant le process et après (observation, problème, dégustation notée sur 5), rattachés à l'étape en cours et éventuellement à une pièce ; repris dans la fiche PDF.
- Process : enchaînement d'étapes par produit avec règle de durée (fixe, règle de salage, jours/kg, jusqu'à l'objectif de perte, libre) et minimum ; l'étape suivante est imposée et sa fin prévue calculée ; sortie du process possible. Quatre process d'exemple fournis.
- Liste des étapes éditable (Réglages → Étapes) : renommer, réordonner, ajouter, demander une pesée, désactiver.
- Correction des dates et notes d'une étape déjà saisie.
- Recettes : correction sur place (« Corriger cette version ») ou nouvelle version au choix ; process par défaut.
- Salage sous vide en jours/kg ou en jours/cm d'épaisseur + n jours ; épaisseur saisie par pièce.
- Étiquettes PDF avec QR code (lot et pièces), taille réglable, rouleau ou planche A4 ; le QR code ouvre la fiche du lot.
- Calendrier mensuel : frise des étapes faites, en cours et prévues de chaque lot, échéances et retards.
- Navigation : Lots en cours, Calendrier, Historique, Recettes, Tour de cave, Réglages.
- Migration du schéma v5 → v6.

## 0.5.0

- Cellules de charge : affectation d'une pièce à une cellule (1 à 4) sur la fiche du lot ; collecte automatique des poids depuis Home Assistant, avec rattrapage par l'historique du recorder.
- Pièces sans cellule : poids et perte estimés d'après les pièces témoins du lot.
- Courbe de perte (cellules et pesées manuelles), vitesse de perte sur 72 h, date estimée d'atteinte de l'objectif.
- Entités publiées `sensor.salaisons_cellule_1` à `_4` (perte, nom, poids, cible, objectif atteint) pour l'écran du séchoir et les automatisations.
- Tour de cave : état des 4 cellules, collecte à la demande.
- Options : entités des cellules, intervalle de collecte.
- Firmware ESPHome fourni dans `esphome/` (4 × HX711, tare et étalonnage depuis Home Assistant, écran LCD 1602 I²C).
- Migration du schéma v4 → v5.

## 0.4.0

- Photos : illustration fournie pour chaque produit, photo par défaut personnalisable par produit, photo propre à un lot (prise directement avec le téléphone).
- Photos réduites dans le navigateur, réencodées en JPEG côté serveur, métadonnées (EXIF, position GPS) supprimées.
- Écran « Produits » : photo par défaut, renommage, code de lot ; ajout de produits (ventrèche, bresaola…).
- Photo sur les cartes de lot, en tête de la fiche et dans la fiche PDF.
- Migration du schéma v3 → v4.

## 0.3.1

- Licence AGPL-3.0-or-later, lien vers le code source dans l'en-tête.

## 0.3.0

- Étapes de lot : salage sous vide → préparation/embossage → étuvage → fumage → sèche → homogénéisation → terminé (étapes facultatives sautables).
- Fumage : mélange de bois et durée.
- Pesée pré-sèche au passage en sèche : perte totale (vs poids avant salage) et perte en sèche affichées.
- Tour de cave : saisie groupée des pesées manuelles de toutes les pièces en cours.
- Contrôle « poids en hausse » : alerte si une pesée dépasse la précédente (ou le poids de départ +5 % pour une première pesée), confirmation requise.
- Fiche PDF de lot (pièces, étapes, quantités, historique des pesées).
- Recettes : durée minimale de salage en jours.
- Migration du schéma v2 → v3.

## 0.2.0

- Catalogue d'ingrédients (catégorie, dose max avec alerte, actif/inactif).
- Recettes : ingrédients en g/kg, objectif de perte, salage sous vide en jours/kg, consignes de sèche. Une recette déjà utilisée par un lot passe en nouvelle version quand on la modifie.
- Création de lot pièce par pièce : quantités calculées, durée de salage par pièce, date de sortie prévue.
- Migration du schéma v1 → v2.

## 0.1.0

- Squelette : FastAPI via Ingress, SQLite dans /data avec migrations versionnées, mode dev depuis /share/salaisons-dev.
