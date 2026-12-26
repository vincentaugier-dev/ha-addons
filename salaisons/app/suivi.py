"""Suivi dans le temps : commentaires de lot, historique comparatif, calendrier, étiquettes QR, réglages."""
from datetime import date, timedelta
from datetime import date as Date

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from . import db, etiquettes
from .api import _lot, rows

router = APIRouter(prefix="/api")

CATEGORIES = ("observation", "probleme", "degustation")


# ---------- réglages ----------

REGLAGES = {"url_base": "", "etiquette_largeur_mm": "90", "etiquette_hauteur_mm": "29", "etiquette_planche": "0", "etiquette_drapeau": "1",
            "etiquette_logo_rotation": "0", "etiquette_logo_taille": "100", "qr_contenu": "lien",
            # cave et alertes
            "capteur_temperature": "", "capteur_humidite": "", "consigne_temperature": "", "consigne_humidite": "",
            "alerte_vitesse_max": "1.5", "alerte_vitesse_min": "0.1", "alerte_ecart_temperature": "2",
            "alerte_ecart_humidite": "5", "alerte_duree_hors_consigne": "60", "alerte_cellule_muette_h": "3",
            "notification_service": "", "notification_niveau": "info"}


def reglages(c) -> dict:
    out = dict(REGLAGES)
    out.update({r["cle"]: r["valeur"] for r in c.execute("SELECT cle, valeur FROM reglage")})
    return out


class ReglagesIn(BaseModel):
    url_base: str | None = Field(default=None, max_length=300)
    etiquette_largeur_mm: float | None = Field(default=None, ge=20, le=150)
    etiquette_hauteur_mm: float | None = Field(default=None, ge=12, le=150)
    etiquette_planche: bool | None = None
    etiquette_drapeau: bool | None = None
    etiquette_logo_rotation: int | None = Field(default=None, ge=0, le=270, multiple_of=90)   # degrés, sens antihoraire
    etiquette_logo_taille: int | None = Field(default=None, ge=50, le=150)                    # % de la taille du QR code
    qr_contenu: str | None = Field(default=None, pattern="^(lien|app|texte)$")
    capteur_temperature: str | None = Field(default=None, max_length=120)
    capteur_humidite: str | None = Field(default=None, max_length=120)
    consigne_temperature: str | None = Field(default=None, max_length=10)
    consigne_humidite: str | None = Field(default=None, max_length=10)
    alerte_vitesse_max: str | None = Field(default=None, max_length=10)
    alerte_vitesse_min: str | None = Field(default=None, max_length=10)
    alerte_ecart_temperature: str | None = Field(default=None, max_length=10)
    alerte_ecart_humidite: str | None = Field(default=None, max_length=10)
    alerte_duree_hors_consigne: str | None = Field(default=None, max_length=10)
    alerte_cellule_muette_h: str | None = Field(default=None, max_length=10)
    notification_service: str | None = Field(default=None, max_length=120)
    notification_niveau: str | None = Field(default=None, pattern="^(info|attention|alerte)$")


@router.get("/reglages")
def get_reglages() -> dict:
    with db.connect() as c:
        return {**reglages(c), "logo_perso": (db.DATA_DIR / "logo-etiquette.png").exists()}


@router.put("/reglages")
def put_reglages(body: ReglagesIn) -> dict:
    if body.url_base and not body.url_base.startswith(("http://", "https://")):
        raise HTTPException(422, "L'adresse doit commencer par http:// ou https://")
    for k in ("consigne_temperature", "consigne_humidite", "alerte_vitesse_max", "alerte_vitesse_min", "alerte_ecart_temperature",
              "alerte_ecart_humidite", "alerte_duree_hors_consigne", "alerte_cellule_muette_h"):
        v = getattr(body, k)
        if v not in (None, ""):
            try:
                setattr(body, k, f"{float(v.replace(',', '.')):g}")
            except ValueError:
                raise HTTPException(422, f"Valeur numérique attendue : {k}")
    for k in ("capteur_temperature", "capteur_humidite"):
        v = getattr(body, k)
        if v and not v.strip().startswith("sensor."):
            raise HTTPException(422, "Le capteur doit être une entité sensor.…")
    with db.connect() as c:
        for k, v in body.model_dump(exclude_none=True).items():
            v = ("1" if v else "0") if isinstance(v, bool) else (f"{v:g}" if isinstance(v, float) else str(v) if isinstance(v, int) else v.strip())
            c.execute("INSERT INTO reglage (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur=excluded.valeur", (k, v))
        return reglages(c)


# ---------- commentaires ----------

