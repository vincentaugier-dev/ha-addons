"""Étapes (liste éditable) et process (enchaînement d'étapes connu à l'avance pour un produit).

Un process décrit les étapes d'un produit dans l'ordre, avec une règle de durée par étape :
- fixe : n jours ;
- salage : règle de salage de la recette (jours/kg ou jours/cm + n), pièce la plus longue ;
- par_kg : n jours par kg de la pièce la plus lourde ;
- objectif : jusqu'à l'objectif de perte (date estimée d'après la vitesse de perte) ;
- libre : pas de durée prévue.
Une durée minimale (jours) peut s'ajouter à toutes les règles.
"""
import math
import re
import sqlite3
import unicodedata
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import db

router = APIRouter(prefix="/api")

MODES = ("fixe", "salage", "par_kg", "objectif", "libre")


def rows(cur) -> list[dict]:
    return [dict(r) for r in cur.fetchall()]


# ---------- calculs de durée ----------

def jours_salage(recette: dict, poids_g: float, epaisseur_cm: float | None) -> int | None:
    """Durée de salage d'une pièce selon la règle de la recette ; None si la règle manque une donnée."""
    mini = recette.get("salage_min_jours") or 1
    if recette.get("salage_mode") == "cm":
        if not recette.get("jours_salage_par_cm") or not epaisseur_cm:
            return None
        ajout = recette.get("salage_ajout_jours")
        ajout = 1 if ajout is None else ajout
        return max(mini, math.ceil(recette["jours_salage_par_cm"] * epaisseur_cm + ajout - 1e-9))
    if not recette.get("jours_salage_par_kg"):
        return None
    return max(mini, math.ceil(poids_g / 1000 * recette["jours_salage_par_kg"] - 1e-9))


def a_salage(recette: dict) -> bool:
    return bool(recette.get("jours_salage_par_cm") if recette.get("salage_mode") == "cm" else recette.get("jours_salage_par_kg"))


def duree_etape(step: dict, recette: dict, pieces: list[dict]) -> int | None:
    """Durée prévue (jours) d'une étape de process pour un lot ; None si pas de durée fixe."""
    mode, v, mini = step["duree_mode"], step.get("duree_valeur"), step.get("duree_min")
    j = None
    if mode == "fixe" and v is not None:
        j = math.ceil(v - 1e-9)
    elif mode == "salage":
        js = [jours_salage(recette, p["poids_depart_g"], p.get("epaisseur_cm")) for p in pieces]
        js = [x for x in js if x is not None]
        j = max(js) if js else None
    elif mode == "par_kg" and v:
        j = math.ceil(max(p["poids_depart_g"] for p in pieces) / 1000 * v - 1e-9) if pieces else None
    if mini:
        j = max(j or 0, math.ceil(mini - 1e-9))
    return j


# ---------- types d'étape ----------

def types(c) -> list[dict]:
    return rows(c.execute("""SELECT t.*, (SELECT COUNT(*) FROM phase WHERE phase.type = t.code)
                                          + (SELECT COUNT(*) FROM process_etape pe WHERE pe.etape_code = t.code) AS utilisations
                             FROM etape_type t ORDER BY t.ordre, t.libelle"""))


def libelles(c) -> dict[str, str]:
    return {r["code"]: r["libelle"] for r in c.execute("SELECT code, libelle FROM etape_type")} | {"termine": "Terminé"}


def suivantes_libres(c, courant: str | None) -> list[str]:
    """Mode libre : étapes actives placées après l'étape en cours dans la liste, puis « termine »."""
    ts = [t for t in types(c) if t["actif"]]
    ordre = next((t["ordre"] for t in types(c) if t["code"] == courant), None)
    nxt = [t["code"] for t in ts if ordre is None or t["ordre"] > ordre]
    return nxt + ["termine"]


class EtapeTypeIn(BaseModel):
    libelle: str = Field(min_length=1, max_length=60)
    ordre: int | None = Field(default=None, ge=0, le=10000)
    actif: bool = True
    pesee: bool = False


def _slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_") or "etape"


@router.get("/etapes")
def list_etapes() -> list[dict]:
    with db.connect() as c:
        return types(c)


