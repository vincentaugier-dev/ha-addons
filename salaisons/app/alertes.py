"""Relevés de la cave et alertes.

À chaque collecte :
1. on lit l'historique des capteurs de température et d'hygrométrie de la cave (Réglages → Alertes)
   et on le range par tranches de 10 minutes dans la table climat ;
2. on évalue les conditions d'alerte ; une alerte s'ouvre quand sa condition apparaît (notification
   Home Assistant à ce moment-là) et se ferme d'elle-même quand la condition disparaît.
"""
import logging
from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException

from . import db, ha

log = logging.getLogger("salaisons.alertes")
router = APIRouter(prefix="/api")

NIVEAUX = {"info": 0, "attention": 1, "alerte": 2}


def _reg(c) -> dict:
    from .suivi import reglages
    return reglages(c)


def _f(v, defaut=None):
    try:
        return float(v)
    except (TypeError, ValueError):
        return defaut


# ---------- relevés de la cave ----------

def _tranche(ts: str) -> str:
    d = datetime.fromisoformat(ts)
    return d.replace(minute=d.minute - d.minute % 10, second=0, microsecond=0).isoformat(timespec="seconds")


def collecter_climat(c) -> int:
    reg = _reg(c)
    n = 0
    for col, ent in (("temperature", reg["capteur_temperature"]), ("humidite", reg["capteur_humidite"])):
        if not ent:
            continue
        der = c.execute(f"SELECT MAX(horodatage) FROM climat WHERE {col} IS NOT NULL").fetchone()[0]
        depuis = der or (datetime.now() - timedelta(days=10)).isoformat(timespec="seconds")
        try:
            hist = ha.historique(ent, depuis)
        except Exception as e:
            log.warning("Capteur %s illisible : %s", ent, e)
            continue
        for ts, v in hist:
            c.execute(f"""INSERT INTO climat (horodatage, {col}) VALUES (?, ?)
                          ON CONFLICT (horodatage) DO UPDATE SET {col}=excluded.{col}""", (_tranche(ts), v))
            n += 1
    return n


def climat(c, debut: str, fin: str | None) -> list[dict]:
    """Moyennes horaires entre deux dates (fin None : maintenant)."""
    return [dict(r) for r in c.execute("""
        SELECT substr(horodatage, 1, 13) || ':00:00' AS h, ROUND(AVG(temperature), 2) AS t, ROUND(AVG(humidite), 1) AS hr
        FROM climat WHERE horodatage >= ? AND horodatage <= ? GROUP BY substr(horodatage, 1, 13) ORDER BY h""",
        (debut, fin or "9999"))]


def consignes(reg: dict, lot: dict) -> tuple[float | None, float | None]:
    """Consignes de sèche de la recette du lot, sinon consignes générales de la cave."""
    return (lot.get("seche_temp_c") if lot.get("seche_temp_c") is not None else _f(reg["consigne_temperature"]),
            lot.get("seche_hr_pct") if lot.get("seche_hr_pct") is not None else _f(reg["consigne_humidite"]))


