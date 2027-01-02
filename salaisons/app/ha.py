"""Accès à l'API de Home Assistant via le Supervisor (homeassistant_api: true).

Hors Home Assistant (développement), SUPERVISOR_TOKEN est absent : toutes les fonctions
renvoient des valeurs vides et la collecte ne fait rien.
"""
import json
import logging
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

log = logging.getLogger("salaisons.ha")
BASE = os.environ.get("HA_API_URL", "http://supervisor/core/api")
INVALIDES = {"unknown", "unavailable", "", "None"}


def disponible() -> bool:
    return bool(os.environ.get("SUPERVISOR_TOKEN"))


def _req(method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(
        BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Bearer {os.environ['SUPERVISOR_TOKEN']}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read() or b"null")


def local_naif(iso_utc: str) -> str:
    """Horodatage HA (UTC, avec fuseau) -> heure locale sans fuseau, comme le reste de la base."""
    d = datetime.fromisoformat(iso_utc.replace("Z", "+00:00"))
    return d.astimezone().replace(tzinfo=None).isoformat(timespec="seconds")


def vers_utc(local_iso: str) -> str:
    return datetime.fromisoformat(local_iso).astimezone().astimezone(timezone.utc).isoformat(timespec="seconds")


def historique(entity_id: str, depuis_local: str) -> list[tuple[str, float]]:
    """Valeurs numériques d'une entité depuis une date (heure locale), via le recorder de HA."""
    if not disponible() or not entity_id:
        return []
    # end_time explicite : sans lui, HA ne renvoie qu'un jour à partir du début, et une coupure
    # de plus de 24 h bloquait la collecte sur cette journée vide.
    fin = datetime.now(timezone.utc).isoformat(timespec="seconds")
    path = (f"/history/period/{urllib.parse.quote(vers_utc(depuis_local))}"
            f"?filter_entity_id={urllib.parse.quote(entity_id)}&end_time={urllib.parse.quote(fin)}"
            f"&minimal_response&no_attributes")
    data = _req("GET", path) or [[]]
    out = []
    for s in (data[0] if data else []):
        try:
            v = float(s["state"])
        except (KeyError, TypeError, ValueError):
            continue
        out.append((local_naif(s.get("last_changed") or s["last_updated"]), v))
    return out


def etat(entity_id: str) -> dict | None:
    if not disponible() or not entity_id:
        return None
    try:
        return _req("GET", f"/states/{urllib.parse.quote(entity_id)}")
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def publier(entity_id: str, state, attributes: dict) -> None:
    if disponible():
        _req("POST", f"/states/{entity_id}", {"state": state, "attributes": attributes})


def service(domaine: str, nom: str, data: dict) -> None:
    """Appel d'un service HA (notification persistante, notify.mobile_app_…)."""
    if disponible():
        _req("POST", f"/services/{urllib.parse.quote(domaine)}/{urllib.parse.quote(nom)}", data)


def capteurs() -> dict:
    """Capteurs de température / d'humidité et services de notification proposés dans les réglages."""
    if not disponible():
        return {"temperature": [], "humidite": [], "notify": []}
    out = {"temperature": [], "humidite": [], "notify": []}
    for s in _req("GET", "/states") or []:
        eid, att = s.get("entity_id", ""), s.get("attributes") or {}
        cls = att.get("device_class")
        if eid.startswith("sensor.") and cls in ("temperature", "humidity"):
            out["temperature" if cls == "temperature" else "humidite"].append(
                {"id": eid, "nom": att.get("friendly_name") or eid, "etat": s.get("state"), "unite": att.get("unit_of_measurement")})
    for d in _req("GET", "/services") or []:
        if d.get("domain") == "notify":
            out["notify"] = sorted(f"notify.{n}" for n in (d.get("services") or {}))
    return out