class CommentaireIn(BaseModel):
    texte: str = Field(min_length=1, max_length=4000)
    categorie: str = "observation"
    note: int | None = Field(default=None, ge=1, le=5)
    piece_id: int | None = None
    date: Date | None = None


def _etape_a(c, lot_id: int, d: str) -> str | None:
    """Libellé de l'étape en cours à une date donnée (ou « Terminé » après la fin du lot)."""
    lot = c.execute("SELECT statut, termine_le FROM lot WHERE id=?", (lot_id,)).fetchone()
    if lot["statut"] == "termine" and lot["termine_le"] and d >= lot["termine_le"][:10]:
        return "Terminé"
    r = c.execute("""SELECT COALESCE(et.libelle, ph.type) FROM phase ph LEFT JOIN etape_type et ON et.code = ph.type
                     WHERE ph.lot_id=? AND substr(ph.debut, 1, 10) <= ? ORDER BY ph.debut DESC, ph.id DESC LIMIT 1""",
                  (lot_id, d)).fetchone()
    return r[0] if r else None


def _check(c, lot_id: int, body: CommentaireIn) -> None:
    if body.categorie not in CATEGORIES:
        raise HTTPException(422, f"Catégorie inconnue : {body.categorie}")
    if body.note is not None and body.categorie != "degustation":
        raise HTTPException(422, "La note sur 5 est réservée aux dégustations")
    if body.piece_id and not c.execute("SELECT 1 FROM piece WHERE id=? AND lot_id=?", (body.piece_id, lot_id)).fetchone():
        raise HTTPException(422, "Pièce hors du lot")


@router.post("/lots/{lid}/commentaires", status_code=201)
def ajouter_commentaire(lid: int, body: CommentaireIn) -> dict:
    with db.connect() as c:
        if not c.execute("SELECT 1 FROM lot WHERE id=?", (lid,)).fetchone():
            raise HTTPException(404, "Lot introuvable")
        _check(c, lid, body)
        d = (body.date or date.today()).isoformat()
        cid = c.execute("""INSERT INTO commentaire (lot_id, piece_id, date, etape, categorie, note, texte)
                           VALUES (?,?,?,?,?,?,?)""",
                        (lid, body.piece_id, d, _etape_a(c, lid, d), body.categorie, body.note, body.texte.strip())).lastrowid
        return dict(c.execute("SELECT * FROM commentaire WHERE id=?", (cid,)).fetchone())


@router.put("/commentaires/{cid}")
def modifier_commentaire(cid: int, body: CommentaireIn) -> dict:
    with db.connect() as c:
        old = c.execute("SELECT * FROM commentaire WHERE id=?", (cid,)).fetchone()
        if not old:
            raise HTTPException(404, "Commentaire introuvable")
        _check(c, old["lot_id"], body)
        d = (body.date.isoformat() if body.date else old["date"])
        c.execute("""UPDATE commentaire SET piece_id=?, date=?, etape=?, categorie=?, note=?, texte=?,
                     modifie_le=datetime('now', 'localtime') WHERE id=?""",
                  (body.piece_id, d, _etape_a(c, old["lot_id"], d) if d != old["date"] else old["etape"],
                   body.categorie, body.note, body.texte.strip(), cid))
        return dict(c.execute("SELECT * FROM commentaire WHERE id=?", (cid,)).fetchone())


@router.delete("/commentaires/{cid}", status_code=204)
def supprimer_commentaire(cid: int) -> None:
    with db.connect() as c:
        if not c.execute("DELETE FROM commentaire WHERE id=?", (cid,)).rowcount:
            raise HTTPException(404, "Commentaire introuvable")


# ---------- historique ----------

def _jours(a: str | None, b: str | None) -> int | None:
    if not a:
        return None
    fin = date.fromisoformat(b[:10]) if b else date.today()
    return (fin - date.fromisoformat(a[:10])).days


