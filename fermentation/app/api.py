"""API : produits, lots, bocaux, sortie par QR code, étiquettes et réglages."""
import re
import sqlite3
from datetime import date, datetime, timedelta
from datetime import date as Date
from urllib.parse import unquote, urlsplit

from fastapi import APIRouter, BackgroundTasks, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

from . import alertes, db, etiquettes, ha
from .dates import PRECISIONS, ajouter_mois, debut_periode, texte

router = APIRouter(prefix="/api")

CATEGORIES = {"sucre": "Confitures et fruits", "conserve": "Conserves stérilisées", "fermentation": "Fermentations",
              "saumure": "Olives et saumures", "vinaigre": "Au vinaigre", "huile": "À l'huile", "autre": "Autres"}
REGLAGES = {"alerte_jours": "30", "rappel_heure": "9", "notification_service": "", "dernier_rappel": "",
            "etiquette_largeur_mm": "90", "etiquette_hauteur_mm": "29", "etiquette_planche": "0",
            "qr_contenu": "lien", "url_base": ""}


def reglages(c) -> dict:
    return {**REGLAGES, **{r["cle"]: r["valeur"] for r in c.execute("SELECT cle, valeur FROM reglage")}}


# ---------- produits ----------

class ProduitIn(BaseModel):
    nom: str = Field(min_length=1, max_length=60)
    categorie: str
    duree_mois: int = Field(ge=1, le=120)

    @field_validator("nom")
    @classmethod
    def _nom(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("nom vide")
        return v

    @field_validator("categorie")
    @classmethod
    def _cat(cls, v: str) -> str:
        if v not in CATEGORIES:
            raise ValueError("catégorie inconnue")
        return v


@router.get("/categories")
def list_categories() -> dict:
    return CATEGORIES


@router.get("/produits")
def list_produits() -> list[dict]:
    with db.connect() as c:
        return [dict(r) for r in c.execute("""
            SELECT p.*, COUNT(DISTINCT l.id) AS nb_lots, COUNT(b.id) AS reste FROM produit p
            LEFT JOIN lot l ON l.produit_id = p.id LEFT JOIN bocal b ON b.lot_id = l.id AND b.sortie_le IS NULL
            GROUP BY p.id ORDER BY p.nom COLLATE NOCASE""")]


@router.post("/produits", status_code=201)
def create_produit(body: ProduitIn) -> dict:
    with db.connect() as c:
        try:
            pid = c.execute("INSERT INTO produit (nom, categorie, duree_mois) VALUES (?,?,?)",
                            (body.nom, body.categorie, body.duree_mois)).lastrowid
        except sqlite3.IntegrityError:
            raise HTTPException(409, f"« {body.nom} » existe déjà")
        return {"id": pid, **body.model_dump()}


@router.put("/produits/{pid}")
def update_produit(pid: int, body: ProduitIn, bg: BackgroundTasks) -> dict:
    with db.connect() as c:
        try:
            n = c.execute("UPDATE produit SET nom=?, categorie=?, duree_mois=? WHERE id=?",
                          (body.nom, body.categorie, body.duree_mois, pid)).rowcount
        except sqlite3.IntegrityError:
            raise HTTPException(409, f"« {body.nom} » existe déjà")
        if not n:
            raise HTTPException(404, "Produit introuvable")
    bg.add_task(alertes.publier)
    return {"id": pid, **body.model_dump()}


@router.delete("/produits/{pid}", status_code=204)
def delete_produit(pid: int) -> None:
    with db.connect() as c:
        if c.execute("SELECT 1 FROM lot WHERE produit_id=?", (pid,)).fetchone():
            raise HTTPException(409, "Des lots utilisent ce produit")
        if not c.execute("DELETE FROM produit WHERE id=?", (pid,)).rowcount:
            raise HTTPException(404, "Produit introuvable")


# ---------- lots ----------

_LOT = """SELECT l.*, p.nom AS produit_nom, p.categorie, p.duree_mois AS duree_produit,
                 (SELECT COUNT(*) FROM bocal b WHERE b.lot_id = l.id) AS total,
                 (SELECT COUNT(*) FROM bocal b WHERE b.lot_id = l.id AND b.sortie_le IS NULL) AS reste
          FROM lot l JOIN produit p ON p.id = l.produit_id"""


def _calculer(r, jours_alerte: int) -> dict:
    """Ajoute au lot son code, son nom complet, sa date limite et son statut."""
    l = dict(r)
    l["code"] = f"B{l['id']}"
    l["nom"] = l["produit_nom"] + (f" - {l['detail']}" if l["detail"] else "")
    l["fab_texte"] = texte(l["date_fab"], l["date_precision"])
    l["limite_fixee"] = bool(l["date_limite"])
    l["limite"] = l["date_limite"]
    if not l["limite"] and l["date_fab"]:
        l["limite"] = ajouter_mois(date.fromisoformat(l["date_fab"]), l["duree_mois"] or l["duree_produit"]).isoformat()
    auj = date.today()
    if not l["limite"]:
        l["statut"] = "inconnu"
    elif l["limite"] < auj.isoformat():
        l["statut"] = "depasse"
    else:
        l["statut"] = "bientot" if l["limite"] <= (auj + timedelta(days=jours_alerte)).isoformat() else "ok"
    return l


def _jours(c) -> int:
    return int(reglages(c)["alerte_jours"])


def lots_en_stock(c) -> list[dict]:
    """Lots qui ont encore des bocaux, la date limite la plus proche d'abord, les dates inconnues à la fin."""
    j = _jours(c)
    lots = [_calculer(r, j) for r in c.execute(_LOT) if r["reste"]]
    return sorted(lots, key=lambda l: (l["limite"] is None, l["limite"] or "", l["id"]))


def _lot(c, lid: int) -> dict:
    r = c.execute(_LOT + " WHERE l.id=?", (lid,)).fetchone()
    if not r:
        raise HTTPException(404, "Lot introuvable")
    l = _calculer(r, _jours(c))
    l["bocaux"] = [{**dict(b), "code": f"{l['code']}-{b['numero']}"}
                   for b in c.execute("SELECT * FROM bocal WHERE lot_id=? ORDER BY numero", (lid,))]
    return l


class LotIn(BaseModel):
    produit_id: int
    detail: str | None = Field(default=None, max_length=60)
    nb: int = Field(ge=1, le=300)
    date_fab: Date | None = None
    date_precision: str = "jour"
    duree_mois: int | None = Field(default=None, ge=1, le=120)   # None : durée du produit
    date_limite: Date | None = None
    notes: str | None = Field(default=None, max_length=2000)

    def valeurs(self, c) -> tuple:
        if self.date_precision not in PRECISIONS:
            raise HTTPException(422, "Précision de date inconnue")
        if not c.execute("SELECT 1 FROM produit WHERE id=?", (self.produit_id,)).fetchone():
            raise HTTPException(422, "Produit introuvable")
        d = None
        if self.date_precision != "inconnue":
            if not self.date_fab:
                raise HTTPException(422, "Indique la date de fabrication, ou choisis « Inconnue »")
            d = debut_periode(self.date_fab, self.date_precision)
            if d > date.today():
                raise HTTPException(422, "La date de fabrication est dans le futur")
            if d.year < 1950:
                raise HTTPException(422, "Date de fabrication invalide")
            if self.date_limite and self.date_limite < d:
                raise HTTPException(422, "La date limite est avant la fabrication")
        net = lambda s: " ".join(s.split()) or None if s else None
        return (self.produit_id, net(self.detail), d.isoformat() if d else None, self.date_precision, self.duree_mois,
                self.date_limite.isoformat() if self.date_limite else None, (self.notes or "").strip() or None)


@router.get("/lots")
def list_lots() -> list[dict]:
    with db.connect() as c:
        return lots_en_stock(c)


@router.get("/lots/{lid}")
def get_lot(lid: int) -> dict:
    with db.connect() as c:
        return _lot(c, lid)


@router.post("/lots", status_code=201)
def create_lot(body: LotIn, bg: BackgroundTasks) -> dict:
    with db.connect() as c:
        lid = c.execute("""INSERT INTO lot (produit_id, detail, date_fab, date_precision, duree_mois, date_limite, notes)
                           VALUES (?,?,?,?,?,?,?)""", body.valeurs(c)).lastrowid
        c.executemany("INSERT INTO bocal (lot_id, numero) VALUES (?,?)", [(lid, n) for n in range(1, body.nb + 1)])
        l = _lot(c, lid)
    bg.add_task(alertes.publier)
    return l


@router.put("/lots/{lid}")
def update_lot(lid: int, body: LotIn, bg: BackgroundTasks) -> dict:
    """Corrige un lot. Le nombre de bocaux augmente en numérotant à la suite, ou diminue en retirant les derniers
    encore en cave (erreur de comptage) ; un bocal déjà sorti n'est jamais supprimé."""
    with db.connect() as c:
        l = _lot(c, lid)
        c.execute("""UPDATE lot SET produit_id=?, detail=?, date_fab=?, date_precision=?, duree_mois=?, date_limite=?,
                     notes=? WHERE id=?""", (*body.valeurs(c), lid))
        ecart = body.nb - l["total"]
        if ecart > 0:
            dernier = l["bocaux"][-1]["numero"]
            c.executemany("INSERT INTO bocal (lot_id, numero) VALUES (?,?)", [(lid, dernier + i) for i in range(1, ecart + 1)])
        elif ecart < 0:
            en_cave = [b["id"] for b in l["bocaux"] if not b["sortie_le"]]
            if -ecart > len(en_cave):
                raise HTTPException(409, f"{l['total'] - l['reste']} bocaux de ce lot sont déjà sortis : le total ne peut pas être plus petit")
            c.executemany("DELETE FROM bocal WHERE id=?", [(i,) for i in en_cave[ecart:]])
        l = _lot(c, lid)
    bg.add_task(alertes.publier)
    return l


@router.delete("/lots/{lid}", status_code=204)
def delete_lot(lid: int, bg: BackgroundTasks) -> None:
    with db.connect() as c:
        if not c.execute("DELETE FROM lot WHERE id=?", (lid,)).rowcount:
            raise HTTPException(404, "Lot introuvable")
    bg.add_task(alertes.publier)


# ---------- QR code et sorties ----------

@router.get("/scan")
def scan(contenu: str) -> dict:
    """Retrouve un bocal d'après le contenu d'un QR code (lien, lien d'application) ou son code tapé (B12-3).
    Ne sort rien : la sortie est confirmée d'un appui."""
    s = unquote(contenu.strip())
    m = re.search(r"[?&]bocal=b(\d{1,9})-(\d{1,4})(?!\d)", s, re.I) or re.fullmatch(r"b\s*(\d{1,9})\s*[- ]\s*(\d{1,4})", s, re.I)
    if not m:
        if re.search(r"[?&]lot=", s) or re.search(r"^(Lot |Salaisons lot )", s, re.M):
            raise HTTPException(422, "C'est une étiquette de salaison : scanne-la avec l'app Salaisons")
        raise HTTPException(422, "Ce code n'est pas celui d'un bocal")
    lid, numero = int(m[1]), int(m[2])
    with db.connect() as c:
        if not c.execute("SELECT 1 FROM bocal WHERE lot_id=? AND numero=?", (lid, numero)).fetchone():
            raise HTTPException(404, f"Bocal B{lid}-{numero} introuvable")
        l = _lot(c, lid)
    return {"lot": l, "bocal": next(b for b in l["bocaux"] if b["numero"] == numero)}


class SortieIn(BaseModel):
    date: Date | None = None


@router.post("/bocaux/{bid}/sortie")
def sortir(bid: int, body: SortieIn, bg: BackgroundTasks) -> dict:
    d = body.date or date.today()
    if d > date.today():
        raise HTTPException(422, "La date de sortie est dans le futur")
    with db.connect() as c:
        n = c.execute("UPDATE bocal SET sortie_le=?, sortie_saisie=? WHERE id=? AND sortie_le IS NULL",
                      (d.isoformat(), datetime.now().isoformat(timespec="seconds"), bid)).rowcount
        b = c.execute("SELECT * FROM bocal WHERE id=?", (bid,)).fetchone()
        if not b:
            raise HTTPException(404, "Bocal introuvable")
        if not n:
            raise HTTPException(409, "Ce bocal est déjà sorti")
        reste = _lot(c, b["lot_id"])["reste"]
    bg.add_task(alertes.publier)
    return {"id": bid, "sortie_le": d.isoformat(), "reste": reste}


@router.delete("/bocaux/{bid}/sortie")
def annuler_sortie(bid: int, bg: BackgroundTasks) -> dict:
    with db.connect() as c:
        if not c.execute("UPDATE bocal SET sortie_le=NULL, sortie_saisie=NULL WHERE id=?", (bid,)).rowcount:
            raise HTTPException(404, "Bocal introuvable")
    bg.add_task(alertes.publier)
    return {"id": bid, "sortie_le": None}


@router.get("/sorties")
def sorties() -> list[dict]:
    with db.connect() as c:
        return [{**dict(r), "code": f"B{r['lot_id']}-{r['numero']}"} for r in c.execute("""
            SELECT b.id, b.lot_id, b.numero, b.sortie_le, p.nom AS produit_nom, l.detail FROM bocal b
            JOIN lot l ON l.id = b.lot_id JOIN produit p ON p.id = l.produit_id
            WHERE b.sortie_le IS NOT NULL ORDER BY b.sortie_le DESC, b.sortie_saisie DESC LIMIT 200""")]


# ---------- étiquettes ----------

def contenu_qr(reg: dict, base: str, code: str) -> str:
    if not base:
        return code
    if reg["qr_contenu"] == "app":
        return f"homeassistant://navigate/{urlsplit(base).path.strip('/')}?bocal={code}"
    return f"{base}{'&' if '?' in base else '?'}bocal={code}"


def _attente(c) -> list[int]:
    return [r[0] for r in c.execute("SELECT id FROM bocal WHERE etiquette=0 AND sortie_le IS NULL ORDER BY lot_id, numero")]


@router.get("/etiquettes/attente")
def etiquettes_attente() -> dict:
    with db.connect() as c:
        return {"bocaux": _attente(c)}


@router.get("/etiquettes.pdf")
def etiquettes_pdf(base: str = "", lot: int | None = None, bocal: int | None = None) -> Response:
    """Étiquettes d'un bocal, des bocaux en cave d'un lot, ou de tous ceux qui n'en ont pas encore."""
    with db.connect() as c:
        reg = reglages(c)
        if bocal:
            ids = [bocal]
        elif lot:
            ids = [b["id"] for b in _lot(c, lot)["bocaux"] if not b["sortie_le"]]
        else:
            ids = _attente(c)
        lots: dict[int, dict] = {}
        items = []
        base = (reg["url_base"] or base).strip()
        if not base.startswith(("http://", "https://")):
            base = ""
        for i in ids:
            b = c.execute("SELECT * FROM bocal WHERE id=?", (i,)).fetchone()
            if not b:
                raise HTTPException(404, "Bocal introuvable")
            l = lots.get(b["lot_id"]) or _lot(c, b["lot_id"])
            lots[b["lot_id"]] = l
            code = f"{l['code']}-{b['numero']}"
            items.append({**{k: l[k] for k in ("produit_nom", "detail", "fab_texte", "date_precision", "limite")},
                          "code": code, "qr": contenu_qr(reg, base, code)})
    if not items:
        raise HTTPException(404, "Aucune étiquette à imprimer")
    data = etiquettes.pdf(items, float(reg["etiquette_largeur_mm"]), float(reg["etiquette_hauteur_mm"]), reg["etiquette_planche"] == "1")
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": 'inline; filename="etiquettes-bocaux.pdf"'})


class ImprimeesIn(BaseModel):
    bocaux: list[int] = Field(max_length=5000)


@router.post("/etiquettes/imprimees")
def etiquettes_imprimees(body: ImprimeesIn) -> dict:
    with db.connect() as c:
        c.executemany("UPDATE bocal SET etiquette=1 WHERE id=?", [(i,) for i in body.bocaux])
        return {"bocaux": _attente(c)}


# ---------- réglages ----------

class ReglagesIn(BaseModel):
    alerte_jours: int = Field(ge=1, le=365)
    rappel_heure: int = Field(ge=0, le=23)
    notification_service: str = Field(default="", pattern=r"^(notify\.[a-z0-9_]+)?$")
    etiquette_largeur_mm: float = Field(ge=20, le=150)
    etiquette_hauteur_mm: float = Field(ge=12, le=150)
    etiquette_planche: bool
    qr_contenu: str = Field(pattern="^(lien|app)$")
    url_base: str = Field(default="", max_length=300, pattern=r"^(https?://\S+)?$")


@router.get("/reglages")
def get_reglages() -> dict:
    with db.connect() as c:
        return reglages(c)


@router.put("/reglages")
def put_reglages(body: ReglagesIn, bg: BackgroundTasks) -> dict:
    with db.connect() as c:
        for k, v in body.model_dump().items():
            v = str(int(v)) if isinstance(v, bool) else f"{v:g}" if isinstance(v, float) else str(v)
            c.execute("INSERT INTO reglage VALUES (?,?) ON CONFLICT (cle) DO UPDATE SET valeur=excluded.valeur", (k, v))
        out = reglages(c)
    bg.add_task(alertes.publier)
    return out


@router.get("/ha/notify")
def ha_notify() -> list[str]:
    try:
        return ha.services_notify()
    except Exception:
        return []