def bilan_climat(c, reg: dict, lot: dict) -> dict | None:
    """Conditions de cave pendant la sèche du lot : moyennes et part du temps dans la consigne."""
    seche = [p for p in lot["phases"] if p["type"] == "seche"]
    if not seche:
        return None
    debut, fin = seche[0]["debut"][:10], seche[-1]["fin"]
    pts = climat(c, debut, fin[:10] + "T23:59:59" if fin else None)
    if not pts:
        return None
    if "seche_temp_c" not in lot:
        lot.update(dict(c.execute("SELECT seche_temp_c, seche_hr_pct FROM recette WHERE id=?", (lot["recette_id"],)).fetchone()))
    ct, ch = consignes(reg, lot)
    et, eh = _f(reg["alerte_ecart_temperature"], 2), _f(reg["alerte_ecart_humidite"], 5)
    ts = [p["t"] for p in pts if p["t"] is not None]
    hs = [p["hr"] for p in pts if p["hr"] is not None]
    dans = []
    for p in pts:
        ok = True
        if ct is not None and p["t"] is not None and abs(p["t"] - ct) > et:
            ok = False
        if ch is not None and p["hr"] is not None and abs(p["hr"] - ch) > eh:
            ok = False
        dans.append(ok)
    part = round(sum(dans) / len(dans) * 100) if (ct is not None or ch is not None) else None
    # Sèche en cours : même calcul sur les dernières 24 h et 7 jours (jusqu'au dernier relevé)
    recent = {}
    if part is not None and not fin:
        dernier = datetime.fromisoformat(pts[-1]["h"])
        for cle, heures in (("part_consigne_24h", 24), ("part_consigne_7j", 168)):
            seuil = (dernier - timedelta(hours=heures)).isoformat()
            sel = [ok for p, ok in zip(pts, dans) if p["h"] > seuil]
            recent[cle] = round(sum(sel) / len(sel) * 100) if sel else None
    return {"heures": len(pts), "temp_moy": round(sum(ts) / len(ts), 1) if ts else None,
            "temp_min": min(ts) if ts else None, "temp_max": max(ts) if ts else None,
            "hr_moy": round(sum(hs) / len(hs), 1) if hs else None, "hr_min": min(hs) if hs else None,
            "hr_max": max(hs) if hs else None, "consigne_temp": ct, "consigne_hr": ch, "part_consigne": part,
            "indicateur": None if part is None else "bon" if part >= 90 else "moyen" if part >= 70 else "mauvais", **recent}


# ---------- évaluation ----------

def _d(iso: str) -> str:
    y, m, d = iso[:10].split("-")
    return f"{d}/{m}"