def resume(lot: dict, c=None, reg: dict | None = None) -> dict:
    """Une ligne d'historique : ce qu'il faut pour comparer les lots entre eux."""
    from .alertes import bilan_climat
    climat = bilan_climat(c, reg, lot) if c is not None and reg is not None else None
    nb_alertes = c.execute("SELECT COUNT(*) FROM alerte WHERE lot_id=? AND type IN ('rapide', 'stagnation')",
                           (lot["id"],)).fetchone()[0] if c is not None else 0
    ps = [p for p in lot["pieces"] if p["perte_pct"] is not None]
    perte = round(sum(p["perte_pct"] for p in ps) / len(ps), 1) if ps else None
    notes = [co["note"] for co in lot["commentaires"] if co["note"]]
    durees: dict[str, int] = {}
    for ph in lot["phases"]:
        j = _jours(ph["debut"], ph["fin"])
        if j is not None:
            durees[ph["type"]] = durees.get(ph["type"], 0) + j
    return {
        "id": lot["id"], "code": lot["code"], "statut": lot["statut"], "type_code": lot["type_code"],
        "type_libelle": lot["type_libelle"], "recette_id": lot["recette_id"], "recette_nom": lot["recette_nom"],
        "recette_version": lot["recette_version"], "process_nom": lot["process_nom"], "image": lot["image"],
        "debut": lot["cree_le"][:10], "fin": lot["termine_le"], "duree_j": _jours(lot["cree_le"], lot["termine_le"]),
        "etape": lot["phase_courante"]["libelle"] if lot["phase_courante"] else None,
        "nb_pieces": len(lot["pieces"]), "poids_total_g": lot["poids_total_g"],
        "objectif_perte_pct": lot["objectif_perte_pct"], "perte_pct": perte,
        "ecart_pct": round(perte - lot["objectif_perte_pct"], 1) if perte is not None else None,
        "durees": durees, "note": round(sum(notes) / len(notes), 1) if notes else None,
        "nb_commentaires": len(lot["commentaires"]),
        "nb_problemes": sum(1 for co in lot["commentaires"] if co["categorie"] == "probleme"),
        "dernier_commentaire": lot["commentaires"][-1]["texte"][:140] if lot["commentaires"] else None,
        "climat": climat, "nb_alertes_seche": nb_alertes,
        "fin_estimee": lot["fin_estimee"], "vitesse_pct_j": lot["vitesse_pct_j"],
        "indicateur": indicateur(lot, perte, notes, climat, nb_alertes),
    }


def indicateur(lot: dict, perte, notes: list, climat: dict | None, nb_alertes: int) -> dict | None:
    """Bon / moyen / mauvais, avec les raisons : conditions de cave pendant la sèche, alertes de sèche,
    écart à l'objectif (lot terminé), dégustation et problèmes signalés."""
    niv, raisons = [], []
    if climat and climat["indicateur"]:
        niv.append(climat["indicateur"])
        raisons.append(f"cave dans la consigne {climat['part_consigne']} % du temps de sèche")
    if nb_alertes:
        niv.append("moyen")
        raisons.append(f"{nb_alertes} alerte{'s' if nb_alertes > 1 else ''} de vitesse de sèche")
    if lot["statut"] == "termine" and perte is not None:
        e = abs(perte - lot["objectif_perte_pct"])
        niv.append("bon" if e <= 3 else "moyen" if e <= 6 else "mauvais")
        raisons.append(f"perte {perte:g} % pour un objectif de {lot['objectif_perte_pct']:g} %".replace(".", ","))
    if notes:
        n = sum(notes) / len(notes)
        niv.append("bon" if n >= 3.5 else "moyen" if n > 2 else "mauvais")
        raisons.append(f"dégustation {n:.1f}/5".replace(".", ","))
    pb = sum(1 for co in lot["commentaires"] if co["categorie"] == "probleme")
    if pb:
        niv.append("moyen")
        raisons.append(f"{pb} problème{'s' if pb > 1 else ''} signalé{'s' if pb > 1 else ''}")
    if not niv:
        return None
    ordre = ["bon", "moyen", "mauvais"]
    tri = sorted(zip(niv, raisons), key=lambda x: -ordre.index(x[0]))     # la raison la plus grave d'abord
    return {"niveau": tri[0][0], "raisons": [r for _, r in tri]}


@router.get("/historique")
def historique() -> list[dict]:
    with db.connect() as c:
        reg = reglages(c)
        return [resume(_lot(c, r[0]), c, reg) for r in c.execute("SELECT id FROM lot ORDER BY cree_le DESC, id DESC").fetchall()]


@router.get("/lot-par-code/{code}")
def lot_par_code(code: str) -> dict:
    with db.connect() as c:
        r = c.execute("SELECT id FROM lot WHERE code=? COLLATE NOCASE", (code.strip(),)).fetchone()
        if not r:
            raise HTTPException(404, "Lot introuvable")
        return {"id": r[0]}


# ---------- calendrier ----------

