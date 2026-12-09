"""Point d'entrée de l'add-on : lit les options HA, active le mode dev si demandé, lance uvicorn."""
import json
import logging
import os
import sys
from pathlib import Path

import uvicorn

OPTIONS_FILE = Path("/data/options.json")
DEV_CODE_DIR = Path("/share/salaisons-dev")


def load_options() -> dict:
    try:
        return json.loads(OPTIONS_FILE.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def main() -> None:
    opts = load_options()
    level = opts.get("log_level", "info")
    logging.basicConfig(level=level.upper(), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    log = logging.getLogger("salaisons")

    if opts.get("dev_mode") and (DEV_CODE_DIR / "app").is_dir():
        sys.path.insert(0, str(DEV_CODE_DIR))
        log.warning("Mode dev : code chargé depuis %s", DEV_CODE_DIR)

    uvicorn.run("app.main:app", host="0.0.0.0", port=8099, log_level=level, proxy_headers=True)


if __name__ == "__main__":
    main()
