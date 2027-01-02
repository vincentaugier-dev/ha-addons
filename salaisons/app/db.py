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
    # 6 — étapes éditables, process, commentaires, salage jours/cm, épaisseur des pièces, réglages
    """
    CREATE TABLE etape_type (
        code TEXT PRIMARY KEY,
        libelle TEXT NOT NULL,
        ordre INTEGER NOT NULL,
        actif INTEGER NOT NULL DEFAULT 1,
        pesee INTEGER NOT NULL DEFAULT 0,      -- demander une pesée en entrant dans l'étape
        systeme INTEGER NOT NULL DEFAULT 0     -- étape fournie : renommable, pas supprimable
    );
    INSERT INTO etape_type (code, libelle, ordre, pesee, systeme) VALUES
        ('salage_sous_vide', 'Salage sous vide', 10, 0, 1),
        ('preparation', 'Préparation / embossage', 20, 0, 1),
        ('etuvage', 'Étuvage', 30, 0, 1),
        ('fumage', 'Fumage', 40, 0, 1),
        ('seche', 'Sèche', 50, 1, 1),
        ('homogeneisation', 'Sous vide — homogénéisation', 60, 0, 1);
    INSERT OR IGNORE INTO etape_type (code, libelle, ordre)
        SELECT DISTINCT type, type, 100 FROM phase;
    CREATE TABLE process (
        id INTEGER PRIMARY KEY,
        nom TEXT NOT NULL UNIQUE,
        produit_type_id INTEGER REFERENCES produit_type(id),
        notes TEXT,
        actif INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE process_etape (
        id INTEGER PRIMARY KEY,
        process_id INTEGER NOT NULL REFERENCES process(id) ON DELETE CASCADE,
        ordre INTEGER NOT NULL,
        etape_code TEXT NOT NULL REFERENCES etape_type(code),
        duree_mode TEXT NOT NULL DEFAULT 'libre',  -- fixe | salage | par_kg | objectif | libre
        duree_valeur REAL,                          -- jours (fixe) ou jours/kg (par_kg)
        duree_min REAL,                             -- jours minimum
        consigne TEXT,
        UNIQUE (process_id, ordre)
    );
    ALTER TABLE lot ADD COLUMN process_id INTEGER REFERENCES process(id);
    ALTER TABLE phase ADD COLUMN process_ordre INTEGER;
    ALTER TABLE piece ADD COLUMN epaisseur_cm REAL;
    ALTER TABLE recette ADD COLUMN salage_mode TEXT NOT NULL DEFAULT 'kg';   -- kg | cm
    ALTER TABLE recette ADD COLUMN jours_salage_par_cm REAL;
    ALTER TABLE recette ADD COLUMN salage_ajout_jours REAL;                   -- mode cm : + n jours
    ALTER TABLE recette ADD COLUMN process_id INTEGER REFERENCES process(id); -- process proposé par défaut
    ALTER TABLE recette ADD COLUMN modifiee_le TEXT;
    CREATE TABLE commentaire (
        id INTEGER PRIMARY KEY,
        lot_id INTEGER NOT NULL REFERENCES lot(id) ON DELETE CASCADE,
        piece_id INTEGER REFERENCES piece(id) ON DELETE SET NULL,
        date TEXT NOT NULL,                    -- date de l'observation
        etape TEXT,                            -- libellé de l'étape en cours à cette date
        categorie TEXT NOT NULL DEFAULT 'observation',   -- observation | probleme | degustation
        note INTEGER CHECK (note BETWEEN 1 AND 5),       -- dégustation : note sur 5
        texte TEXT NOT NULL,
        cree_le TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        modifie_le TEXT
    );
    CREATE INDEX commentaire_lot ON commentaire (lot_id, date);
    CREATE TABLE reglage (cle TEXT PRIMARY KEY, valeur TEXT);
    INSERT INTO process (nom, produit_type_id, notes)
        SELECT 'Coppa', id, 'Exemple à adapter : durées à régler selon tes habitudes.' FROM produit_type WHERE code='coppa';
    INSERT INTO process (nom, produit_type_id, notes)
        SELECT 'Lonzo', id, 'Exemple à adapter : durées à régler selon tes habitudes.' FROM produit_type WHERE code='lonzo';
    INSERT INTO process (nom, produit_type_id, notes)
        SELECT 'Magret séché', id, 'Exemple à adapter : durées à régler selon tes habitudes.' FROM produit_type WHERE code='magret';
    INSERT INTO process (nom, produit_type_id, notes)
        SELECT 'Saucisson', id, 'Exemple à adapter : durées à régler selon tes habitudes.' FROM produit_type WHERE code='saucisson';
    INSERT INTO process_etape (process_id, ordre, etape_code, duree_mode)
        SELECT p.id, e.ordre, e.code, e.mode FROM process p JOIN (
            SELECT 'Coppa' AS nom, 1 AS ordre, 'salage_sous_vide' AS code, 'salage' AS mode
            UNION ALL SELECT 'Coppa', 2, 'preparation', 'libre'
            UNION ALL SELECT 'Coppa', 3, 'seche', 'objectif'
            UNION ALL SELECT 'Coppa', 4, 'homogeneisation', 'libre'
            UNION ALL SELECT 'Lonzo', 1, 'salage_sous_vide', 'salage'
            UNION ALL SELECT 'Lonzo', 2, 'preparation', 'libre'
            UNION ALL SELECT 'Lonzo', 3, 'seche', 'objectif'
            UNION ALL SELECT 'Lonzo', 4, 'homogeneisation', 'libre'
            UNION ALL SELECT 'Magret séché', 1, 'salage_sous_vide', 'salage'
            UNION ALL SELECT 'Magret séché', 2, 'seche', 'objectif'
            UNION ALL SELECT 'Saucisson', 1, 'preparation', 'libre'
            UNION ALL SELECT 'Saucisson', 2, 'etuvage', 'libre'
            UNION ALL SELECT 'Saucisson', 3, 'seche', 'objectif'
        ) e ON e.nom = p.nom;
    """,
    # 7 — relevés de la cave (température, hygrométrie) et alertes
    """
    CREATE TABLE climat (
        horodatage TEXT PRIMARY KEY,       -- heure locale, arrondie à 10 min
        temperature REAL,
        humidite REAL
    );
    CREATE TABLE alerte (
        id INTEGER PRIMARY KEY,
        cle TEXT NOT NULL,                 -- identifie la condition : une seule alerte active par clé
        type TEXT NOT NULL,                -- rapide | stagnation | objectif | etape | temperature | humidite | cellule
        niveau TEXT NOT NULL DEFAULT 'attention',   -- info | attention | alerte
        lot_id INTEGER REFERENCES lot(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        debut TEXT NOT NULL,
        fin TEXT,                          -- condition disparue
        vue INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX alerte_active ON alerte (cle, fin);
    """,
    # 8 — fabrication commune : mêlée totale partagée entre plusieurs personnes, seules les pièces du lot sont suivies
    """
    ALTER TABLE lot ADD COLUMN melee_g REAL;
    ALTER TABLE lot ADD COLUMN melee_pieces INTEGER;
    ALTER TABLE lot ADD COLUMN participants TEXT;
    """,
    # 9 — composition de la viande (maigre / gras…) et temps de préparation ; poids brut sur tous les lots
    """
    ALTER TABLE recette ADD COLUMN composition TEXT;          -- JSON [{"nom": "Maigre de porc", "pct": 85}, …]
    ALTER TABLE recette ADD COLUMN temps_prep_min INTEGER;
    ALTER TABLE lot ADD COLUMN temps_prep_min INTEGER;
    ALTER TABLE lot ADD COLUMN commune INTEGER NOT NULL DEFAULT 0;
    UPDATE lot SET commune = 1 WHERE melee_g IS NOT NULL;   -- melee_g devient le poids brut de viande, pour tout lot
    """,
    # 10 — durée de sèche typique de la recette (courbe type superposée à la courbe de perte)
    """
    ALTER TABLE recette ADD COLUMN seche_type_j INTEGER;      -- NULL : durée par défaut du produit
    """,
    # 11 — sortie d'une pièce avant la fin du lot (consommée, donnée…) : elle n'est plus suivie
    """
    ALTER TABLE piece ADD COLUMN sortie_le TEXT;              -- date de sortie (NULL : encore en cave)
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
