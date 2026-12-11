"""Application FastAPI servie via Ingress.

Ingress : HA proxifie sous /api/hassio_ingress/<token>/ et transmet le préfixe dans X-Ingress-Path.
Le front utilise des URL relatives ; le préfixe est injecté dans <base href>.
"""
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

import asyncio

from . import collecte, db
from .api import router
from .etapes import router as router_etapes
from .suivi import router as router_suivi
from .alertes import router as router_alertes

log = logging.getLogger("salaisons")
STATIC = Path(__file__).parent / "static"
VERSION = os.environ.get("ADDON_VERSION", "dev")


@asynccontextmanager
async def lifespan(_: FastAPI):
    schema = db.migrate()
    log.info("Salaisons %s démarré, schéma v%d", VERSION, schema)
    tache = asyncio.create_task(collecte.boucle())
    yield
    tache.cancel()


app = FastAPI(title="Salaisons", lifespan=lifespan, docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=STATIC), name="static")
app.include_router(router)
app.include_router(router_etapes)
app.include_router(router_suivi)
app.include_router(router_alertes)


@app.get("/api/health")
def health() -> dict:
    with db.connect() as conn:
        schema = conn.execute("PRAGMA user_version").fetchone()[0]
    return {"status": "ok", "version": VERSION, "schema": schema}


@app.get("/", response_class=HTMLResponse)
def index(request: Request) -> str:
    base = request.headers.get("X-Ingress-Path", "").rstrip("/") + "/"
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    return html.replace("{{BASE}}", base).replace("{{VERSION}}", VERSION)
