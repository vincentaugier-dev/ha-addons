<p align="center"><img src="salaisons/logo.png" alt="Salaisons" width="320"></p>

<p align="center">
  <b>Français</b> · <a href="README.en.md">English</a>
</p>

> Ce dépôt contient deux apps Home Assistant : **Salaisons** (ci-dessous) et **[Fermentation](fermentation/DOCS.md)**, l'inventaire des bocaux de la cave avec dates limites et étiquettes QR.

# Salaisons — app Home Assistant

Suivi des salaisons maison dans Home Assistant : recettes, lots, salage sous vide, étuvage, fumage, sèche, pesées et perte de poids, fiche PDF.

L'app tourne sur votre Home Assistant (Home Assistant OS), s'ouvre dans la barre latérale et dans l'app mobile Home Assistant, et garde toutes ses données chez vous.

> [!WARNING]
> **Sécurité alimentaire.** Salaisons est un outil de suivi. Il ne remplace ni les bonnes pratiques d'hygiène, ni la réglementation, ni l'avis d'un professionnel. Les recettes, doses (notamment de sel nitrité), durées, températures et objectifs de perte saisis ou affichés — y compris dans les exemples et les captures de cette page — **ne sont pas des recommandations**. La fabrication de produits crus séchés comporte des risques sanitaires réels ; vous en restez seul responsable. Le logiciel est fourni sans aucune garantie (voir la [licence](LICENSE)).

![Liste des lots](docs/img/lots.png)

## Fonctionnalités

- **Catalogue d'ingrédients** par catégorie (sel, sucre, épice, aromate, ferment), avec une **dose maximale** facultative : une recette qui la dépasse est signalée.
- **Recettes** : ingrédients en g/kg, objectif de perte, salage sous vide en **jours par kg** ou en **jours par cm d'épaisseur + n jours**, avec une **durée minimale**, consignes de sèche. Une recette se **corrige sur place**, ou passe en **nouvelle version** au choix pour que les lots déjà faits gardent l'ancienne.
- **Lots** saisis **pièce par pièce** (poids avant salage). Les quantités d'ingrédients, la durée de salage de chaque pièce et la date de sortie sont calculées à la saisie.
- **Étapes** : liste éditable (salage sous vide, préparation, étuvage, fumage, sèche, homogénéisation… plus les vôtres).
- **Process** par produit : les étapes dans l'ordre avec leur règle de durée (fixe, règle de salage, jours/kg, jusqu'à l'objectif de perte). L'étape suivante est imposée et sa date prévue calculée.
- **Journal** de chaque lot : observations, problèmes et dégustations notées sur 5, tout au long du process et après.
- **Historique** des lots avec perte finale, écart à l'objectif, **conditions de cave pendant la sèche**, indicateur *bon / moyen / mauvais*, notes de dégustation et problèmes, et **comparaison par recette**.
- **Alertes** : sèche trop rapide, perte qui stagne, sèche terminée, fin d'étape, température ou hygrométrie hors consigne, cellule muette ; notification Home Assistant et sur le téléphone.
- **Conditions de cave** : température et hygrométrie lues sur vos capteurs Home Assistant, affichées sur chaque lot à côté de la courbe de perte.
- **Lots modifiables** après création (date, recette, pièces) et **recettes renommables**.
- **Calendrier** mensuel des étapes faites, en cours et prévues de tous les lots.
- **Étiquettes QR** (lot et pièces) en PDF, pour imprimante à rouleau ou planche A4 : le QR code ouvre la fiche du lot.
- **Pesée pré-sèche** au passage en sèche : l'app affiche la **perte totale** (depuis le poids avant salage) et la **perte en sèche**.
- **Tour de cave** : un seul écran pour saisir les pesées de toutes les pièces en cours.
- **Contrôle « poids en hausse »** : une pesée plus lourde que la précédente demande une confirmation (erreur de saisie ou capteur qui dérive).
- **Fiche PDF** par lot : pièces, étapes, quantités, historique des pesées, commentaires, photo.
- **Photos** : une illustration par produit, remplaçable par votre photo par défaut ; une photo propre à chaque lot, prise directement avec le téléphone. Les métadonnées (dont la position GPS) sont supprimées à l'enregistrement.
- **Produits personnalisés** (ventrèche, bresaola…) avec leur code de lot.
- **Cellules de charge** (ESP32 + HX711, firmware ESPHome fourni) : une pièce témoin par cellule, pesée automatique, perte estimée pour les autres pièces du lot, **courbe de perte**, vitesse et date estimée d'atteinte de l'objectif, entités Home Assistant pour l'écran du séchoir et les automatisations.
- Interface claire sur ordinateur comme sur téléphone, données dans une base SQLite locale incluse dans les sauvegardes Home Assistant.

