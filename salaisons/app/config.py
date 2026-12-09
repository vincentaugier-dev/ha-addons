"""Options de l'app (onglet Configuration dans Home Assistant), lues dans /data/options.json."""
import json

from . import db

DEFAUT_CELLULES = [f"sensor.sechoir_salaisons_cellule_{n}_poids" for n in range(1, 5)]


def options() -> dict:
    try:
        o = json.loads((db.DATA_DIR / "options.json").read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        o = {}
    cel = list(o.get("cellules") or DEFAUT_CELLULES)
    cel += [""] * (4 - len(cel))
    return {
        "cellules": [c.strip() for c in cel[:4]],
        "intervalle_collecte": int(o.get("intervalle_collecte") or 120),
    }


def entite_cellule(n: int) -> str:
    return options()["cellules"][n - 1] if 1 <= n <= 4 else ""
