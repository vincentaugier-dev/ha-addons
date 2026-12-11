"""Étiquettes PDF avec QR code (segno + fpdf2).

Deux mises en page : une étiquette par page, à la taille du rouleau (imprimante thermique), ou une
planche A4 découpée en étiquettes de la même taille.
"""
import io

import segno
from fpdf import FPDF

from .pdf import _d, _g, _t


def _qr_png(texte: str) -> io.BytesIO:
    buf = io.BytesIO()
    segno.make(texte, error="m", micro=False).save(buf, kind="png", scale=8, border=0)
    buf.seek(0)
    return buf


def _ajuster(doc: FPDF, s: str, largeur: float) -> str:
    s = _t(s)
    if doc.get_string_width(s) <= largeur:
        return s
    while s and doc.get_string_width(s + "...") > largeur:
        s = s[:-1]
    return s + "..."


def _decouper(doc: FPDF, s: str, largeur: float, max_lignes: int) -> list[str]:
    """Coupe un texte en lignes qui tiennent dans la largeur (au plus max_lignes, la dernière tronquée)."""
    mots, out, cur = _t(s).split(), [], ""
    for m in mots:
        essai = f"{cur} {m}".strip()
        if doc.get_string_width(essai) <= largeur or not cur:
            cur = essai
        else:
            out.append(cur)
            cur = m
    if cur:
        out.append(cur)
    if len(out) > max_lignes:
        out = out[:max_lignes - 1] + [" ".join(out[max_lignes - 1:])]
    return [_ajuster(doc, l, largeur) for l in out]


def _lignes(item: dict) -> tuple[str, str | None, list[tuple[str, int]]]:
    """Titre (code du lot), sous-titre (pièce) et lignes (texte, nb max de lignes après découpage)."""
    lot, p = item["lot"], item["piece"]
    lignes = [(lot["recette_nom"], 2), (lot["type_libelle"], 1), (f"Début {_d(lot['cree_le'])}", 1)]
    if p:
        lignes += [(f"Départ {_g(p['poids_depart_g'])}", 1), (f"Cible {_g(p['cible_g'])}", 1)]
        return lot["code"], f"Pièce #{p['numero']}", lignes
    n = len(lot["pieces"])
    lignes += [(f"{n} pièce{'s' if n > 1 else ''} - {_g(lot['poids_total_g'])}", 1), (f"Objectif -{lot['objectif_perte_pct']:g} %", 1)]
    return lot["code"], "Lot complet", lignes


def _etiquette(doc: FPDF, x: float, y: float, w: float, h: float, item: dict) -> None:
    m = max(1.2, h * 0.05)
    cote = min(h - 2 * m, w * 0.42)
    doc.image(_qr_png(item["qr"]), x=x + m, y=y + (h - cote) / 2, w=cote, h=cote)
    tx = x + m + cote + max(1.5, w * 0.03)
    tw = x + w - m - tx
    k = max(0.55, min(1.6, h / 30))
    titre, sous, lignes = _lignes(item)
    t_pt, s_pt, l_pt = 9.5 * k, 7.5 * k, 6.5 * k
    hauteur_ligne = lambda pt: pt * 0.40
    doc.set_font("Helvetica", "", l_pt)
    corps = [l for texte, n in lignes for l in _decouper(doc, texte, tw, n)]
    place = h - 2 * m - hauteur_ligne(t_pt) - hauteur_ligne(s_pt)
    corps = corps[:max(0, int(place // hauteur_ligne(l_pt)))]
    total = hauteur_ligne(t_pt) + hauteur_ligne(s_pt) + hauteur_ligne(l_pt) * len(corps)
    cy = y + max(m, (h - total) / 2)
    doc.set_text_color(0)
    for texte, style, pt in [(titre, "B", t_pt), (sous, "B", s_pt)] + [(l, "", l_pt) for l in corps]:
        doc.set_font("Helvetica", style, pt)
        doc.set_xy(tx, cy)
        doc.cell(tw, hauteur_ligne(pt), _ajuster(doc, texte, tw))
        cy += hauteur_ligne(pt)


PLI = 6   # mm laissés libres au milieu d'une étiquette drapeau, autour du fil


def _poser(doc: FPDF, x: float, y: float, w: float, h: float, item: dict, drapeau: bool) -> None:
    """Étiquette simple, ou drapeau : le contenu en double, de part et d'autre d'un pli central.
    Pliée en deux autour du fil (pli vertical), les deux moitiés se lisent à l'endroit, une de chaque côté."""
    if not drapeau:
        _etiquette(doc, x, y, w, h, item)
        return
    demi = (w - PLI) / 2
    _etiquette(doc, x, y, demi, h, item)
    _etiquette(doc, x + demi + PLI, y, demi, h, item)
    doc.set_draw_color(170)
    doc.set_line_width(0.15)
    doc.set_dash_pattern(dash=1, gap=1.2)
    doc.line(x + w / 2, y + 1, x + w / 2, y + h - 1)
    doc.set_dash_pattern()


def pdf(items: list[dict], largeur: float, hauteur: float, planche: bool = False, drapeau: bool = False) -> bytes:
    if not planche:
        doc = FPDF(orientation="P", unit="mm", format=(largeur, hauteur))
        doc.set_auto_page_break(False)
        doc.set_margins(0, 0, 0)
        for it in items:
            doc.add_page()
            _poser(doc, 0, 0, largeur, hauteur, it, drapeau)
        return bytes(doc.output())

    doc = FPDF(orientation="P", unit="mm", format="A4")
    doc.set_auto_page_break(False)
    marge = 8
    cols = max(1, int((210 - 2 * marge) // largeur))
    lignes = max(1, int((297 - 2 * marge) // hauteur))
    doc.set_draw_color(200)
    doc.set_line_width(0.1)
    for i, it in enumerate(items):
        n = i % (cols * lignes)
        if n == 0:
            doc.add_page()
        x, y = marge + (n % cols) * largeur, marge + (n // cols) * hauteur
        doc.set_draw_color(200)
        doc.rect(x, y, largeur, hauteur)
        _poser(doc, x, y, largeur, hauteur, it, drapeau)
    return bytes(doc.output())
