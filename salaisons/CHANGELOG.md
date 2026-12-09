# Changelog

## 0.2.0

- Catalogue d'ingrédients (catégorie, dose max avec alerte, actif/inactif).
- Recettes : ingrédients en g/kg, objectif de perte, salage sous vide en jours/kg, consignes de sèche. Une recette déjà utilisée par un lot passe en nouvelle version quand on la modifie.
- Création de lot pièce par pièce : quantités calculées, durée de salage par pièce, date de sortie prévue.
- Migration du schéma v1 → v2.

## 0.1.0

- Squelette : FastAPI via Ingress, SQLite dans /data avec migrations versionnées, mode dev depuis /share/salaisons-dev.
