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
