"""API REST : catalogue d'ingrédients, recettes versionnées, lots et pièces."""
import math
import sqlite3
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import db

router = APIRouter(prefix="/api")

CATEGORIES = ("sel", "sucre", "epice", "aromate", "ferment", "autre")
PREFIXES = {"saucisson": "S", "coppa": "C", "lonzo": "L", "magret": "M"}


def rows(cur) -> list[dict]:
    return [dict(r) for r in cur.fetchall()]


# ---------- types de produit ----------

@router.get("/types")
def list_types() -> list[dict]:
    with db.connect() as c:
        return rows(c.execute("SELECT * FROM produit_type ORDER BY id"))


# ---------- ingrédients ----------

class IngredientIn(BaseModel):
    nom: str = Field(min_length=1, max_length=80)
    categorie: str = "epice"
    dose_max_g_par_kg: float | None = Field(default=None, gt=0)
    notes: str | None = None
    actif: bool = True


@router.get("/ingredients")
def list_ingredients() -> list[dict]:
    with db.connect() as c:
        return rows(c.execute("""
            SELECT i.*, (SELECT COUNT(*) FROM recette_ingredient ri WHERE ri.ingredient_id = i.id) AS nb_recettes
            FROM ingredient i ORDER BY i.actif DESC, i.categorie, i.nom"""))


def _check_cat(cat: str) -> None:
    if cat not in CATEGORIES:
        raise HTTPException(422, f"Catégorie inconnue : {cat}")


@router.post("/ingredients", status_code=201)
def create_ingredient(body: IngredientIn) -> dict:
    _check_cat(body.categorie)
    with db.connect() as c:
        try:
            cur = c.execute(
                "INSERT INTO ingredient (nom, categorie, dose_max_g_par_kg, notes, actif) VALUES (?,?,?,?,?)",
                (body.nom.strip(), body.categorie, body.dose_max_g_par_kg, body.notes, int(body.actif)))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Un ingrédient porte déjà ce nom")
        return dict(c.execute("SELECT * FROM ingredient WHERE id=?", (cur.lastrowid,)).fetchone())


@router.put("/ingredients/{iid}")
def update_ingredient(iid: int, body: IngredientIn) -> dict:
    _check_cat(body.categorie)
    with db.connect() as c:
        try:
            n = c.execute(
                "UPDATE ingredient SET nom=?, categorie=?, dose_max_g_par_kg=?, notes=?, actif=? WHERE id=?",
                (body.nom.strip(), body.categorie, body.dose_max_g_par_kg, body.notes, int(body.actif), iid)).rowcount
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Un ingrédient porte déjà ce nom")
        if not n:
            raise HTTPException(404)
        return dict(c.execute("SELECT * FROM ingredient WHERE id=?", (iid,)).fetchone())


# ---------- recettes ----------

class LigneIn(BaseModel):
    ingredient_id: int
    g_par_kg: float = Field(gt=0, le=200)


class RecetteIn(BaseModel):
    produit_type_id: int
    nom: str = Field(min_length=1, max_length=80)
    objectif_perte_pct: float = Field(gt=0, lt=80)
    jours_salage_par_kg: float | None = Field(default=None, gt=0, le=60)
    seche_temp_c: float | None = Field(default=None, ge=0, le=30)
    seche_hr_pct: float | None = Field(default=None, ge=30, le=100)
    notes: str | None = None
    ingredients: list[LigneIn] = []


def _recette(c, rid: int) -> dict:
    r = c.execute("""
        SELECT r.*, t.code AS type_code, t.libelle AS type_libelle,
               (SELECT COUNT(*) FROM lot WHERE lot.recette_id = r.id) AS nb_lots
        FROM recette r JOIN produit_type t ON t.id = r.produit_type_id WHERE r.id=?""", (rid,)).fetchone()
    if not r:
        raise HTTPException(404, "Recette introuvable")
    out = dict(r)
    out["ingredients"] = rows(c.execute("""
        SELECT ri.ingredient_id, i.nom, i.categorie, ri.g_par_kg, i.dose_max_g_par_kg
        FROM recette_ingredient ri JOIN ingredient i ON i.id = ri.ingredient_id
        WHERE ri.recette_id=? ORDER BY i.categorie, i.nom""", (rid,)))
    out["alertes"] = [
        f"{l['nom']} : {l['g_par_kg']:g} g/kg dépasse la dose max de {l['dose_max_g_par_kg']:g} g/kg"
        for l in out["ingredients"] if l["dose_max_g_par_kg"] and l["g_par_kg"] > l["dose_max_g_par_kg"]]
    return out


