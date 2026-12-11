"""Collecte des poids des cellules de charge depuis Home Assistant.

Toutes les `intervalle_collecte` secondes : pour chaque pièce affectée à une cellule (lot en cours),
on lit l'historique de l'entité de la cellule depuis la dernière mesure enregistrée (ou depuis
l'affectation). Grâce à l'historique du recorder, une coupure de l'app ne fait pas perdre de mesures
(dans la limite de conservation du recorder, 10 jours par défaut).

On publie ensuite, pour chaque cellule, une entité sensor.salaisons_cellule_<n> (perte en %, nom de
la pièce, poids…) que l'écran du séchoir et les automatisations peuvent lire.
"""
import asyncio
import logging
import unicodedata

from . import alertes, config, db, ha

log = logging.getLogger("salaisons.collecte")


def ascii16(s: str) -> str:
    """Nom lisible sur un écran HD44780 (ASCII uniquement)."""
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


def _actives(c) -> list[dict]:
    return [dict(r) for r in c.execute("""
        SELECT pi.id, pi.numero, pi.cellule, pi.cellule_depuis, pi.poids_depart_g,
               l.code AS lot, r.nom AS recette, r.objectif_perte_pct,
               (SELECT MAX(horodatage) FROM mesure m WHERE m.piece_id = pi.id) AS derniere
        FROM piece pi JOIN lot l ON l.id = pi.lot_id JOIN recette r ON r.id = l.recette_id
        WHERE pi.cellule IS NOT NULL AND l.statut != 'termine'""")]


def valeur_plausible(g: float, depart: float) -> bool:
    return 0 < g <= depart * 1.5 + 100


def collecter() -> dict:
    if not ha.disponible():
        return {"ha": False, "nouvelles": 0}
    total = 0
    with db.connect() as c:
        for p in _actives(c):
            ent = config.entite_cellule(p["cellule"])
            depuis = max(p["cellule_depuis"] or "", p["derniere"] or "")
            try:
                hist = ha.historique(ent, depuis)
            except Exception as e:  # réseau, entité absente…
                log.warning("Cellule %s (%s) : lecture impossible : %s", p["cellule"], ent, e)
                continue
            lignes = [(p["id"], ts, g, p["cellule"]) for ts, g in hist
                      if ts > depuis and valeur_plausible(g, p["poids_depart_g"])]
            c.executemany("INSERT OR IGNORE INTO mesure (piece_id, horodatage, poids_g, cellule) VALUES (?,?,?,?)", lignes)
            total += len(lignes)
        publier(c)
        alertes.tour(c)
    if total:
        log.info("%d mesure(s) de cellule enregistrée(s)", total)
    return {"ha": True, "nouvelles": total}


def publier(c) -> None:
    actives = {p["cellule"]: p for p in _actives(c)}
    for n in range(1, 5):
        p = actives.get(n)
        attrs = {"friendly_name": f"Salaisons cellule {n}", "unit_of_measurement": "%", "icon": "mdi:scale-balance",
                 "state_class": "measurement", "entite_poids": config.entite_cellule(n)}
        if not p:
            state, attrs["nom"] = "unknown", ""
        else:
            m = c.execute("SELECT poids_g, horodatage FROM mesure WHERE piece_id=? ORDER BY horodatage DESC LIMIT 1",
                          (p["id"],)).fetchone()
            perte = round((1 - m["poids_g"] / p["poids_depart_g"]) * 100, 1) if m else None
            state = perte if perte is not None else "unknown"
            attrs.update({
                "nom": ascii16(f"{p['recette']} #{p['numero']}"), "lot": p["lot"], "piece": p["numero"],
                "depart_g": p["poids_depart_g"], "poids_g": m["poids_g"] if m else None,
                "mesure_le": m["horodatage"] if m else None, "objectif_pct": p["objectif_perte_pct"],
                "cible_g": round(p["poids_depart_g"] * (1 - p["objectif_perte_pct"] / 100)),
                "objectif_atteint": perte is not None and perte >= p["objectif_perte_pct"],
            })
        try:
            ha.publier(f"sensor.salaisons_cellule_{n}", state, attrs)
        except Exception as e:
            log.warning("Publication de sensor.salaisons_cellule_%d impossible : %s", n, e)


async def boucle() -> None:
    await asyncio.sleep(5)
    while True:
        try:
            await asyncio.to_thread(collecter)
        except Exception:
            log.exception("Erreur de collecte")
        await asyncio.sleep(max(30, config.options()["intervalle_collecte"]))
