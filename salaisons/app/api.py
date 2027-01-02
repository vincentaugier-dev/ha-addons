"""API REST : catalogue d'ingrédients, recettes versionnées, lots et pièces."""
import json
import math
import sqlite3
from datetime import date, datetime, timedelta
from datetime import date as Date

import re
import unicodedata

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

import asyncio

from . import collecte, config, db, etapes, ha, pdf, photos

router = APIRouter(prefix="/api")

CATEGORIES = ("sel", "sucre", "epice", "aromate", "ferment", "autre")
ILLUSTRATIONS = {"saucisson", "coppa", "lonzo", "magret"}


def rows(cur) -> list[dict]:
    return [dict(r) for r in cur.fetchall()]


# ---------- types de produit et photos ----------

def illustration(code: str) -> str:
    return f"static/img/types/{code if code in ILLUSTRATIONS else 'generique'}.svg"


def image(type_code: str, photo_type: str | None, photo_lot: str | None = None) -> dict:
    """Image à afficher : photo du lot, sinon photo par défaut du type, sinon illustration."""
    pid = photo_lot or photo_type
    if pid:
        return {**photos.urls(pid), "source": "lot" if photo_lot else "type"}
    ill = illustration(type_code)
    return {"full": ill, "thumb": ill, "source": "illustration"}


def _type(c, tid: int) -> dict:
    r = c.execute("""SELECT t.*, (SELECT COUNT(*) FROM recette r WHERE r.produit_type_id = t.id) AS nb_recettes
                     FROM produit_type t WHERE t.id=?""", (tid,)).fetchone()
    if not r:
        raise HTTPException(404, "Type inconnu")
    out = dict(r)
    out["image"] = image(out["code"], out["photo_defaut"])
    out["illustration"] = illustration(out["code"])
    return out


@router.get("/types")
def list_types() -> list[dict]:
    with db.connect() as c:
        return [_type(c, r[0]) for r in c.execute("SELECT id FROM produit_type ORDER BY id")]


class TypeIn(BaseModel):
    libelle: str = Field(min_length=1, max_length=40)
    prefixe: str = Field(pattern=r"^[A-Za-z]{1,3}$")


def _slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_") or "produit"


def _check_prefixe(c, prefixe: str, tid: int | None) -> str:
    p = prefixe.upper()
    if c.execute("SELECT 1 FROM produit_type WHERE prefixe=? AND id IS NOT ?", (p, tid)).fetchone():
        raise HTTPException(409, f"Le préfixe {p} est déjà utilisé")
    return p


@router.post("/types", status_code=201)
def create_type(body: TypeIn) -> dict:
    with db.connect() as c:
        p = _check_prefixe(c, body.prefixe, None)
        code, base, n = _slug(body.libelle), _slug(body.libelle), 1
        while c.execute("SELECT 1 FROM produit_type WHERE code=?", (code,)).fetchone():
            n += 1
            code = f"{base}_{n}"
        tid = c.execute("INSERT INTO produit_type (code, libelle, prefixe) VALUES (?,?,?)",
                        (code, body.libelle.strip(), p)).lastrowid
        return _type(c, tid)


@router.put("/types/{tid}")
def update_type(tid: int, body: TypeIn) -> dict:
    with db.connect() as c:
        _type(c, tid)
        p = _check_prefixe(c, body.prefixe, tid)
        c.execute("UPDATE produit_type SET libelle=?, prefixe=? WHERE id=?", (body.libelle.strip(), p, tid))
        return _type(c, tid)


async def _recevoir_photo(request: Request) -> str:
    try:
        return photos.save(await request.body())
    except photos.PhotoError as e:
        raise HTTPException(422, str(e))


@router.put("/types/{tid}/photo")
async def set_type_photo(tid: int, request: Request) -> dict:
    with db.connect() as c:
        old = _type(c, tid)["photo_defaut"]
    pid = await _recevoir_photo(request)
    with db.connect() as c:
        c.execute("UPDATE produit_type SET photo_defaut=? WHERE id=?", (pid, tid))
        out = _type(c, tid)
    photos.delete(old)
    return out


@router.delete("/types/{tid}/photo")
def delete_type_photo(tid: int) -> dict:
    with db.connect() as c:
        old = _type(c, tid)["photo_defaut"]
        c.execute("UPDATE produit_type SET photo_defaut=NULL WHERE id=?", (tid,))
        out = _type(c, tid)
    photos.delete(old)
    return out


