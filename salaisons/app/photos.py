"""Stockage des photos dans /data/photos.

Chaque image reçue est décodée puis réencodée en JPEG : on borne la taille et on supprime
toutes les métadonnées (EXIF, position GPS). Deux fichiers : <id>.jpg (1600 px) et <id>_m.jpg (640 px).
"""
import io
import re
import uuid
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from . import db

MAX_BYTES = 15 * 1024 * 1024
FULL, THUMB = 1600, 640
NAME_RE = re.compile(r"^[0-9a-f]{32}(_m)?\.jpg$")

Image.MAX_IMAGE_PIXELS = 60_000_000   # garde-fou contre les images piégées (bombes de décompression)


def folder() -> Path:
    p = db.DATA_DIR / "photos"
    p.mkdir(parents=True, exist_ok=True)
    return p


class PhotoError(ValueError):
    pass


def save(data: bytes) -> str:
    if not data:
        raise PhotoError("Fichier vide")
    if len(data) > MAX_BYTES:
        raise PhotoError("Image trop lourde (15 Mo max)")
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise PhotoError("Format d'image non reconnu (JPEG, PNG ou WebP)")
    im = ImageOps.exif_transpose(im).convert("RGB")
    pid = uuid.uuid4().hex
    for size, suffix in ((FULL, ""), (THUMB, "_m")):
        cp = im.copy()
        cp.thumbnail((size, size), Image.LANCZOS)
        cp.save(folder() / f"{pid}{suffix}.jpg", "JPEG", quality=85, optimize=True, progressive=True)
    return pid


def delete(pid: str | None) -> None:
    if not pid:
        return
    for suffix in ("", "_m"):
        (folder() / f"{pid}{suffix}.jpg").unlink(missing_ok=True)


def file(name: str) -> Path | None:
    if not NAME_RE.match(name):
        return None
    p = folder() / name
    return p if p.is_file() else None


def urls(pid: str | None) -> dict | None:
    return {"full": f"api/photos/{pid}.jpg", "thumb": f"api/photos/{pid}_m.jpg"} if pid else None
