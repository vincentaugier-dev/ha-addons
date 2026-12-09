# ha-addons

Magasin d'add-ons Home Assistant.

## Installation

Paramètres → Modules complémentaires → Boutique → ⋮ → Dépôts → ajouter :

```
https://github.com/vincentaugier-dev/ha-addons
```

## Add-ons

| Add-on | Description |
|---|---|
| [Salaisons](salaisons/) | Recettes, lots, suivi de la perte de poids en sèche |

## Publier une version

1. Monter `version` dans `salaisons/config.yaml` et compléter `salaisons/CHANGELOG.md`.
2. Pousser sur `main`.
3. La GitHub Action construit `ghcr.io/vincentaugier-dev/amd64-addon-salaisons:<version>` et pose le tag git `salaisons-v<version>`.
4. HA propose la mise à jour.

Un push sans changement de version ne reconstruit rien (la version publiée est immuable). Reconstruction forcée : Actions → Build add-on → Run workflow → force.

## Licence

Copyright (C) 2026 Vincent Augier

Ce programme est un logiciel libre : vous pouvez le redistribuer et/ou le modifier selon les termes de la
GNU Affero General Public License publiée par la Free Software Foundation, version 3 ou (à votre choix)
toute version ultérieure. Il est distribué sans aucune garantie. Voir [LICENSE](LICENSE).
