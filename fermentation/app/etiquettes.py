"""Étiquettes PDF avec QR code : une par page (imprimante à rouleau) ou en planche A4."""
import io

import segno
from fpdf import FPDF

from .dates import jjmmaaaa

BORD_X, BORD_Y = 2.0, 1.0   # mm non imprimables des imprimantes à rouleau (Brother QL)


def _t(s: str) -> str:
    """Polices PDF de base : texte ramené en latin-1."""
    for a, b in {"œ": "oe", "Œ": "OE", "’": "'", "–": "-", "—": "-", "…": "..."}.items():
        s = s.replace(a, b)
    return s.encode("latin-1", "replace").decode("latin-1")


def _qr(texte: str) -> io.BytesIO:
    buf = io.BytesIO()
    segno.make(texte, error="m", micro=False).save(buf, kind="png", scale=8, border=0)
    buf.seek(0)
    return buf


def _etiquette(doc: FPDF, x: float, y: float, w: float, h: float, it: dict) -> None:
    x, y, w, h = x + BORD_X, y + BORD_Y, w - 2 * BORD_X, h - 2 * BORD_Y
    cote = min(h, w * 0.42)
    doc.image(_qr(it["qr"]), x=x, y=y + (h - cote) / 2, w=cote, h=cote)
    tx, tw = x + cote + 2.5, w - cote - 2.5
    limite = f"À manger avant le {jjmmaaaa(it['limite'])}" if it["limite"] else "Date limite à vérifier"
    fab = it["fab_texte"]
    fab = f"Fait le {fab}" if it["date_precision"] == "jour" else f"Fait : {fab}"
    k = min(1.8, h / 27)
    lignes = [(it["produit_nom"], "B", 14), (it["detail"], "B", 10), (fab, "", 8.5), (limite, "B", 8.5), (it["code"], "", 9)]
    pose = []
    for texte, style, pt in lignes:
        if not texte:
            continue
        texte, pt = _t(texte), pt * k
        doc.set_font("Helvetica", style, pt)
        while pt > 5 and doc.get_string_width(texte) > tw:
            pt -= 0.25
            doc.set_font("Helvetica", style, pt)
        while len(texte) > 4 and doc.get_string_width(texte) > tw:
            texte = texte[:-4] + "..."
        pose.append((texte, style, pt))
    cy = y + max(0, (h - sum(pt * 0.44 for _, _, pt in pose)) / 2)
    doc.set_text_color(0)
    doc.c_margin = 0
    for texte, style, pt in pose:
        doc.set_font("Helvetica", style, pt)
        doc.set_xy(tx, cy)
        doc.cell(tw, pt * 0.44, texte)
        cy += pt * 0.44


def pdf(items: list[dict], largeur: float, hauteur: float, planche: bool = False) -> bytes:
    doc = FPDF(orientation="P", unit="mm", format="A4" if planche else (largeur, hauteur))
    doc.set_auto_page_break(False)
    doc.set_margins(0, 0, 0)
    marge = 8
    cols = max(1, int((210 - 2 * marge) // largeur))
    par_page = cols * max(1, int((297 - 2 * marge) // hauteur))
    for i, it in enumerate(items):
        n = i % par_page
        if not planche or n == 0:
            doc.add_page()
        if not planche:
            _etiquette(doc, 0, 0, largeur, hauteur, it)
            continue
        x, y = marge + (n % cols) * largeur, marge + (n // cols) * hauteur
        doc.set_draw_color(200)
        doc.set_line_width(0.1)
        doc.rect(x, y, largeur, hauteur)
        _etiquette(doc, x, y, largeur, hauteur, it)
    return bytes(doc.output())