@router.post("/etapes", status_code=201)
def create_etape(body: EtapeTypeIn) -> dict:
    with db.connect() as c:
        code, base, n = _slug(body.libelle), _slug(body.libelle), 1
        while code == "termine" or c.execute("SELECT 1 FROM etape_type WHERE code=?", (code,)).fetchone():
            n += 1
            code = f"{base}_{n}"
        ordre = body.ordre if body.ordre is not None else \
            (c.execute("SELECT COALESCE(MAX(ordre), 0) FROM etape_type").fetchone()[0] + 10)
        c.execute("INSERT INTO etape_type (code, libelle, ordre, actif, pesee) VALUES (?,?,?,?,?)",
                  (code, body.libelle.strip(), ordre, int(body.actif), int(body.pesee)))
        return next(t for t in types(c) if t["code"] == code)


@router.put("/etapes/{code}")
def update_etape(code: str, body: EtapeTypeIn) -> dict:
    with db.connect() as c:
        old = c.execute("SELECT * FROM etape_type WHERE code=?", (code,)).fetchone()
        if not old:
            raise HTTPException(404, "Étape inconnue")
        c.execute("UPDATE etape_type SET libelle=?, ordre=?, actif=?, pesee=? WHERE code=?",
                  (body.libelle.strip(), old["ordre"] if body.ordre is None else body.ordre,
                   int(body.actif), int(body.pesee), code))
        return next(t for t in types(c) if t["code"] == code)


@router.delete("/etapes/{code}", status_code=204)
def delete_etape(code: str) -> None:
    with db.connect() as c:
        t = next((t for t in types(c) if t["code"] == code), None)
        if not t:
            raise HTTPException(404, "Étape inconnue")
        if t["systeme"]:
            raise HTTPException(409, "Étape fournie avec l'app : tu peux la désactiver, pas la supprimer")
        if t["utilisations"]:
            raise HTTPException(409, "Étape utilisée par des lots ou des process : désactive-la plutôt")
        c.execute("DELETE FROM etape_type WHERE code=?", (code,))


# ---------- process ----------

class ProcessEtapeIn(BaseModel):
    etape_code: str
    duree_mode: str = "libre"
    duree_valeur: float | None = Field(default=None, ge=0, le=1000)
    duree_min: float | None = Field(default=None, ge=0, le=1000)
    consigne: str | None = Field(default=None, max_length=300)


class ProcessIn(BaseModel):
    nom: str = Field(min_length=1, max_length=80)
    produit_type_id: int | None = None
    notes: str | None = None
    actif: bool = True
    etapes: list[ProcessEtapeIn] = Field(min_length=1, max_length=30)


def get_process(c, pid: int) -> dict:
    r = c.execute("""SELECT p.*, t.libelle AS type_libelle,
                            (SELECT COUNT(*) FROM lot WHERE lot.process_id = p.id) AS nb_lots
                     FROM process p LEFT JOIN produit_type t ON t.id = p.produit_type_id WHERE p.id=?""", (pid,)).fetchone()
    if not r:
        raise HTTPException(404, "Process introuvable")
    out = dict(r)
    out["etapes"] = rows(c.execute("""SELECT pe.*, et.libelle FROM process_etape pe
                                      JOIN etape_type et ON et.code = pe.etape_code
                                      WHERE pe.process_id=? ORDER BY pe.ordre""", (pid,)))
    return out


def _write_process(c, pid: int, body: ProcessIn) -> None:
    codes = {r[0] for r in c.execute("SELECT code FROM etape_type")}
    for e in body.etapes:
        if e.etape_code not in codes:
            raise HTTPException(422, f"Étape inconnue : {e.etape_code}")
        if e.duree_mode not in MODES:
            raise HTTPException(422, f"Règle de durée inconnue : {e.duree_mode}")
        if e.duree_mode in ("fixe", "par_kg") and e.duree_valeur is None:
            raise HTTPException(422, "Durée manquante pour une étape")
    c.execute("DELETE FROM process_etape WHERE process_id=?", (pid,))
    c.executemany("""INSERT INTO process_etape (process_id, ordre, etape_code, duree_mode, duree_valeur, duree_min, consigne)
                     VALUES (?,?,?,?,?,?,?)""",
                  [(pid, i + 1, e.etape_code, e.duree_mode, e.duree_valeur, e.duree_min, e.consigne)
                   for i, e in enumerate(body.etapes)])


