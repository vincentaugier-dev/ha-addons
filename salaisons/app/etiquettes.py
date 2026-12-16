"""Étiquettes PDF avec QR code (segno + fpdf2).

Deux mises en page : une étiquette par page, à la taille du rouleau (imprimante thermique), ou une
planche A4 découpée en étiquettes de la même taille.
"""
import io
from pathlib import Path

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


LOGO_DEFAUT = Path(__file__).parent / "static" / "img" / "etiquette-logo.png"


LOGO = {"rotation": 0, "taille": 100.0}   # réglages du PDF en cours (Réglages → Étiquettes)


def _logo_image():
    """Logo à poser, tourné dans le sens antihoraire selon les réglages."""
    if not LOGO["rotation"]:
        return str(logo_fichier())
    from PIL import Image
    im = Image.open(logo_fichier()).convert("RGBA")
    fond = Image.new("RGBA", im.size, (255, 255, 255, 255))
    im = Image.alpha_composite(fond, im).convert("RGB").rotate(LOGO["rotation"], expand=True, fillcolor="white")
    buf = io.BytesIO()
    im.save(buf, "PNG")
    buf.seek(0)
    return buf


def logo_fichier() -> Path:
    """Logo personnalisé (Réglages → Étiquettes) s'il existe, sinon le saucisson fourni."""
    from . import db
    perso = db.DATA_DIR / "logo-etiquette.png"
    return perso if perso.exists() else LOGO_DEFAUT


def enregistrer_logo(data: bytes) -> None:
    """Logo reçu : niveaux de gris (impression thermique), 600 px max, PNG dans /data."""
    from PIL import Image, ImageOps
    from . import db
    im = Image.open(io.BytesIO(data))
    im.load()
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        fond = Image.new("RGBA", im.size, "white")
        fond.alpha_composite(im)
        im = fond
    im = im.convert("L")
    im.thumbnail((600, 600))
    im.save(db.DATA_DIR / "logo-etiquette.png", "PNG")


def supprimer_logo() -> None:
    from . import db
    (db.DATA_DIR / "logo-etiquette.png").unlink(missing_ok=True)


def _infos(item: dict) -> tuple[list[tuple[str, str, float]], ...]:
    lot, p = item["lot"], item["piece"]
    if p:
        return [(lot["code"], "B", 9), (f"#{p['numero']}", "B", 14), (_d(lot["cree_le"]), "", 7),
                (f"Cible {_g(p['cible_g'])}", "", 7)]
    return [(lot["code"], "B", 9), ("Lot complet", "B", 8), (_d(lot["cree_le"]), "", 7),
            (f"Objectif -{lot['objectif_perte_pct']:g} %", "", 7)]


def _bloc(doc: FPDF, x: float, y: float, w: float, h: float, lignes, k: float, centre: bool = False) -> None:
    """Lignes de texte centrées verticalement dans la zone, police réduite si une ligne déborde."""
    tailles = []
    for t, st, pt in lignes:
        pt *= k
        doc.set_font("Helvetica", st, pt)
        while pt > 4 and doc.get_string_width(_t(t)) > w:
            pt -= 0.5
            doc.set_font("Helvetica", st, pt)
        tailles.append(pt)
    total = sum(pt * 0.43 for pt in tailles)
    cy = y + max(0, (h - total) / 2)
    doc.set_text_color(0)
    for (t, st, _), pt in zip(lignes, tailles):
        doc.set_font("Helvetica", st, pt)
        doc.set_xy(x, cy)
        doc.cell(w, pt * 0.43, _ajuster(doc, t, w), align="C" if centre else "")
        cy += pt * 0.43


def _face_qr(doc: FPDF, x: float, y: float, w: float, h: float, item: dict) -> None:
    """Face « QR » du drapeau : QR code, puis lot, pièce, date de début, poids cible."""
    m = max(1.2, h * 0.05)
    k = max(0.55, min(1.6, h / 30, w / 40))
    lignes = _infos(item)
    if h >= w * 0.85:
        # face presque carrée : QR en haut, infos dessous sur deux lignes
        pt = 8 * k
        cote = min(w - 2 * m, h - 2 * m - 2 * pt * 0.45)
        doc.image(_qr_png(item["qr"]), x=x + (w - cote) / 2, y=y + m, w=cote, h=cote)
        l1 = lignes[0][0] + (f"  {lignes[1][0]}" if item["piece"] else "")
        _bloc(doc, x + m, y + m + cote, w - 2 * m, h - 2 * m - cote,
              [(l1, "B", 8), (f"{lignes[2][0]}  -  {lignes[3][0]}", "", 7)], k, centre=True)
        return
    cote = min(h - 2 * m, w * 0.56)
    doc.image(_qr_png(item["qr"]), x=x + m, y=y + (h - cote) / 2, w=cote, h=cote)
    tx = x + m + cote + 1.5
    _bloc(doc, tx, y + m, x + w - m - tx, h - 2 * m, lignes, k)