| Fiche d'un lot | Tour de cave |
|---|---|
| ![Fiche d'un lot](docs/img/lot-coppa.png) | ![Tour de cave](docs/img/tour-de-cave.png) |

| Nouveau lot | Recette |
|---|---|
| ![Nouveau lot](docs/img/nouveau-lot.png) | ![Recette](docs/img/recette.png) |

| Historique | Alertes |
|---|---|
| ![Historique](docs/img/historique.png) | ![Alertes](docs/img/alertes.png) |

| Produits | Ingrédients |
|---|---|
| ![Produits](docs/img/produits.png) | ![Ingrédients](docs/img/ingredients.png) |

| Sur téléphone | Fiche PDF |
|---|---|
| ![Mobile](docs/img/mobile-lot.png) | ![Fiche PDF](docs/img/fiche-pdf-1.png) |

*Captures réalisées avec des données de démonstration.*

## Installation

Prérequis : **Home Assistant OS** (ou une installation Supervised), machine **x86-64**. Les installations « Container » et « Core » n'ont pas d'apps.

1. Paramètres → **Apps** → **Installer une app** → ⋮ → **Dépôts**.
2. Ajouter `https://github.com/vincentaugier-dev/ha-addons`.
3. Installer **Salaisons**, puis **Démarrer**. Activer « Afficher dans la barre latérale ».

> L'adresse se saisit dans la boutique des **Apps**, pas dans le **Marketplace** (qui installe des intégrations et des cartes, pas des apps).

## Utilisation

Le guide complet — parcours d'un lot, calculs, options, sauvegarde, dépannage — est dans l'onglet **Documentation** de l'app, et ici : [salaisons/DOCS.md](salaisons/DOCS.md).

## Mises à jour

Paramètres → Apps → Installer une app → ⋮ → **Vérifier les mises à jour**, puis **Mettre à jour** sur la fiche de l'app (cochez la sauvegarde préalable). Le schéma de la base est migré automatiquement au démarrage. Il est conseillé de **laisser la mise à jour automatique désactivée** et de lire le [journal des modifications](salaisons/CHANGELOG.md) avant chaque mise à jour.

## Cellules de charge

Le firmware ESPHome du séchoir (4 cellules, écran LCD), le câblage, le montage et l'étalonnage sont décrits dans [esphome/README.md](esphome/README.md).

## Feuille de route

- Pilotage de l'hygrométrie (humidificateur, déshumidificateur) depuis les consignes.
- Traduction de l'interface en anglais.

## Contribuer

Les signalements de bugs et propositions sont bienvenus dans les [issues](https://github.com/vincentaugier-dev/ha-addons/issues). Les contributions de code passent par une pull request.

Développement local :

```bash
cd salaisons
pip install -r requirements.txt
SALAISONS_DATA=/tmp/salaisons python -m uvicorn app.main:app --port 8099
```

Dans Home Assistant, l'option **Mode développement** charge le code depuis `/share/salaisons-dev/` au lieu de l'image : un redémarrage de l'app suffit pour tester une modification.

### Publier une version (mainteneur)

1. Monter `version` dans `salaisons/config.yaml` (ou `fermentation/config.yaml`) et compléter le `CHANGELOG.md` de l'app.
2. Pousser sur `main`.
3. La GitHub Action construit `ghcr.io/vincentaugier-dev/amd64-addon-salaisons:<version>` et pose le tag `salaisons-v<version>` (même principe pour `fermentation`). À la toute première publication d'une app, son paquet ghcr.io est privé : le rendre public dans ses réglages sur GitHub, sinon Home Assistant ne peut pas l'installer.

Un push sans changement de version ne reconstruit rien. Reconstruction forcée : Actions → Build add-on → Run workflow → *force*.

## Licence

Copyright (C) 2026 Vincent Augier

Ce programme est un logiciel libre : vous pouvez le redistribuer et/ou le modifier selon les termes de la GNU Affero General Public License publiée par la Free Software Foundation, version 3 ou (à votre choix) toute version ultérieure. Il est distribué **sans aucune garantie**. Voir [LICENSE](LICENSE).
