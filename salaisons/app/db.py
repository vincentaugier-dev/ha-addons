"""SQLite dans /data, migrations versionnées via PRAGMA user_version.

Règle : ne jamais modifier une migration publiée, toujours en ajouter une nouvelle à la fin de MIGRATIONS.
"""
import logging
import os
import sqlite3
from pathlib import Path

log = logging.getLogger("salaisons.db")

DATA_DIR = Path(os.environ.get("SALAISONS_DATA", "/data"))
DB_PATH = DATA_DIR / "salaisons.db"

MIGRATIONS: list[str] = [
    # 1 — schéma initial
    """
    CREATE TABLE produit_type (
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,          -- saucisson, coppa, lonzo, magret
        libelle TEXT NOT NULL,
        photo_defaut TEXT                   -- chemin relatif dans /data/photos
    );
    CREATE TABLE recette (
        id INTEGER PRIMARY KEY,
        produit_type_id INTEGER NOT NULL REFERENCES produit_type(id),
        nom TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        objectif_perte_pct REAL NOT NULL,
        notes TEXT,
        cree_le TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (nom, version)
    );
    CREATE TABLE recette_ingredient (
        id INTEGER PRIMARY KEY,
        recette_id INTEGER NOT NULL REFERENCES recette(id) ON DELETE CASCADE,
        ingredient TEXT NOT NULL,
        g_par_kg REAL NOT NULL
    );
    CREATE TABLE lot (
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,          -- S-2026-07
        recette_id INTEGER NOT NULL REFERENCES recette(id),
        cree_le TEXT NOT NULL DEFAULT (datetime('now')),
        statut TEXT NOT NULL DEFAULT 'salage'
    );
    CREATE TABLE piece (
        id INTEGER PRIMARY KEY,
        lot_id INTEGER NOT NULL REFERENCES lot(id) ON DELETE CASCADE,
        numero INTEGER NOT NULL,
        poids_depart_g REAL NOT NULL,       -- avant salage : référence de la perte
        cellule INTEGER,                    -- 1..4 si pièce témoin en sèche
        photo TEXT,
        UNIQUE (lot_id, numero)
    );
    CREATE TABLE phase (
        id INTEGER PRIMARY KEY,
        lot_id INTEGER NOT NULL REFERENCES lot(id) ON DELETE CASCADE,
        type TEXT NOT NULL,                 -- salage_sous_vide, embossage, etuvage, seche, homogeneisation
        debut TEXT NOT NULL,
        fin_prevue TEXT,
        fin TEXT
    );
    CREATE TABLE pesee (
        piece_id INTEGER NOT NULL REFERENCES piece(id) ON DELETE CASCADE,
        horodatage TEXT NOT NULL,
        poids_g REAL NOT NULL,
        source TEXT NOT NULL DEFAULT 'cellule',   -- cellule | manuel
        PRIMARY KEY (piece_id, horodatage)
    );
    INSERT INTO produit_type (code, libelle) VALUES
        ('saucisson', 'Saucisson'), ('coppa', 'Coppa'), ('lonzo', 'Lonzo'), ('magret', 'Magret séché');
    """,
    # 2 — catalogue d'ingrédients, salage en jours/kg, consignes de sèche, versions archivées
    """
    CREATE TABLE ingredient (
        id INTEGER PRIMARY KEY,
        nom TEXT NOT NULL UNIQUE,
        categorie TEXT NOT NULL DEFAULT 'epice',    -- sel, sucre, epice, aromate, ferment, autre
        dose_max_g_par_kg REAL,                      -- alerte si dépassée dans une recette
        notes TEXT,
        actif INTEGER NOT NULL DEFAULT 1
    );
    INSERT INTO ingredient (nom, categorie) VALUES
        ('Sel fin', 'sel'), ('Sel nitrité', 'sel'), ('Dextrose', 'sucre'), ('Sucre', 'sucre'),
        ('Poivre noir', 'epice'), ('Piment d''Espelette', 'epice'), ('Ail', 'aromate'),
        ('Ferments', 'ferment');
    INSERT OR IGNORE INTO ingredient (nom, categorie)
        SELECT DISTINCT ingredient, 'autre' FROM recette_ingredient;
    CREATE TABLE recette_ingredient_v2 (
        id INTEGER PRIMARY KEY,
        recette_id INTEGER NOT NULL REFERENCES recette(id) ON DELETE CASCADE,
        ingredient_id INTEGER NOT NULL REFERENCES ingredient(id),
        g_par_kg REAL NOT NULL,
        UNIQUE (recette_id, ingredient_id)
    );
    INSERT INTO recette_ingredient_v2 (recette_id, ingredient_id, g_par_kg)
        SELECT ri.recette_id, i.id, ri.g_par_kg
        FROM recette_ingredient ri JOIN ingredient i ON i.nom = ri.ingredient;
    DROP TABLE recette_ingredient;
    ALTER TABLE recette_ingredient_v2 RENAME TO recette_ingredient;
    ALTER TABLE recette ADD COLUMN jours_salage_par_kg REAL;   -- NULL : pas de salage sous vide
    ALTER TABLE recette ADD COLUMN seche_temp_c REAL;
    ALTER TABLE recette ADD COLUMN seche_hr_pct REAL;
    ALTER TABLE recette ADD COLUMN archivee INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE lot ADD COLUMN notes TEXT;
    """,
    # 3 — détails d'étape (fumage), durée minimale de salage, date de fin de lot
    """
    ALTER TABLE phase ADD COLUMN bois TEXT;
    ALTER TABLE phase ADD COLUMN duree_h REAL;
    ALTER TABLE phase ADD COLUMN notes TEXT;
    ALTER TABLE recette ADD COLUMN salage_min_jours INTEGER;
    ALTER TABLE lot ADD COLUMN termine_le TEXT;
    CREATE INDEX IF NOT EXISTS pesee_piece_date ON pesee (piece_id, horodatage);
    """,
    # 4 — photos (type et lot), préfixe de code par type pour les types personnalisés
    """
    ALTER TABLE produit_type ADD COLUMN prefixe TEXT;
    UPDATE produit_type SET prefixe = 'S' WHERE code = 'saucisson';
    UPDATE produit_type SET prefixe = 'C' WHERE code = 'coppa';
    UPDATE produit_type SET prefixe = 'L' WHERE code = 'lonzo';
    UPDATE produit_type SET prefixe = 'M' WHERE code = 'magret';
    ALTER TABLE lot ADD COLUMN photo TEXT;
    """,
    # 5 — mesures des cellules de charge (séparées des pesées manuelles), date d'affectation
    """
    CREATE TABLE mesure (
        piece_id INTEGER NOT NULL REFERENCES piece(id) ON DELETE CASCADE,
        horodatage TEXT NOT NULL,          -- heure locale, ISO sans fuseau, comme les pesées
        poids_g REAL NOT NULL,
        cellule INTEGER NOT NULL,
        PRIMARY KEY (piece_id, horodatage)
    );
    ALTER TABLE piece ADD COLUMN cellule_depuis TEXT;
    """,
]


def connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def migrate() -> int:
    with connect() as conn:
        current = conn.execute("PRAGMA user_version").fetchone()[0]
        for i, sql in enumerate(MIGRATIONS[current:], start=current + 1):
            log.info("Migration %d", i)
            conn.executescript(f"BEGIN; {sql} PRAGMA user_version = {i}; COMMIT;")
        return conn.execute("PRAGMA user_version").fetchone()[0]
