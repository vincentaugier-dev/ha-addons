"""Application FastAPI servie via Ingress.

Ingress : HA proxifie sous /api/hassio_ingress/<token>/ et transmet le préfixe dans X-Ingress-Path.
Le front utilise des URL relatives ; le préfixe est injecté dans <base href>.
"""
import asyncio
import logging
import os
from contextlib import asynccontextmanager
from html import escape
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from . import alertes, db
from .api import router

log = logging.getLogger("fermentation")
STATIC = Path(__file__).parent / "static"
VERSION = os.environ.get("ADDON_VERSION", "dev")


@asynccontextmanager
async def lifespan(_: FastAPI):
    schema = db.migrate()
    log.info("Fermentation %s démarré, schéma v%d", VERSION, schema)
    tache = asyncio.create_task(alertes.boucle())
    yield
    tache.cancel()


app = FastAPI(title="Fermentation", lifespan=lifespan, docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=STATIC), name="static")
app.include_router(router)


@app.get("/api/health")
def health() -> dict:
    with db.connect() as c:
        return {"status": "ok", "version": VERSION, "schema": c.execute("PRAGMA user_version").fetchone()[0]}


@app.get("/", response_class=HTMLResponse)
def index(request: Request) -> str:
    base = request.headers.get("X-Ingress-Path", "").rstrip("/") + "/"
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    return html.replace("{{BASE}}", escape(base)).replace("{{VERSION}}", VERSION)