def conditions(c) -> list[dict]:
    from .api import _lot
    reg = _reg(c)
    vmax, vmin = _f(reg["alerte_vitesse_max"]), _f(reg["alerte_vitesse_min"])
    et, eh = _f(reg["alerte_ecart_temperature"], 2), _f(reg["alerte_ecart_humidite"], 5)
    duree = _f(reg["alerte_duree_hors_consigne"], 60)
    muette = _f(reg["alerte_cellule_muette_h"], 3)
    out = []
    now = datetime.now()
    hors_t, hors_h = [], []
    debut_clim = (now - timedelta(minutes=duree)).isoformat(timespec="seconds")
    recents = [dict(r) for r in c.execute("SELECT * FROM climat WHERE horodatage >= ?", (debut_clim,))]
    for (lid,) in c.execute("SELECT id FROM lot WHERE statut != 'termine'").fetchall():
        lot = _lot(c, lid)
        r = c.execute("SELECT seche_temp_c, seche_hr_pct FROM recette WHERE id=?", (lot["recette_id"],)).fetchone()
        lot.update(dict(r))
        cur, code = lot["phase_courante"], lot["code"]
        if not cur:
            continue
        nom = f"{code} ({lot['recette_nom']})"
        if cur["fin_prevue"] and cur["fin_prevue"][:10] <= date.today().isoformat():
            out.append({"cle": f"etape:{cur['id']}", "type": "etape", "niveau": "info", "lot_id": lid,
                        "message": f"{nom} : fin prévue de l'étape « {cur['libelle']} » le {_d(cur['fin_prevue'])}, à passer à l'étape suivante"})
        if cur["type"] != "seche":
            continue
        ps = [p["perte_pct"] for p in lot["pieces"] if p["perte_pct"] is not None and not p["sortie_le"]]
        perte = sum(ps) / len(ps) if ps else None
        if perte is not None and perte >= lot["objectif_perte_pct"]:
            out.append({"cle": f"objectif:{lid}", "type": "objectif", "niveau": "info", "lot_id": lid,
                        "message": f"{nom} : objectif de perte atteint ({perte:.1f} % pour {lot['objectif_perte_pct']:g} %), sèche terminée".replace(".", ",")})
        v = lot.get("vitesse_pct_j")
        if v is not None and vmax and v > vmax:
            out.append({"cle": f"rapide:{lid}", "type": "rapide", "niveau": "alerte", "lot_id": lid,
                        "message": f"{nom} : sèche trop rapide, {v:.2f} %/j sur 7 jours (seuil {vmax:g} %/j), risque de croûtage".replace(".", ",")})
        jours_seche = (date.today() - date.fromisoformat(cur["debut"][:10])).days
        if v is not None and vmin and v < vmin and jours_seche >= 3 and (perte is None or perte < lot["objectif_perte_pct"]):
            out.append({"cle": f"stagnation:{lid}", "type": "stagnation", "niveau": "attention", "lot_id": lid,
                        "message": f"{nom} : la perte stagne, {v:.2f} %/j sur 7 jours (seuil {vmin:g} %/j)".replace(".", ",")})
        ct, ch = consignes(reg, lot)
        if recents and len(recents) >= max(1, duree // 10 - 1):
            ts = [x["temperature"] for x in recents if x["temperature"] is not None]
            hs = [x["humidite"] for x in recents if x["humidite"] is not None]
            if ct is not None and ts and all(abs(t - ct) > et for t in ts):
                hors_t.append((code, ct, ts[-1]))
            if ch is not None and hs and all(abs(h - ch) > eh for h in hs):
                hors_h.append((code, ch, hs[-1]))
    if hors_t:
        out.append({"cle": "temperature", "type": "temperature", "niveau": "alerte", "lot_id": None,
                    "message": f"Cave : température {hors_t[0][2]:.1f} °C hors consigne depuis plus de {duree:g} min (".replace(".", ",")
                    + ", ".join(f"{c_} : {v:g} °C ± {et:g}" for c_, v, _ in hors_t) + ")"})
    if hors_h:
        out.append({"cle": "humidite", "type": "humidite", "niveau": "alerte", "lot_id": None,
                    "message": f"Cave : hygrométrie {hors_h[0][2]:.0f} % hors consigne depuis plus de {duree:g} min ("
                    + ", ".join(f"{c_} : {v:g} % ± {eh:g}" for c_, v, _ in hors_h) + ")"})
    if ha.disponible() and muette:
        from .collecte import _actives
        limite = (now - timedelta(hours=muette)).isoformat(timespec="seconds")
        for p in _actives(c):
            der = p["derniere"] or p["cellule_depuis"]
            if der and der < limite:
                out.append({"cle": f"cellule:{p['cellule']}", "type": "cellule", "niveau": "attention", "lot_id": None,
                            "message": f"Cellule {p['cellule']} ({p['lot']} #{p['numero']}) : aucune mesure depuis plus de {muette:g} h"})
    return out


def notifier(c, a: dict) -> None:
    reg = _reg(c)
    titre = "Salaisons" + (" — alerte" if a["niveau"] == "alerte" else "")
    try:
        ha.service("persistent_notification", "create",
                   {"title": titre, "message": a["message"], "notification_id": f"salaisons_{a['cle'].replace(':', '_')}"})
        cible = (reg["notification_service"] or "").strip()
        if cible and NIVEAUX[a["niveau"]] >= NIVEAUX.get(reg["notification_niveau"], 0):
            dom, _, nom = cible.partition(".")
            ha.service(dom if nom else "notify", nom or dom, {"title": titre, "message": a["message"]})
    except Exception as e:
        log.warning("Notification impossible : %s", e)


def evaluer(c) -> dict:
    now = datetime.now().isoformat(timespec="seconds")
    actuelles = {a["cle"]: a for a in conditions(c)}
    actives = {r["cle"]: dict(r) for r in c.execute("SELECT * FROM alerte WHERE fin IS NULL")}
    nouvelles = 0
    for cle, a in actuelles.items():
        if cle in actives:
            c.execute("UPDATE alerte SET message=? WHERE id=?", (a["message"], actives[cle]["id"]))
            continue
        c.execute("INSERT INTO alerte (cle, type, niveau, lot_id, message, debut) VALUES (?,?,?,?,?,?)",
                  (cle, a["type"], a["niveau"], a["lot_id"], a["message"], now))
        notifier(c, a)
        nouvelles += 1
    for cle, a in actives.items():
        if cle not in actuelles:
            c.execute("UPDATE alerte SET fin=? WHERE id=?", (now, a["id"]))
            try:
                ha.service("persistent_notification", "dismiss", {"notification_id": f"salaisons_{cle.replace(':', '_')}"})
            except Exception:
                pass
    return {"actives": len(actuelles), "nouvelles": nouvelles}


def tour(c) -> None:
    """Appelé à chaque collecte."""
    try:
        collecter_climat(c)
    except Exception:
        log.exception("Relevé de la cave")
    try:
        evaluer(c)
    except Exception:
        log.exception("Évaluation des alertes")


# ---------- API ----------

@router.get("/alertes")
def list_alertes(toutes: bool = False) -> list[dict]:
    with db.connect() as c:
        q = "SELECT a.*, l.code AS lot_code FROM alerte a LEFT JOIN lot l ON l.id = a.lot_id"
        q += "" if toutes else " WHERE a.fin IS NULL"
        return [dict(r) for r in c.execute(q + " ORDER BY a.fin IS NOT NULL, a.debut DESC LIMIT 200")]


@router.post("/alertes/evaluer")
def evaluer_maintenant() -> dict:
    with db.connect() as c:
        collecter_climat(c)
        return evaluer(c)


@router.put("/alertes/{aid}/vue")
def marquer_vue(aid: int) -> dict:
    with db.connect() as c:
        if not c.execute("UPDATE alerte SET vue=1 WHERE id=?", (aid,)).rowcount:
            raise HTTPException(404)
        return {"id": aid, "vue": True}


@router.get("/ha/capteurs")
def ha_capteurs() -> dict:
    try:
        return ha.capteurs()
    except Exception as e:
        log.warning("Liste des capteurs HA : %s", e)
        return {"temperature": [], "humidite": [], "notify": []}


@router.delete("/climat")
def effacer_climat(colonne: str = "toutes") -> dict:
    """Efface les relevés de cave (ex. mauvais capteur choisi), puis relit l'historique du capteur réglé (10 jours)."""
    cols = {"temperature": ["temperature"], "humidite": ["humidite"], "toutes": ["temperature", "humidite"]}.get(colonne)
    if not cols:
        raise HTTPException(422, "colonne : temperature, humidite ou toutes")
    with db.connect() as c:
        for col in cols:
            c.execute(f"UPDATE climat SET {col} = NULL")
        n = c.execute("DELETE FROM climat WHERE temperature IS NULL AND humidite IS NULL").rowcount
        relus = collecter_climat(c)
        return {"effaces": n, "relus": relus}


@router.get("/climat")
def get_climat(debut: str, fin: str | None = None) -> list[dict]:
    with db.connect() as c:
        return climat(c, debut, fin)


@router.get("/lots/{lid}/climat")
def lot_climat(lid: int) -> dict:
    from .api import _lot
    with db.connect() as c:
        lot = _lot(c, lid)
        r = c.execute("SELECT seche_temp_c, seche_hr_pct FROM recette WHERE id=?", (lot["recette_id"],)).fetchone()
        lot.update(dict(r))
        reg = _reg(c)
        ct, ch = consignes(reg, lot)
        fin = lot["termine_le"][:10] + "T23:59:59" if lot["termine_le"] else None
        return {"points": climat(c, lot["cree_le"][:10], fin), "consigne_temp": ct, "consigne_hr": ch,
                "ecart_temp": _f(reg["alerte_ecart_temperature"], 2), "ecart_hr": _f(reg["alerte_ecart_humidite"], 5),
                "bilan": bilan_climat(c, reg, lot), "debut": lot["cree_le"][:10]}