@router.get("/calendrier")
def calendrier(debut: Date, fin: Date) -> dict:
    if fin < debut or (fin - debut).days > 120:
        raise HTTPException(422, "Période invalide")
    d0, d1 = debut.isoformat(), fin.isoformat()
    out = []
    with db.connect() as c:
        ids = [r[0] for r in c.execute("""SELECT id FROM lot WHERE substr(cree_le, 1, 10) <= ?
                                          AND (statut != 'termine' OR termine_le >= ?) ORDER BY cree_le, id""", (d1, d0))]
        for i in ids:
            lot = _lot(c, i)
            plan = lot["plan"]
            out.append({"id": lot["id"], "code": lot["code"], "recette_nom": lot["recette_nom"], "type_code": lot["type_code"],
                        "type_libelle": lot["type_libelle"], "statut": lot["statut"], "termine_le": lot["termine_le"],
                        "fin_estimee": lot["fin_estimee"], "plan": plan,
                        "commentaires": [{"date": co["date"], "categorie": co["categorie"], "texte": co["texte"][:80]}
                                         for co in lot["commentaires"] if d0 <= co["date"] <= d1]})
    return {"debut": d0, "fin": d1, "aujourdhui": date.today().isoformat(), "lots": out}


# ---------- étiquettes ----------

def url_qr(base: str, code: str, numero: int | None = None) -> str:
    if not base:
        return f"Salaisons lot {code}" + (f" piece {numero}" if numero else "")
    sep = "&" if "?" in base else "?"
    return f"{base}{sep}lot={code}" + (f"&piece={numero}" if numero else "")


def lien_app(base: str, code: str, numero: int | None = None) -> str:
    """Lien qui ouvre directement l'application Home Assistant du téléphone (déjà connectée) sur le panneau."""
    from urllib.parse import urlsplit
    chemin = urlsplit(base).path.strip("/") if base else ""
    return f"homeassistant://navigate/{chemin}?lot={code}" + (f"&piece={numero}" if numero else "")


def texte_qr(l: dict, p: dict | None) -> str:
    """Contenu lisible sans connexion par n'importe quel lecteur de QR code."""
    from .pdf import _d, _g
    lignes = [f"{l['type_libelle']} - {l['recette_nom']} v{l['recette_version']}",
              f"Lot {l['code']}" + (f" - pièce #{p['numero']}" if p else f" - {len(l['pieces'])} pièces"),
              f"Début {_d(l['cree_le'])}"]
    if p:
        lignes.append(f"Départ {_g(p['poids_depart_g'])} - cible {_g(p['cible_g'])} (-{l['objectif_perte_pct']:g} %)")
    else:
        lignes.append(f"Départ {_g(l['poids_total_g'])} - objectif -{l['objectif_perte_pct']:g} %")
    return "\n".join(lignes)


def contenu_qr(reg: dict, base: str, l: dict, p: dict | None) -> str:
    mode = reg.get("qr_contenu", "lien")
    if mode == "texte":
        return texte_qr(l, p)
    if mode == "app" and base:
        return lien_app(base, l["code"], p["numero"] if p else None)
    return url_qr(base, l["code"], p["numero"] if p else None)


@router.put("/reglages/logo")
async def put_logo(request: Request) -> dict:
    data = await request.body()
    if not data or len(data) > 10 * 1024 * 1024:
        raise HTTPException(422, "Image vide ou trop lourde (10 Mo max)")
    try:
        etiquettes.enregistrer_logo(data)
    except Exception:
        raise HTTPException(422, "Image illisible")
    return {"logo": True}


@router.delete("/reglages/logo")
def delete_logo() -> dict:
    etiquettes.supprimer_logo()
    return {"logo": False}


@router.get("/reglages/logo")
def get_logo() -> FileResponse:
    return FileResponse(etiquettes.logo_fichier(), media_type="image/png", headers={"Cache-Control": "no-cache"})


@router.get("/lots/{lid}/etiquettes")
def etiquettes_lot(lid: int, base: str = "", pieces: bool = True, lot: bool = False) -> Response:
    """PDF d'étiquettes : une pour le lot et/ou une par pièce, avec QR code vers la fiche du lot."""
    with db.connect() as c:
        l = _lot(c, lid)
        reg = reglages(c)
    base = (reg["url_base"] or base or "").strip()
    if base and not base.startswith(("http://", "https://")):
        base = ""
    items = []
    if lot:
        items.append({"lot": l, "piece": None, "qr": contenu_qr(reg, base, l, None)})
    if pieces:
        items += [{"lot": l, "piece": p, "qr": contenu_qr(reg, base, l, p)} for p in l["pieces"]]
    if not items:
        raise HTTPException(422, "Aucune étiquette demandée")
    data = etiquettes.pdf(items, float(reg["etiquette_largeur_mm"]), float(reg["etiquette_hauteur_mm"]),
                          reg["etiquette_planche"] == "1", reg["etiquette_drapeau"] == "1",
                          logo_rotation=int(float(reg["etiquette_logo_rotation"] or 0)), logo_taille=float(reg["etiquette_logo_taille"] or 100))
    return Response(data, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="etiquettes-{l["code"]}.pdf"'})