def _write_lignes(c, rid: int, lignes: list[LigneIn]) -> None:
    ids = [l.ingredient_id for l in lignes]
    if len(ids) != len(set(ids)):
        raise HTTPException(422, "Ingrédient en double dans la recette")
    c.execute("DELETE FROM recette_ingredient WHERE recette_id=?", (rid,))
    try:
        c.executemany("INSERT INTO recette_ingredient (recette_id, ingredient_id, g_par_kg) VALUES (?,?,?)",
                      [(rid, l.ingredient_id, l.g_par_kg) for l in lignes])
    except sqlite3.IntegrityError:
        raise HTTPException(422, "Ingrédient inconnu")


@router.get("/recettes")
def list_recettes(archivees: bool = False) -> list[dict]:
    with db.connect() as c:
        ids = [r[0] for r in c.execute(
            "SELECT id FROM recette WHERE archivee <= ? ORDER BY nom, version DESC", (int(archivees),))]
        return [_recette(c, i) for i in ids]


@router.get("/recettes/{rid}")
def get_recette(rid: int) -> dict:
    with db.connect() as c:
        return _recette(c, rid)


@router.post("/recettes", status_code=201)
def create_recette(body: RecetteIn) -> dict:
    with db.connect() as c:
        if c.execute("SELECT 1 FROM recette WHERE nom=?", (body.nom.strip(),)).fetchone():
            raise HTTPException(409, "Une recette porte déjà ce nom")
        try:
            rid = c.execute("""
                INSERT INTO recette (produit_type_id, nom, version, objectif_perte_pct, jours_salage_par_kg,
                                     seche_temp_c, seche_hr_pct, notes)
                VALUES (?,?,1,?,?,?,?,?)""",
                (body.produit_type_id, body.nom.strip(), body.objectif_perte_pct, body.jours_salage_par_kg,
                 body.seche_temp_c, body.seche_hr_pct, body.notes)).lastrowid
        except sqlite3.IntegrityError:
            raise HTTPException(422, "Type de produit inconnu")
        _write_lignes(c, rid, body.ingredients)
        return _recette(c, rid)


@router.put("/recettes/{rid}")
def update_recette(rid: int, body: RecetteIn) -> dict:
    """Recette déjà utilisée par un lot : on crée une nouvelle version et on archive l'ancienne,
    pour que chaque lot garde la recette exacte avec laquelle il a été fait."""
    with db.connect() as c:
        old = _recette(c, rid)
        if old["archivee"]:
            raise HTTPException(409, "Version archivée : modifier la dernière version")
        vals = (body.produit_type_id, body.objectif_perte_pct, body.jours_salage_par_kg,
                body.seche_temp_c, body.seche_hr_pct, body.notes)
        if old["nb_lots"]:
            new_id = c.execute("""
                INSERT INTO recette (produit_type_id, nom, version, objectif_perte_pct, jours_salage_par_kg,
                                     seche_temp_c, seche_hr_pct, notes)
                VALUES (?,?,?,?,?,?,?,?)""",
                (vals[0], old["nom"], old["version"] + 1, *vals[1:])).lastrowid
            c.execute("UPDATE recette SET archivee=1 WHERE id=?", (rid,))
            rid = new_id
        else:
            c.execute("""UPDATE recette SET produit_type_id=?, objectif_perte_pct=?, jours_salage_par_kg=?,
                         seche_temp_c=?, seche_hr_pct=?, notes=? WHERE id=?""", (*vals, rid))
        _write_lignes(c, rid, body.ingredients)
        return _recette(c, rid)


@router.delete("/recettes/{rid}", status_code=204)
def delete_recette(rid: int) -> None:
    with db.connect() as c:
        if _recette(c, rid)["nb_lots"]:
            raise HTTPException(409, "Recette utilisée par des lots : elle ne peut pas être supprimée")
        c.execute("DELETE FROM recette WHERE id=?", (rid,))