@router.get("/photos/{name}")
def get_photo(name: str) -> FileResponse:
    f = photos.file(name)
    if not f:
        raise HTTPException(404)
    return FileResponse(f, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=31536000, immutable"})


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


class CompoIn(BaseModel):
    nom: str = Field(min_length=1, max_length=60)
    pct: float = Field(gt=0, le=100)


class RecetteIn(BaseModel):
    produit_type_id: int
    nom: str = Field(min_length=1, max_length=80)
    objectif_perte_pct: float = Field(gt=0, lt=80)
    salage_mode: str = Field(default="kg", pattern="^(kg|cm)$")
    jours_salage_par_kg: float | None = Field(default=None, gt=0, le=60)
    jours_salage_par_cm: float | None = Field(default=None, gt=0, le=30)
    salage_ajout_jours: float | None = Field(default=None, ge=0, le=30)
    process_id: int | None = None
    seche_temp_c: float | None = Field(default=None, ge=0, le=30)
    seche_hr_pct: float | None = Field(default=None, ge=30, le=100)
    salage_min_jours: int | None = Field(default=None, ge=1, le=90)
    notes: str | None = None
    ingredients: list[LigneIn] = []
    composition: list[CompoIn] = Field(default=[], max_length=10)   # viandes et gras, en % de la viande
    temps_prep_min: int | None = Field(default=None, ge=1, le=6000)
    seche_type_j: int | None = Field(default=None, ge=5, le=400)     # durée de sèche typique (courbe type)
    nouvelle_version: bool = False     # recette déjà utilisée : True crée la version suivante, False corrige celle-ci


# Durée de sèche habituelle pour atteindre l'objectif, par produit (jours) : base de la courbe type
SECHE_TYPE_J = {"saucisson": 35, "magret": 21, "lonzo": 70, "coppa": 100}


def courbe_type(debut: datetime, l0: float, objectif: float, duree_j: float) -> list[list]:
    """Courbe type d'une sèche : perte rapide au début puis ralentissement (forme exponentielle),
    de la perte au début de la sèche (l0) jusqu'à l'objectif atteint au bout de duree_j jours.
    Vers la fin, la pente tombe à environ un septième de celle du début."""
    k = 2.0
    pts = []
    for j in range(0, int(duree_j) + 1):
        f = (1 - math.exp(-k * j / duree_j)) / (1 - math.exp(-k))
        pts.append([(debut + timedelta(days=j)).date().isoformat(), round(l0 + (objectif - l0) * f, 2)])
    return pts


def _recette(c, rid: int) -> dict:
    r = c.execute("""
        SELECT r.*, t.code AS type_code, t.libelle AS type_libelle,
               (SELECT COUNT(*) FROM lot WHERE lot.recette_id = r.id) AS nb_lots
        FROM recette r JOIN produit_type t ON t.id = r.produit_type_id WHERE r.id=?""", (rid,)).fetchone()
    if not r:
        raise HTTPException(404, "Recette introuvable")
    out = dict(r)
    out["composition"] = json.loads(out["composition"]) if out.get("composition") else []
    out["seche_type_defaut_j"] = SECHE_TYPE_J.get(out["type_code"], 42)
    out["ingredients"] = rows(c.execute("""
        SELECT ri.ingredient_id, i.nom, i.categorie, ri.g_par_kg, i.dose_max_g_par_kg
        FROM recette_ingredient ri JOIN ingredient i ON i.id = ri.ingredient_id
        WHERE ri.recette_id=? ORDER BY i.categorie, i.nom""", (rid,)))
    out["alertes"] = [
        f"{l['nom']} : {l['g_par_kg']:g} g/kg dépasse la dose max de {l['dose_max_g_par_kg']:g} g/kg"
        for l in out["ingredients"] if l["dose_max_g_par_kg"] and l["g_par_kg"] > l["dose_max_g_par_kg"]]
    tot = sum(x["pct"] for x in out["composition"])
    if out["composition"] and abs(tot - 100) > 0.5:
        out["alertes"].append(f"Composition de la viande : {tot:g} % au total au lieu de 100 %".replace(".", ","))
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
            rid = c.execute(f"INSERT INTO recette (nom, version, {', '.join(CHAMPS_RECETTE)}) "
                            f"VALUES (?, 1, {', '.join('?' * len(CHAMPS_RECETTE))})",
                            (body.nom.strip(), *_valeurs(body))).lastrowid
        except sqlite3.IntegrityError:
            raise HTTPException(422, "Type de produit ou process inconnu")
        _write_lignes(c, rid, body.ingredients)
        return _recette(c, rid)


CHAMPS_RECETTE = ("produit_type_id", "objectif_perte_pct", "salage_mode", "jours_salage_par_kg", "jours_salage_par_cm",
                  "salage_ajout_jours", "salage_min_jours", "process_id", "seche_temp_c", "seche_hr_pct", "notes",
                  "composition", "temps_prep_min", "seche_type_j")


def _valeurs(body: RecetteIn) -> tuple:
    def v(k):
        if k == "composition":
            return json.dumps([{"nom": x.nom.strip(), "pct": x.pct} for x in body.composition], ensure_ascii=False) if body.composition else None
        return getattr(body, k)
    return tuple(v(k) for k in CHAMPS_RECETTE)


@router.put("/recettes/{rid}")
def update_recette(rid: int, body: RecetteIn) -> dict:
    """Par défaut la recette est corrigée sur place (les lots qui l'utilisent voient la correction).
    Avec nouvelle_version, on crée la version suivante et on archive celle-ci : les lots déjà faits
    gardent la recette exacte avec laquelle ils ont été faits."""
    with db.connect() as c:
        old = _recette(c, rid)
        if old["archivee"]:
            raise HTTPException(409, "Version archivée : modifier la dernière version")
        try:
            if old["nb_lots"] and body.nouvelle_version:
                new_id = c.execute(f"INSERT INTO recette (nom, version, {', '.join(CHAMPS_RECETTE)}) "
                                   f"VALUES (?, ?, {', '.join('?' * len(CHAMPS_RECETTE))})",
                                   (old["nom"], old["version"] + 1, *_valeurs(body))).lastrowid
                c.execute("UPDATE recette SET archivee=1 WHERE id=?", (rid,))
                rid = new_id
            else:
                c.execute(f"UPDATE recette SET {', '.join(k + '=?' for k in CHAMPS_RECETTE)}, modifiee_le=datetime('now', 'localtime') WHERE id=?",
                          (*_valeurs(body), rid))
        except sqlite3.IntegrityError:
            raise HTTPException(422, "Type de produit ou process inconnu")
        _write_lignes(c, rid, body.ingredients)
        return _recette(c, rid)


@router.delete("/recettes/{rid}", status_code=204)
def delete_recette(rid: int) -> None:
    with db.connect() as c:
        if _recette(c, rid)["nb_lots"]:
            raise HTTPException(409, "Recette utilisée par des lots : elle ne peut pas être supprimée")
        c.execute("DELETE FROM recette WHERE id=?", (rid,))


# ---------- lots ----------

class PieceIn(BaseModel):
    poids_g: float                                   # poids de départ, avant salage
    epaisseur_cm: float | None = Field(default=None, gt=0, le=40)


class LotIn(BaseModel):
    recette_id: int
    debut: date
    pieces: list[PieceIn | float] = Field(min_length=1, max_length=60)   # float : poids seul (ancien format)
    process_id: int | None = None                    # None : étapes au choix (mode libre)
    notes: str | None = None
    melee_g: float | None = Field(default=None, gt=0, le=200000)   # poids brut de viande (toute la mêlée si fabrication commune)
    commune: bool | None = None                                     # None : commune si melee_g (ancien format)
    melee_pieces: int | None = Field(default=None, ge=1, le=1000)
    participants: str | None = Field(default=None, max_length=300)
    temps_prep_min: int | None = Field(default=None, ge=1, le=6000)


def quantites(recette: dict, total_g: float) -> list[dict]:
    return [{"nom": l["nom"], "g_par_kg": l["g_par_kg"], "quantite_g": round(l["g_par_kg"] * total_g / 1000, 1)}
            for l in recette["ingredients"]]


def _lot(c, lid: int) -> dict:
    r = c.execute("""
        SELECT l.*, r.nom AS recette_nom, r.version AS recette_version, r.objectif_perte_pct,
               r.salage_mode, r.jours_salage_par_kg, r.jours_salage_par_cm, r.salage_ajout_jours, r.salage_min_jours,
               t.code AS type_code, t.libelle AS type_libelle, t.photo_defaut AS photo_type, pr.nom AS process_nom
        FROM lot l JOIN recette r ON r.id = l.recette_id JOIN produit_type t ON t.id = r.produit_type_id
        LEFT JOIN process pr ON pr.id = l.process_id
        WHERE l.id=?""", (lid,)).fetchone()
    if not r:
        raise HTTPException(404, "Lot introuvable")
    out = dict(r)
    out["pieces"] = rows(c.execute("SELECT * FROM piece WHERE lot_id=? ORDER BY numero", (lid,)))
    out["phases"] = rows(c.execute("SELECT * FROM phase WHERE lot_id=? ORDER BY debut, id", (lid,)))
    lib = etapes.libelles(c)
    for ph in out["phases"]:
        ph["libelle"] = lib.get(ph["type"], ph["type"])
    total = sum(p["poids_depart_g"] for p in out["pieces"])
    out["poids_total_g"] = total
    out["commune"] = bool(out["commune"])
    rec = _recette(c, out["recette_id"])
    base = out["melee_g"] or total
    out["quantites"] = quantites(rec, base)
    out["quantites_pour_g"] = base
    out["composition"] = [{**x, "poids_g": round(base * x["pct"] / 100)} for x in rec["composition"]]
    out["recette_temps_prep_min"] = rec["temps_prep_min"]
    out["rendement_pct"] = round(total / out["melee_g"] * 100, 1) if out["melee_g"] and not out["commune"] else None
    out["salage"] = etapes.a_salage(out)
    for p in out["pieces"]:
        p["jours_salage"] = etapes.jours_salage(out, p["poids_depart_g"], p["epaisseur_cm"]) if out["salage"] else None
    for p in out["pieces"]:
        _piece_stats(c, p, out["objectif_perte_pct"])
    _estimations(c, out)
    out["image"] = image(out["type_code"], out["photo_type"], out["photo"])
    out["phase_courante"] = next((p for p in reversed(out["phases"]) if not p["fin"]), None)
    process = etapes.get_process(c, out["process_id"]) if out["process_id"] else None
    out["process"] = process
    out["etapes_suivantes"] = _suivantes(c, out, process) if out["statut"] != "termine" else []
    out["plan"] = etapes.plan(c, out, process)
    out["commentaires"] = rows(c.execute("""SELECT co.*, pi.numero AS piece_numero FROM commentaire co
                                            LEFT JOIN piece pi ON pi.id = co.piece_id
                                            WHERE co.lot_id=? ORDER BY co.date, co.id""", (lid,)))
    return out


def _etape_process(lot: dict, process: dict | None) -> dict | None:
    """Prochaine étape imposée par le process du lot (None : process terminé ou pas de process)."""
    if not process:
        return None
    cur = lot["phase_courante"]
    ordre = cur.get("process_ordre") if cur else None
    if ordre is None:
        return None
    return next((e for e in process["etapes"] if e["ordre"] > ordre), None)


def _suivantes(c, lot: dict, process: dict | None) -> list[str]:
    cur = lot["phase_courante"]
    if not cur:
        return []
    if process and cur.get("process_ordre") is not None:
        # la suivante d'abord ; les autres restent possibles pour sauter une étape (ex. pas d'étuvage)
        reste = [e["etape_code"] for e in process["etapes"] if e["ordre"] > cur["process_ordre"]]
        return list(dict.fromkeys(reste)) + ["termine"]
    return [e for e in etapes.suivantes_libres(c, cur["type"]) if e != cur["type"]]


FENETRE_J = 7   # jours de mesures pris pour la vitesse de perte


def _points_jour(c, p: dict, depuis: str) -> list[tuple[datetime, float]]:
    """Une valeur de perte (%) par jour depuis le début de la sèche : la dernière mesure du jour,
    cellule ou pesée manuelle (tour de cave, pré-sèche, étape). Un point par jour évite que les
    mesures horaires de la cellule écrasent les pesées manuelles dans le calcul de la vitesse."""
    jour: dict[str, tuple[str, float]] = {}
    ms = c.execute("""SELECT horodatage, poids_g FROM mesure WHERE piece_id=? AND horodatage >= ? ORDER BY horodatage""",
                   (p["id"], depuis)).fetchall()
    pts = [(m["horodatage"], m["poids_g"]) for m in ms] + [(x["horodatage"], x["poids_g"]) for x in p["pesees"] if x["horodatage"] >= depuis]
    for ts, g in sorted(pts):
        jour[ts[:10]] = (ts, g)
    return [(datetime.fromisoformat(ts), (1 - g / p["poids_depart_g"]) * 100) for ts, g in jour.values()]


def _pente(pts: list[tuple[datetime, float]]) -> float | None:
    """Vitesse de perte (points de % par jour) : droite des moindres carrés sur les derniers jours."""
    if len(pts) < 2:
        return None
    fin = pts[-1][0]
    fen = [x for x in pts if (fin - x[0]).total_seconds() <= FENETRE_J * 86400]
    if len(fen) < 2 or (fen[-1][0] - fen[0][0]).total_seconds() < 1.5 * 86400:
        fen = pts[-3:] if len(pts) >= 3 else pts
    if (fen[-1][0] - fen[0][0]).total_seconds() < 1.5 * 86400:
        return None
    xs = [(t - fen[0][0]).total_seconds() / 86400 for t, _ in fen]
    ys = [v for _, v in fen]
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    den = sum((x - mx) ** 2 for x in xs)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den if den else None


def _estimations(c, lot: dict) -> None:
    """1. Pièces sans cellule ni pesée récente : même perte que la moyenne des pièces témoins (sur cellule).
    2. Projection par pièce : vitesse sur les 7 derniers jours de sèche (un point par jour, cellule ou pesée),
       prolongée en ligne droite depuis la dernière mesure jusqu'à l'objectif. L'objectif du lot est atteint
       quand la pièce la plus lente l'atteint."""
    tem = [p for p in lot["pieces"] if p["nb_mesures"] and p["perte_pct"] is not None]
    lot["temoins"] = len(tem)
    lot["vitesse_pct_j"] = lot["fin_estimee"] = None
    if tem:
        perte = sum(p["perte_pct"] for p in tem) / len(tem)
        ref = max(p["derniere_pesee"] for p in tem)
        for p in lot["pieces"]:
            if p["nb_mesures"] or p["sortie_le"] or (p["derniere_pesee"] and p["derniere_pesee"] >= ref):
                continue
            p["estime"] = True
            p["dernier_poids_g"] = round(p["poids_depart_g"] * (1 - perte / 100), 1)
            p["derniere_pesee"] = ref
            p["source_dernier"] = "estimation"
            p["perte_pct"] = round(perte, 1)
            pre = p["poids_pre_seche_g"]
            p["perte_seche_pct"] = round((1 - p["dernier_poids_g"] / pre) * 100, 1) if pre else None
    seche = [ph for ph in lot["phases"] if ph["type"] == "seche"]
    obj = lot["objectif_perte_pct"]
    vits, fins, tous_atteints = [], [], True
    for p in lot["pieces"]:
        p["projection"] = None
        if not seche or p["estime"] or p["sortie_le"] or lot["statut"] == "termine":
            continue
        pts = _points_jour(c, p, seche[0]["debut"][:10])
        v = _pente(pts)
        p["vitesse_pct_j"] = round(v, 2) if v is not None else None
        if not pts:
            continue
        t, perte = pts[-1]
        if perte >= obj:
            p["fin_estimee"] = None
            continue
        tous_atteints = False
        if v is None:
            continue
        vits.append(v)
        if v > 0:
            fin = t + timedelta(days=(obj - perte) / v)
            p["fin_estimee"] = fin.date().isoformat()
            p["projection"] = {"depuis": [t.isoformat(timespec="seconds"), round(perte, 2)], "fin": fin.isoformat(timespec="seconds")}
            fins.append(p["fin_estimee"])
    if vits:
        lot["vitesse_pct_j"] = round(sum(vits) / len(vits), 2)
    if fins and not tous_atteints:
        lot["fin_estimee"] = max(fins)


def _piece_stats(c, p: dict, objectif: float) -> None:
    p["pesees"] = rows(c.execute(
        "SELECT horodatage, poids_g, source FROM pesee WHERE piece_id=? ORDER BY horodatage", (p["id"],)))
    last = p["pesees"][-1] if p["pesees"] else None
    pre = next((x["poids_g"] for x in reversed(p["pesees"]) if x["source"] == "pre_seche"), None)
    m = c.execute("SELECT horodatage, poids_g, cellule FROM mesure WHERE piece_id=? ORDER BY horodatage DESC LIMIT 1",
                  (p["id"],)).fetchone()
    p["nb_mesures"] = c.execute("SELECT COUNT(*) FROM mesure WHERE piece_id=?", (p["id"],)).fetchone()[0]
    p["source_dernier"] = last["source"] if last else None
    if m and (not last or m["horodatage"] > last["horodatage"]):
        last = {"horodatage": m["horodatage"], "poids_g": m["poids_g"]}
        p["source_dernier"] = "cellule"
    p["dernier_poids_g"] = last["poids_g"] if last else None
    p["derniere_pesee"] = last["horodatage"] if last else None
    p["estime"] = False
    p["vitesse_pct_j"] = p["fin_estimee"] = None
    p["poids_pre_seche_g"] = pre
    p["cible_g"] = round(p["poids_depart_g"] * (1 - objectif / 100), 1)
    p["perte_pct"] = round((1 - last["poids_g"] / p["poids_depart_g"]) * 100, 1) if last else None
    p["perte_seche_pct"] = round((1 - last["poids_g"] / pre) * 100, 1) if last and pre else None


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
    pieces = [p if isinstance(p, PieceIn) else PieceIn(poids_g=p) for p in body.pieces]
    if any(p.poids_g <= 0 or p.poids_g > 20000 for p in pieces):
        raise HTTPException(422, "Poids de pièce hors plage (0–20 kg)")
    with db.connect() as c:
        rec = _recette(c, body.recette_id)
        if rec["archivee"]:
            raise HTTPException(409, "Version archivée : utiliser la dernière version de la recette")
        pre = c.execute("SELECT prefixe FROM produit_type WHERE id=?", (rec["produit_type_id"],)).fetchone()[0]
        prefix = f"{pre or 'X'}-{body.debut.year}-"
        n = c.execute("SELECT COUNT(*) FROM lot WHERE code LIKE ?", (prefix + "%",)).fetchone()[0]
        code = f"{prefix}{n + 1:02d}"
        process = etapes.get_process(c, body.process_id) if body.process_id else None
        commune = bool(body.melee_g) if body.commune is None else body.commune and bool(body.melee_g)
        lid = c.execute("""INSERT INTO lot (code, recette_id, cree_le, statut, notes, process_id, melee_g, commune, melee_pieces,
                                            participants, temps_prep_min) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                        (code, rec["id"], body.debut.isoformat(), "en_cours", body.notes, body.process_id,
                         body.melee_g, int(commune), body.melee_pieces if commune else None,
                         (body.participants or "").strip() or None if commune else None, body.temps_prep_min)).lastrowid
        c.executemany("INSERT INTO piece (lot_id, numero, poids_depart_g, epaisseur_cm) VALUES (?,?,?,?)",
                      [(lid, i + 1, p.poids_g, p.epaisseur_cm) for i, p in enumerate(pieces)])
        pdicts = [{"poids_depart_g": p.poids_g, "epaisseur_cm": p.epaisseur_cm} for p in pieces]
        if process:
            st = process["etapes"][0]
            j = etapes.duree_etape(st, rec, pdicts)
            c.execute("INSERT INTO phase (lot_id, type, debut, fin_prevue, process_ordre) VALUES (?,?,?,?,?)",
                      (lid, st["etape_code"], body.debut.isoformat(),
                       (body.debut + timedelta(days=j)).isoformat() if j is not None else None, st["ordre"]))
        elif etapes.a_salage(rec):
            js = [x for x in (etapes.jours_salage(rec, p["poids_depart_g"], p["epaisseur_cm"]) for p in pdicts) if x is not None]
            c.execute("INSERT INTO phase (lot_id, type, debut, fin_prevue) VALUES (?,?,?,?)",
                      (lid, "salage_sous_vide", body.debut.isoformat(),
                       (body.debut + timedelta(days=max(js))).isoformat() if js else None))
        else:
            c.execute("INSERT INTO phase (lot_id, type, debut) VALUES (?,?,?)",
                      (lid, "preparation", body.debut.isoformat()))
        return _lot(c, lid)


# ---------- étapes ----------

SOURCE_ETAPE = {"seche": "pre_seche", "termine": "final"}


def _ts(d: date) -> str:
    now = datetime.now()
    return (now if d == now.date() else datetime.combine(d, datetime.min.time()).replace(hour=12)).isoformat(timespec="seconds")


def _hausses(c, pesees: list[tuple[int, float, str]]) -> list[dict]:
    """Pesées plus lourdes que la précédente de la même pièce : saisie erronée ou capteur qui dérive."""
    out = []
    for pid, g, ts in pesees:
        prev = c.execute("""SELECT p.poids_g, pi.numero, l.code FROM pesee p JOIN piece pi ON pi.id = p.piece_id
                            JOIN lot l ON l.id = pi.lot_id WHERE p.piece_id=? AND p.horodatage < ?
                            ORDER BY p.horodatage DESC LIMIT 1""", (pid, ts)).fetchone()
        if prev and g > prev["poids_g"]:
            out.append({"piece_id": pid, "lot": prev["code"], "numero": prev["numero"],
                        "precedent_g": prev["poids_g"], "nouveau_g": g})
        elif not prev:
            # pas encore de pesée : comparaison au poids de départ, 5 % de tolérance (enrobage d'épices)
            dep = c.execute("""SELECT pi.poids_depart_g, pi.numero, l.code FROM piece pi JOIN lot l ON l.id = pi.lot_id
                               WHERE pi.id=?""", (pid,)).fetchone()
            if dep and g > dep["poids_depart_g"] * 1.05:
                out.append({"piece_id": pid, "lot": dep["code"], "numero": dep["numero"],
                            "precedent_g": dep["poids_depart_g"], "nouveau_g": g})
    return out


def _enregistrer(c, pesees: list[tuple[int, float, str]], source: str, force: bool) -> None:
    for pid, g, _ in pesees:
        if not (0 < g <= 20000):
            raise HTTPException(422, "Poids hors plage (0–20 kg)")
        if not c.execute("SELECT 1 FROM piece WHERE id=?", (pid,)).fetchone():
            raise HTTPException(422, f"Pièce {pid} inconnue")
    if not force:
        h = _hausses(c, pesees)
        if h:
            raise HTTPException(409, {"code": "hausse", "message": "Poids en hausse par rapport à la pesée précédente", "pieces": h})
    c.executemany("INSERT OR REPLACE INTO pesee (piece_id, horodatage, poids_g, source) VALUES (?,?,?,?)",
                  [(pid, ts, g, source) for pid, g, ts in pesees])


class EtapeIn(BaseModel):
    type: str
    date: Date
    bois: str | None = None
    duree_h: float | None = Field(default=None, gt=0, le=500)
    notes: str | None = None
    pesees: dict[int, float] = {}        # piece_id -> g
    force: bool = False


@router.post("/lots/{lid}/etapes")
def passer_etape(lid: int, body: EtapeIn) -> dict:
    with db.connect() as c:
        lot = _lot(c, lid)
        if body.type not in lot["etapes_suivantes"]:
            raise HTTPException(422, f"Étape « {body.type} » impossible depuis l'étape en cours")
        cur = lot["phase_courante"]
        if body.date.isoformat() < cur["debut"][:10]:
            raise HTTPException(422, "Date antérieure au début de l'étape en cours")
        ids = {p["id"] for p in lot["pieces"]}
        if set(body.pesees) - ids:
            raise HTTPException(422, "Pièce hors du lot")
        ts = _ts(body.date)
        _enregistrer(c, [(pid, g, ts) for pid, g in body.pesees.items()], SOURCE_ETAPE.get(body.type, "manuel"), body.force)
        c.execute("UPDATE phase SET fin=? WHERE id=?", (body.date.isoformat(), cur["id"]))
        if body.type == "termine":
            c.execute("UPDATE lot SET statut='termine', termine_le=? WHERE id=?", (body.date.isoformat(), lid))
            c.execute("UPDATE piece SET cellule=NULL WHERE lot_id=?", (lid,))
        else:
            st = next((e for e in lot["process"]["etapes"] if e["ordre"] > cur["process_ordre"] and e["etape_code"] == body.type), None) \
                if lot["process"] and cur.get("process_ordre") is not None else None
            if st:
                j = etapes.duree_etape(st, lot, lot["pieces"])
            elif body.type == "salage_sous_vide" and lot["salage"]:
                js = [p["jours_salage"] for p in lot["pieces"] if p["jours_salage"]]
                j = max(js) if js else None
            else:
                j = None
            c.execute("""INSERT INTO phase (lot_id, type, debut, fin_prevue, bois, duree_h, notes, process_ordre)
                         VALUES (?,?,?,?,?,?,?,?)""",
                      (lid, body.type, body.date.isoformat(), (body.date + timedelta(days=j)).isoformat() if j is not None else None,
                       body.bois if body.type == "fumage" else None, body.duree_h if body.type == "fumage" else None,
                       body.notes, st["ordre"] if st else None))
        return _lot(c, lid)


class LotProcessIn(BaseModel):
    process_id: int | None = None


@router.put("/lots/{lid}/process")
def changer_process(lid: int, body: LotProcessIn) -> dict:
    """process_id None : le lot quitte son process, les étapes suivantes se choisissent librement."""
    with db.connect() as c:
        lot = _lot(c, lid)
        if body.process_id is not None:
            raise HTTPException(422, "Seule la sortie du process est possible sur un lot commencé")
        c.execute("UPDATE lot SET process_id=NULL WHERE id=?", (lid,))
        if lot["phase_courante"]:
            c.execute("UPDATE phase SET process_ordre=NULL WHERE lot_id=?", (lid,))
        return _lot(c, lid)


class PhaseIn(BaseModel):
    debut: Date
    fin: Date | None = None
    fin_prevue: Date | None = None
    notes: str | None = None


@router.put("/phases/{phid}")
def corriger_phase(phid: int, body: PhaseIn) -> dict:
    """Corriger les dates ou les notes d'une étape déjà saisie."""
    with db.connect() as c:
        ph = c.execute("SELECT * FROM phase WHERE id=?", (phid,)).fetchone()
        if not ph:
            raise HTTPException(404, "Étape introuvable")
        if body.fin and body.fin < body.debut:
            raise HTTPException(422, "Fin avant le début")
        c.execute("UPDATE phase SET debut=?, fin=?, fin_prevue=?, notes=? WHERE id=?",
                  (body.debut.isoformat(), body.fin.isoformat() if ph["fin"] and body.fin else ph["fin"],
                   body.fin_prevue.isoformat() if body.fin_prevue else None, body.notes, phid))
        return _lot(c, ph["lot_id"])


class PieceEditIn(BaseModel):
    id: int | None = None                            # None : nouvelle pièce
    poids_g: float = Field(gt=0, le=20000)
    epaisseur_cm: float | None = Field(default=None, gt=0, le=40)


class LotEditIn(BaseModel):
    debut: Date
    notes: str | None = None
    recette_id: int | None = None                    # autre recette (ou version) du même type de produit
    pieces: list[PieceEditIn] = Field(min_length=1, max_length=60)
    melee_g: float | None = Field(default=None, gt=0, le=200000)
    commune: bool | None = None
    melee_pieces: int | None = Field(default=None, ge=1, le=1000)
    participants: str | None = Field(default=None, max_length=300)
    temps_prep_min: int | None = Field(default=None, ge=1, le=6000)


@router.put("/lots/{lid}")
def modifier_lot(lid: int, body: LotEditIn) -> dict:
    """Corriger un lot : date de début, notes, recette, poids et épaisseurs des pièces.
    Les pièces absentes de la liste sont supprimées avec leurs pesées ; le code du lot ne change pas."""
    with db.connect() as c:
        lot = _lot(c, lid)
        ancien_debut = lot["cree_le"][:10]
        if body.recette_id and body.recette_id != lot["recette_id"]:
            rec = _recette(c, body.recette_id)
            ancien = c.execute("SELECT produit_type_id FROM recette WHERE id=?", (lot["recette_id"],)).fetchone()[0]
            if rec["produit_type_id"] != ancien:
                raise HTTPException(422, "La recette doit être du même type de produit")
            c.execute("UPDATE lot SET recette_id=? WHERE id=?", (rec["id"], lid))
        premiere = lot["phases"][0] if lot["phases"] else None
        if premiere and body.debut.isoformat() != ancien_debut:
            if premiere["fin"] and premiere["fin"][:10] < body.debut.isoformat():
                raise HTTPException(422, "Début après la fin de la première étape")
            if premiere["debut"][:10] == ancien_debut:
                c.execute("UPDATE phase SET debut=? WHERE id=?", (body.debut.isoformat(), premiere["id"]))
        commune = bool(body.melee_g) if body.commune is None else body.commune and bool(body.melee_g)
        c.execute("""UPDATE lot SET cree_le=?, notes=?, melee_g=?, commune=?, melee_pieces=?, participants=?, temps_prep_min=?
                     WHERE id=?""",
                  (body.debut.isoformat(), body.notes, body.melee_g, int(commune), body.melee_pieces if commune else None,
                   (body.participants or "").strip() or None if commune else None, body.temps_prep_min, lid))
        existantes = {p["id"]: p for p in lot["pieces"]}
        if {p.id for p in body.pieces if p.id is not None} - set(existantes):
            raise HTTPException(422, "Pièce hors du lot")
        gardees = {p.id for p in body.pieces if p.id is not None}
        for pid in set(existantes) - gardees:
            c.execute("DELETE FROM piece WHERE id=?", (pid,))
        numero = max(p["numero"] for p in lot["pieces"])
        for p in body.pieces:
            if p.id is None:
                numero += 1
                c.execute("INSERT INTO piece (lot_id, numero, poids_depart_g, epaisseur_cm) VALUES (?,?,?,?)",
                          (lid, numero, p.poids_g, p.epaisseur_cm))
            else:
                c.execute("UPDATE piece SET poids_depart_g=?, epaisseur_cm=? WHERE id=?", (p.poids_g, p.epaisseur_cm, p.id))
        # durée prévue de l'étape en cours recalculée (salage selon poids/épaisseur)
        lot = _lot(c, lid)
        cur = lot["phase_courante"]
        if cur and not cur["fin"]:
            j = None
            if cur.get("process_ordre") is not None and lot["process"]:
                st = next((e for e in lot["process"]["etapes"] if e["ordre"] == cur["process_ordre"]), None)
                j = etapes.duree_etape(st, lot, lot["pieces"]) if st else None
            elif cur["type"] == "salage_sous_vide" and lot["salage"]:
                js = [p["jours_salage"] for p in lot["pieces"] if p["jours_salage"]]
                j = max(js) if js else None
            if j is not None:
                c.execute("UPDATE phase SET fin_prevue=? WHERE id=?",
                          ((date.fromisoformat(cur["debut"][:10]) + timedelta(days=j)).isoformat(), cur["id"]))
        return _lot(c, lid)


class NomIn(BaseModel):
    nom: str = Field(min_length=1, max_length=80)


@router.put("/recettes/{rid}/nom")
def renommer_recette(rid: int, body: NomIn) -> dict:
    """Renomme la recette et toutes ses versions."""
    nom = body.nom.strip()
    with db.connect() as c:
        old = _recette(c, rid)
        if nom != old["nom"]:
            if c.execute("SELECT 1 FROM recette WHERE nom=?", (nom,)).fetchone():
                raise HTTPException(409, f"Une recette « {nom} » existe déjà")
            c.execute("UPDATE recette SET nom=? WHERE nom=?", (nom, old["nom"]))
        return _recette(c, rid)


# ---------- pesées (tour de cave) ----------

class PeseeIn(BaseModel):
    piece_id: int
    poids_g: float


class PeseesIn(BaseModel):
    pesees: list[PeseeIn] = Field(min_length=1, max_length=200)
    date: Date | None = None
    force: bool = False


@router.post("/pesees")
def ajouter_pesees(body: PeseesIn) -> dict:
    ts = _ts(body.date or date.today())
    with db.connect() as c:
        _enregistrer(c, [(p.piece_id, p.poids_g, ts) for p in body.pesees], "manuel", body.force)
    return {"enregistrees": len(body.pesees), "horodatage": ts}


# ---------- export PDF ----------

@router.get("/lots/{lid}/pdf")
def lot_pdf(lid: int) -> Response:
    with db.connect() as c:
        lot = _lot(c, lid)
    return Response(pdf.fiche_lot(lot), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="lot-{lot["code"]}.pdf"'})


@router.put("/lots/{lid}/photo")
async def set_lot_photo(lid: int, request: Request) -> dict:
    with db.connect() as c:
        old = _lot(c, lid)["photo"]
    pid = await _recevoir_photo(request)
    with db.connect() as c:
        c.execute("UPDATE lot SET photo=? WHERE id=?", (pid, lid))
        out = _lot(c, lid)
    photos.delete(old)
    return out


@router.delete("/lots/{lid}/photo")
def delete_lot_photo(lid: int) -> dict:
    with db.connect() as c:
        old = _lot(c, lid)["photo"]
        c.execute("UPDATE lot SET photo=NULL WHERE id=?", (lid,))
        out = _lot(c, lid)
    photos.delete(old)
    return out


# ---------- cellules de charge ----------

class CelluleIn(BaseModel):
    cellule: int | None = Field(default=None, ge=1, le=4)


@router.put("/pieces/{pid}/cellule")
def affecter_cellule(pid: int, body: CelluleIn) -> dict:
    with db.connect() as c:
        p = c.execute("""SELECT pi.*, l.statut FROM piece pi JOIN lot l ON l.id = pi.lot_id WHERE pi.id=?""", (pid,)).fetchone()
        if not p:
            raise HTTPException(404, "Pièce introuvable")
        if body.cellule and p["statut"] == "termine":
            raise HTTPException(409, "Lot terminé")
        if body.cellule and p["sortie_le"]:
            raise HTTPException(409, "Pièce sortie : annule la sortie pour la remettre sur une cellule")
        if body.cellule:
            autre = c.execute("""SELECT l.code, pi.numero FROM piece pi JOIN lot l ON l.id = pi.lot_id
                                 WHERE pi.cellule=? AND pi.id != ? AND l.statut != 'termine'""", (body.cellule, pid)).fetchone()
            if autre:
                raise HTTPException(409, f"La cellule {body.cellule} porte déjà {autre['code']} #{autre['numero']}")
        if body.cellule != p["cellule"]:
            c.execute("UPDATE piece SET cellule=?, cellule_depuis=? WHERE id=?",
                      (body.cellule, datetime.now().isoformat(timespec="seconds") if body.cellule else None, pid))
        collecte.publier(c) if ha.disponible() else None
        return {"piece_id": pid, "cellule": body.cellule}


class SortieIn(BaseModel):
    date: Date | None = None
    poids_g: float | None = Field(default=None, gt=0, le=20000)   # pesée de sortie, facultative
    force: bool = False


@router.post("/pieces/{pid}/sortie")
def sortir_piece(pid: int, body: SortieIn) -> dict:
    """Sort une pièce de la cave avant la fin du lot : elle libère sa cellule, n'est plus pesée
    ni projetée, et garde son dernier poids (ou la pesée de sortie) dans le bilan du lot."""
    d = body.date or date.today()
    with db.connect() as c:
        p = c.execute("SELECT pi.*, l.statut FROM piece pi JOIN lot l ON l.id = pi.lot_id WHERE pi.id=?", (pid,)).fetchone()
        if not p:
            raise HTTPException(404, "Pièce introuvable")
        if p["statut"] == "termine":
            raise HTTPException(409, "Lot terminé")
        if body.poids_g:
            _enregistrer(c, [(pid, body.poids_g, _ts(d))], "manuel", body.force)
        c.execute("UPDATE piece SET sortie_le=?, cellule=NULL, cellule_depuis=NULL WHERE id=?", (d.isoformat(), pid))
        collecte.publier(c) if ha.disponible() and p["cellule"] else None
        lot = _lot(c, p["lot_id"])
    return {"piece_id": pid, "sortie_le": d.isoformat(), "toutes_sorties": all(x["sortie_le"] for x in lot["pieces"])}


@router.delete("/pieces/{pid}/sortie")
def annuler_sortie(pid: int) -> dict:
    with db.connect() as c:
        if not c.execute("UPDATE piece SET sortie_le=NULL WHERE id=?", (pid,)).rowcount:
            raise HTTPException(404, "Pièce introuvable")
    return {"piece_id": pid, "sortie_le": None}


@router.get("/cellules")
def list_cellules() -> dict:
    out = []
    with db.connect() as c:
        actives = {p["cellule"]: p for p in collecte._actives(c)}
        for n in range(1, 5):
            ent = config.entite_cellule(n)
            p = actives.get(n)
            d = {"cellule": n, "entite": ent, "piece": None, "direct": None}
            if p:
                lot_id = c.execute("SELECT lot_id FROM piece WHERE id=?", (p["id"],)).fetchone()[0]
                m = c.execute("SELECT horodatage, poids_g FROM mesure WHERE piece_id=? ORDER BY horodatage DESC LIMIT 1",
                              (p["id"],)).fetchone()
                d["piece"] = {"id": p["id"], "numero": p["numero"], "lot": p["lot"], "lot_id": lot_id, "recette": p["recette"],
                              "depart_g": p["poids_depart_g"], "depuis": p["cellule_depuis"],
                              "derniere_mesure": dict(m) if m else None}
            try:
                e = ha.etat(ent)
                if e:
                    d["direct"] = {"etat": e["state"], "le": ha.local_naif(e["last_updated"]),
                                   "unite": e.get("attributes", {}).get("unit_of_measurement")}
            except Exception as ex:
                d["erreur"] = str(ex)
            out.append(d)
    return {"ha": ha.disponible(), "cellules": out, "intervalle": config.options()["intervalle_collecte"]}


@router.post("/cellules/collecter")
async def collecter_maintenant() -> dict:
    return await asyncio.to_thread(collecte.collecter)


@router.get("/lots/{lid}/courbe")
def courbe(lid: int) -> dict:
    with db.connect() as c:
        lot = _lot(c, lid)
        series = []
        for p in lot["pieces"]:
            if not p["nb_mesures"]:
                continue
            pts = c.execute("""SELECT substr(horodatage, 1, 13) || ':00:00' AS h, AVG(poids_g) AS g FROM mesure
                               WHERE piece_id=? GROUP BY substr(horodatage, 1, 13) ORDER BY h""", (p["id"],)).fetchall()
            series.append({"numero": p["numero"], "points": [[r["h"], round((1 - r["g"] / p["poids_depart_g"]) * 100, 2)] for r in pts]})
        pesees = [{"numero": p["numero"], "le": x["horodatage"], "perte": round((1 - x["poids_g"] / p["poids_depart_g"]) * 100, 2)}
                  for p in lot["pieces"] for x in p["pesees"]]
        reference = None
        seche = [ph for ph in lot["phases"] if ph["type"] == "seche"]
        if seche:
            rec = _recette(c, lot["recette_id"])
            duree = rec["seche_type_j"] or rec["seche_type_defaut_j"]
            d0 = seche[0]["debut"][:10]
            pre = [p["poids_pre_seche_g"] and (1 - p["poids_pre_seche_g"] / p["poids_depart_g"]) * 100 for p in lot["pieces"]]
            pre = [x for x in pre if x]
            l0 = sum(pre) / len(pre) if pre else 0.0
            reference = {"duree_j": duree, "debut": d0, "l0": round(l0, 1),
                         "points": courbe_type(datetime.fromisoformat(d0), l0, lot["objectif_perte_pct"], duree)}
    return {"debut": lot["cree_le"][:10], "objectif": lot["objectif_perte_pct"], "series": series, "pesees": pesees,
            "reference": reference,
            "fin_estimee": lot["fin_estimee"],
            "projections": [{"numero": p["numero"], **p["projection"]} for p in lot["pieces"] if p.get("projection")]}
