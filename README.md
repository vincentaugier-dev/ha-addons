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
2. `git tag salaisons-v<version> && git push --tags`
3. La GitHub Action construit et pousse `ghcr.io/vincentaugier-dev/amd64-addon-salaisons:<version>`.
4. HA propose la mise à jour.

La CI refuse un tag qui ne correspond pas à `version` dans `config.yaml`.