@router.get("/process")
def list_process() -> list[dict]:
    with db.connect() as c:
        return [get_process(c, r[0]) for r in c.execute("SELECT id FROM process ORDER BY actif DESC, nom")]


@router.get("/process/{pid}")
def read_process(pid: int) -> dict:
    with db.connect() as c:
        return get_process(c, pid)


@router.post("/process", status_code=201)
def create_process(body: ProcessIn) -> dict:
    with db.connect() as c:
        try:
            pid = c.execute("INSERT INTO process (nom, produit_type_id, notes, actif) VALUES (?,?,?,?)",
                            (body.nom.strip(), body.produit_type_id, body.notes, int(body.actif))).lastrowid
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Un process porte déjà ce nom")
        _write_process(c, pid, body)
        return get_process(c, pid)


@router.put("/process/{pid}")
def update_process(pid: int, body: ProcessIn) -> dict:
    """Les lots en cours suivent le process modifié à partir de leur prochaine étape."""
    with db.connect() as c:
        get_process(c, pid)
        try:
            c.execute("UPDATE process SET nom=?, produit_type_id=?, notes=?, actif=? WHERE id=?",
                      (body.nom.strip(), body.produit_type_id, body.notes, int(body.actif), pid))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Un process porte déjà ce nom")
        _write_process(c, pid, body)
        return get_process(c, pid)


@router.delete("/process/{pid}", status_code=204)
def delete_process(pid: int) -> None:
    with db.connect() as c:
        if get_process(c, pid)["nb_lots"]:
            raise HTTPException(409, "Process utilisé par des lots : désactive-le plutôt")
        c.execute("UPDATE recette SET process_id=NULL WHERE process_id=?", (pid,))
        c.execute("DELETE FROM process WHERE id=?", (pid,))


# ---------- prévision des étapes d'un lot ----------

def _d(s: str | None) -> date | None:
    return date.fromisoformat(s[:10]) if s else None


def plan(c, lot: dict, process: dict | None) -> list[dict]:
    """Étapes passées, en cours et à venir avec leurs dates (prévues ou estimées).

    Chaque élément : code, libelle, debut, fin, prevu (bool : dates prévisionnelles), statut (fait | en_cours | a_venir).
    """
    lib = libelles(c)
    out = []
    for ph in lot["phases"]:
        fin, prevu = ph["fin"], False
        if not fin:
            fin, prevu = ph["fin_prevue"], True
            if not fin and process:
                st = next((e for e in process["etapes"] if e["ordre"] == ph.get("process_ordre")), None)
                if st and st["duree_mode"] == "objectif" and lot.get("fin_estimee"):
                    fin = lot["fin_estimee"]
            elif not fin and ph["type"] == "seche" and lot.get("fin_estimee"):
                fin = lot["fin_estimee"]          # sans process : la sèche dure jusqu'à l'objectif estimé
        out.append({"code": ph["type"], "libelle": lib.get(ph["type"], ph["type"]), "debut": ph["debut"][:10],
                    "fin": fin[:10] if fin else None, "prevu": prevu, "statut": "en_cours" if not ph["fin"] else "fait",
                    "phase_id": ph["id"]})
    if lot["statut"] == "termine" or not process:
        return out
    cur = lot.get("phase_courante")
    ordre = cur.get("process_ordre") if cur else None
    if ordre is None:
        return out
    debut = _d(out[-1]["fin"]) if out and out[-1]["fin"] else None
    if debut and debut < date.today():
        debut = date.today() + timedelta(days=1)   # étape en cours en retard : la suite part de demain au plus tôt
    for st in process["etapes"]:
        if st["ordre"] <= ordre:
            continue
        j = duree_etape(st, lot, lot["pieces"])
        if st["duree_mode"] == "objectif" and lot.get("fin_estimee") and debut:
            fin = max(debut, _d(lot["fin_estimee"]))
        else:
            fin = debut + timedelta(days=j) if debut and j is not None else None
        out.append({"code": st["etape_code"], "libelle": st["libelle"], "debut": debut.isoformat() if debut else None,
                    "fin": fin.isoformat() if fin else None, "prevu": True, "statut": "a_venir", "consigne": st["consigne"]})
        debut = fin
    return out
