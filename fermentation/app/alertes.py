"""Entités Home Assistant et rappel des bocaux à manger.

Toutes les 10 minutes, et après chaque modification, trois entités sont publiées. Une fois par jour, à partir de
l'heure réglée, une seule notification regroupe les bocaux si un lot est devenu « à manger bientôt » ou
« date dépassée » depuis le dernier rappel. Un même lot est donc signalé au plus deux fois.
"""
import asyncio
import logging
from datetime import datetime

from . import db, ha
from .dates import jjmmaaaa

log = logging.getLogger("fermentation.alertes")
NIVEAU = {"inconnu": 0, "ok": 0, "bientot": 1, "depasse": 2}


def _pluriel(n: int) -> str:
    return f"{n} bocal" if n == 1 else f"{n} bocaux"


def _liste(lots: list[dict]) -> str:
    lignes = [f"- {l['nom']} : {l['reste']} (avant le {jjmmaaaa(l['limite'])})" for l in lots[:15]]
    if len(lots) > 15:
        lignes.append(f"- et {len(lots) - 15} autre{'s' if len(lots) > 16 else ''} lot{'s' if len(lots) > 16 else ''}")
    return "\n".join(lignes)


def publier() -> None:
    """Met à jour les entités HA ; une panne de HA ne doit jamais faire échouer une sortie de bocal."""
    if not ha.disponible():
        return
    from .api import lots_en_stock
    try:
        with db.connect() as c:
            lots = lots_en_stock(c)
        for suffixe, nom, icone, statuts in (
                ("en_stock", "Bocaux en stock", "mdi:chili-medium", None),
                ("a_manger", "Bocaux à manger bientôt", "mdi:silverware-fork-knife", ("bientot",)),
                ("date_depassee", "Bocaux à date dépassée", "mdi:alert-circle-outline", ("depasse",))):
            sel = [l for l in lots if statuts is None or l["statut"] in statuts]
            att = {"friendly_name": nom, "icon": icone, "unit_of_measurement": "bocaux", "state_class": "measurement"}
            if statuts:
                att["bocaux"] = [{"nom": l["nom"], "lot": l["code"], "reste": l["reste"], "limite": l["limite"]} for l in sel[:30]]
            ha.publier(f"sensor.fermentation_bocaux_{suffixe}", sum(l["reste"] for l in sel), att)
    except Exception as e:
        log.warning("Publication des entités impossible : %s", e)


def rappel(maintenant: datetime | None = None) -> bool:
    """Rappel quotidien ; renvoie True si une notification est partie."""
    from .api import lots_en_stock, reglages
    now = maintenant or datetime.now()
    jour = now.date().isoformat()
    with db.connect() as c:
        reg = reglages(c)
        if now.hour < int(reg["rappel_heure"]) or reg["dernier_rappel"] == jour:
            return False
        c.execute("INSERT INTO reglage VALUES ('dernier_rappel', ?) ON CONFLICT (cle) DO UPDATE SET valeur=excluded.valeur", (jour,))
        lots = lots_en_stock(c)
        nouveaux = [l for l in lots if NIVEAU[l["statut"]] > l["notifie"]]
        # une date repoussée remet le compteur du lot en arrière, pour qu'il soit signalé de nouveau le moment venu
        for l in lots:
            if NIVEAU[l["statut"]] < l["notifie"]:
                c.execute("UPDATE lot SET notifie=? WHERE id=?", (NIVEAU[l["statut"]], l["id"]))
    if not nouveaux:
        return False
    bientot = [l for l in lots if l["statut"] == "bientot"]
    depasses = [l for l in lots if l["statut"] == "depasse"]
    blocs = []
    if bientot:
        blocs.append(f"{_pluriel(sum(l['reste'] for l in bientot))} à manger dans les {reg['alerte_jours']} jours :\n{_liste(bientot)}")
    if depasses:
        blocs.append(f"{_pluriel(sum(l['reste'] for l in depasses))} à date dépassée, à vérifier :\n{_liste(depasses)}")
    data = {"title": "Fermentation", "message": "\n\n".join(blocs)}
    try:
        ha.service("persistent_notification", "create", {**data, "notification_id": "fermentation_a_manger"})
        if reg["notification_service"]:
            domaine, _, nom = reg["notification_service"].partition(".")
            ha.service(domaine, nom, data)
    except Exception as e:
        log.warning("Notification impossible, nouvel essai demain : %s", e)
        return False
    with db.connect() as c:
        for l in nouveaux:
            c.execute("UPDATE lot SET notifie=? WHERE id=?", (NIVEAU[l["statut"]], l["id"]))
    return True


def tour() -> None:
    publier()
    if ha.disponible():
        rappel()


async def boucle() -> None:
    await asyncio.sleep(5)
    while True:
        try:
            await asyncio.to_thread(tour)
        except Exception:
            log.exception("Rappel des bocaux")
        await asyncio.sleep(600)
