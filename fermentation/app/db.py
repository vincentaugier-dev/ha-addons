"""SQLite dans /data, migrations versionnées via PRAGMA user_version.

Règle : ne jamais modifier une migration publiée, toujours en ajouter une nouvelle à la fin de MIGRATIONS.
"""
import logging
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

log = logging.getLogger("fermentation.db")

DATA_DIR = Path(os.environ.get("FERMENTATION_DATA", "/data"))
DB_PATH = DATA_DIR / "fermentation.db"

MIGRATIONS: list[str] = [
    # 1 — schéma initial. Durées fournies : repères de qualité (conserves maison 12 mois, NCHFP ;
    # légumes fermentés au frais 9 mois, University of Minnesota Extension), à adapter par l'utilisateur.
    """
    CREATE TABLE produit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL UNIQUE COLLATE NOCASE,
        categorie TEXT NOT NULL,
        duree_mois INTEGER NOT NULL
    );
    CREATE TABLE lot (
        id INTEGER PRIMARY KEY AUTOINCREMENT,      -- le code du lot est « B<id> » : jamais réattribué
        produit_id INTEGER NOT NULL REFERENCES produit(id),
        detail TEXT,                               -- abricot, au basilic…
        date_fab TEXT,                             -- premier jour de la période (NULL : inconnue)
        date_precision TEXT NOT NULL,              -- jour | mois | saison | annee | inconnue
        duree_mois INTEGER,                        -- NULL : durée du produit
        date_limite TEXT,                          -- fixée à la main, prioritaire sur le calcul
        notes TEXT,
        notifie INTEGER NOT NULL DEFAULT 0,        -- dernier niveau notifié : 0 aucun, 1 bientôt, 2 dépassé
        cree_le TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
    CREATE TABLE bocal (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lot_id INTEGER NOT NULL REFERENCES lot(id) ON DELETE CASCADE,
        numero INTEGER NOT NULL,
        etiquette INTEGER NOT NULL DEFAULT 0,      -- étiquette imprimée
        sortie_le TEXT,                            -- NULL : encore en cave
        sortie_saisie TEXT,                        -- horodatage de la saisie, pour trier les sorties
        UNIQUE (lot_id, numero)
    );
    CREATE TABLE reglage (cle TEXT PRIMARY KEY, valeur TEXT);
    INSERT INTO produit (nom, categorie, duree_mois) VALUES
        ('Confiture', 'sucre', 12), ('Compote', 'sucre', 12), ('Coulis de tomate', 'conserve', 12),
        ('Olives', 'saumure', 12), ('Cornichons', 'vinaigre', 12), ('Kimchi', 'fermentation', 9),
        ('Choucroute', 'fermentation', 9), ('Légumes lacto-fermentés', 'fermentation', 9);
    """,
]


@contextmanager
def connect():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    try:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")
        with conn:
            yield conn
    finally:
        conn.close()


def migrate() -> int:
    with connect() as conn:
        current = conn.execute("PRAGMA user_version").fetchone()[0]
        for i, sql in enumerate(MIGRATIONS[current:], start=current + 1):
            log.info("Migration %d", i)
            conn.executescript(f"BEGIN; {sql} PRAGMA user_version = {i}; COMMIT;")
        return conn.execute("PRAGMA user_version").fetchone()[0]
