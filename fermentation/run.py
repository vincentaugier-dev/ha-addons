"""Point d'entrée de l'add-on : lit les options HA et lance uvicorn."""
import json
import logging
from pathlib import Path

import uvicorn


def main() -> None:
    try:
        opts = json.loads(Path("/data/options.json").read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        opts = {}
    level = opts.get("log_level", "info")
    logging.basicConfig(level=level.upper(), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    uvicorn.run("app.main:app", host="0.0.0.0", port=8098, log_level=level, proxy_headers=True)


if __name__ == "__main__":
    main()
