"""Accès à l'API de Home Assistant via le Supervisor (homeassistant_api: true).

Hors Home Assistant (développement), SUPERVISOR_TOKEN est absent : rien n'est envoyé.
"""
import json
import os
import urllib.parse
import urllib.request

BASE = os.environ.get("HA_API_URL", "http://supervisor/core/api")


def disponible() -> bool:
    return bool(os.environ.get("SUPERVISOR_TOKEN"))


def _req(method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(
        BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Bearer {os.environ['SUPERVISOR_TOKEN']}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read() or b"null")


def publier(entity_id: str, state, attributes: dict) -> None:
    if disponible():
        _req("POST", f"/states/{entity_id}", {"state": state, "attributes": attributes})


def service(domaine: str, nom: str, data: dict) -> None:
    if disponible():
        _req("POST", f"/services/{urllib.parse.quote(domaine)}/{urllib.parse.quote(nom)}", data)


def services_notify() -> list[str]:
    if not disponible():
        return []
    for d in _req("GET", "/services") or []:
        if d.get("domain") == "notify":
            return sorted(f"notify.{n}" for n in (d.get("services") or {}))
    return []