def _face_logo(doc: FPDF, x: float, y: float, w: float, h: float, item: dict) -> None:
    """Face « logo » du drapeau : logo (rond, de la taille du QR) et nom du produit."""
    m = max(1.2, h * 0.05)
    k = max(0.55, min(1.6, h / 30, w / 40))
    nom = item["lot"]["type_libelle"].upper()
    f = LOGO["taille"] / 100
    if h >= w * 0.85:
        pt = 12 * k
        cote = min(w - 2 * m, h - 2 * m - pt * 0.5)
        c2 = min(cote * f, w - 1, h - pt * 0.5 - 1)
        doc.image(_logo_image(), x=x + (w - c2) / 2, y=y + max(0.5, m - (c2 - cote) / 2), w=c2, h=c2, keep_aspect_ratio=True)
        haut = y + max(0.5, m - (c2 - cote) / 2) + c2
        _bloc(doc, x + m, haut, w - 2 * m, y + h - m - haut, [(nom, "B", 12)], k, centre=True)
        return
    cote = min(h - 2 * m, w * 0.56)
    c2 = min(cote * f, h - 0.4, w * 0.75)       # agrandi : peut empiéter sur la marge, jamais sortir de l'étiquette
    lx = x + max(0.2, m - (c2 - cote) / 2)
    doc.image(_logo_image(), x=lx, y=y + (h - c2) / 2, w=c2, h=c2, keep_aspect_ratio=True)
    tx = lx + c2 + 1
    tw = x + w - m - tx
    _vertical(doc, tx, y + m * 0.6, tw, h - 1.2 * m, nom)


def _vertical(doc: FPDF, x: float, y: float, w: float, h: float, texte: str) -> None:
    """Texte en gras, pivoté à 90° (lecture de bas en haut), aussi grand que la zone le permet."""
    t = _t(texte)
    pt = min(60, w / (0.3527 * 0.78))          # hauteur des capitales ≈ 0,72 × corps : remplit la largeur
    doc.set_font("Helvetica", "B", pt)
    while pt > 4 and doc.get_string_width(t) > h:
        pt -= 0.5
        doc.set_font("Helvetica", "B", pt)
    sw, lh = doc.get_string_width(t), pt * 0.3527
    cx, cy = x + w / 2, y + h / 2
    doc.set_text_color(0)
    with doc.rotation(90, cx, cy):
        doc.set_xy(cx - sw / 2, cy - lh / 2)
        doc.cell(sw, lh, t, align="C")


PLI = 6   # mm laissés libres au milieu d'une étiquette drapeau, autour du fil
BORD_X, BORD_Y = 2.0, 0.4   # mm ajoutés aux marges propres de chaque face


def _poser(doc: FPDF, x: float, y: float, w: float, h: float, item: dict, drapeau: bool) -> None:
    """Étiquette simple, ou drapeau : QR code et infos d'un côté du pli central, logo et produit de l'autre.
    Pliée en deux autour du fil (pli vertical), chaque face se lit à l'endroit."""
    # zone non imprimable des imprimantes à rouleau (Brother QL : ~1,5 mm sur les bords longs, ~3 mm aux extrémités)
    x, y, w, h = x + BORD_X, y + BORD_Y, w - 2 * BORD_X, h - 2 * BORD_Y
    if not drapeau:
        _etiquette(doc, x, y, w, h, item)
        return
    demi = (w - PLI) / 2
    _face_qr(doc, x, y, demi, h, item)
    _face_logo(doc, x + demi + PLI, y, demi, h, item)
    doc.set_draw_color(170)
    doc.set_line_width(0.15)
    doc.set_dash_pattern(dash=1, gap=1.2)
    doc.line(x + w / 2, y + 1, x + w / 2, y + h - 1)
    doc.set_dash_pattern()


def pdf(items: list[dict], largeur: float, hauteur: float, planche: bool = False, drapeau: bool = False,
        logo_rotation: int = 0, logo_taille: float = 100) -> bytes:
    LOGO.update(rotation=logo_rotation % 360, taille=logo_taille)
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