# ---------- lots ----------

class LotIn(BaseModel):
    recette_id: int
    debut: date
    pieces: list[float] = Field(min_length=1, max_length=60)   # poids de départ en g, avant salage
    notes: str | None = None


def jours_salage(poids_g: float, jours_par_kg: float) -> int:
    return max(1, math.ceil(poids_g / 1000 * jours_par_kg))


def quantites(recette: dict, total_g: float) -> list[dict]:
    return [{"nom": l["nom"], "g_par_kg": l["g_par_kg"], "quantite_g": round(l["g_par_kg"] * total_g / 1000, 1)}
            for l in recette["ingredients"]]


def _lot(c, lid: int) -> dict:
    r = c.execute("""
        SELECT l.*, r.nom AS recette_nom, r.version AS recette_version, r.objectif_perte_pct,
               r.jours_salage_par_kg, t.code AS type_code, t.libelle AS type_libelle
        FROM lot l JOIN recette r ON r.id = l.recette_id JOIN produit_type t ON t.id = r.produit_type_id
        WHERE l.id=?""", (lid,)).fetchone()
    if not r:
        raise HTTPException(404, "Lot introuvable")
    out = dict(r)
    out["pieces"] = rows(c.execute("SELECT * FROM piece WHERE lot_id=? ORDER BY numero", (lid,)))
    out["phases"] = rows(c.execute("SELECT * FROM phase WHERE lot_id=? ORDER BY debut, id", (lid,)))
    total = sum(p["poids_depart_g"] for p in out["pieces"])
    out["poids_total_g"] = total
    out["quantites"] = quantites(_recette(c, out["recette_id"]), total)
    if out["jours_salage_par_kg"]:
        for p in out["pieces"]:
            p["jours_salage"] = jours_salage(p["poids_depart_g"], out["jours_salage_par_kg"])
    out["phase_courante"] = next((p for p in reversed(out["phases"]) if not p["fin"]), None)
    return out


@router.get("/lots")
def list_lots() -> list[dict]:
    with db.connect() as c:
        return [_lot(c, r[0]) for r in c.execute("SELECT id FROM lot ORDER BY cree_le DESC, id DESC")]


@router.get("/lots/{lid}")
def get_lot(lid: int) -> dict:
    with db.connect() as c:
        return _lot(c, lid)


@router.post("/lots", status_code=201)
def create_lot(body: LotIn) -> dict:
    if any(p <= 0 or p > 20000 for p in body.pieces):
        raise HTTPException(422, "Poids de pièce hors plage (0–20 kg)")
    with db.connect() as c:
        rec = _recette(c, body.recette_id)
        if rec["archivee"]:
            raise HTTPException(409, "Version archivée : utiliser la dernière version de la recette")
        prefix = f"{PREFIXES.get(rec['type_code'], 'X')}-{body.debut.year}-"
        n = c.execute("SELECT COUNT(*) FROM lot WHERE code LIKE ?", (prefix + "%",)).fetchone()[0]
        code = f"{prefix}{n + 1:02d}"
        lid = c.execute("INSERT INTO lot (code, recette_id, cree_le, statut, notes) VALUES (?,?,?,?,?)",
                        (code, rec["id"], body.debut.isoformat(), "en_cours", body.notes)).lastrowid
        c.executemany("INSERT INTO piece (lot_id, numero, poids_depart_g) VALUES (?,?,?)",
                      [(lid, i + 1, p) for i, p in enumerate(body.pieces)])
        if rec["jours_salage_par_kg"]:
            j = max(jours_salage(p, rec["jours_salage_par_kg"]) for p in body.pieces)
            c.execute("INSERT INTO phase (lot_id, type, debut, fin_prevue) VALUES (?,?,?,?)",
                      (lid, "salage_sous_vide", body.debut.isoformat(), (body.debut + timedelta(days=j)).isoformat()))
        else:
            c.execute("INSERT INTO phase (lot_id, type, debut) VALUES (?,?,?)",
                      (lid, "preparation", body.debut.isoformat()))
        return _lot(c, lid)
