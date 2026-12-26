"""Fiche PDF d'un lot (fpdf2, polices de base : texte ramené en latin-1)."""
from datetime import date

from fpdf import FPDF

from . import photos

PHASES = {
    "salage_sous_vide": "Salage sous vide", "preparation": "Préparation / embossage", "etuvage": "Étuvage",
    "fumage": "Fumage", "seche": "Sèche", "homogeneisation": "Sous vide - homogénéisation",
}
SOURCES = {"pre_seche": "pré-sèche", "final": "finale", "manuel": "manuelle"}
CATEGORIES = {"observation": "Observation", "probleme": "Problème", "degustation": "Dégustation"}
ACCENT = (224, 122, 79)
GRIS = (110, 100, 92)


def _t(s) -> str:
    s = "" if s is None else str(s)
    for a, b in {"−": "-", "→": "->", "…": "...", "’": "'", " ": " ", " ": " ", "–": "-", "—": "-"}.items():
        s = s.replace(a, b)
    return s.encode("latin-1", "replace").decode("latin-1")


def _g(g) -> str:
    if g is None:
        return "-"
    return f"{g / 1000:.2f} kg".replace(".", ",") if g >= 1000 else f"{g:.0f} g"


def _pct(p) -> str:
    return "-" if p is None else f"{p:.1f} %".replace(".", ",")


def _d(iso) -> str:
    if not iso:
        return "-"
    y, m, d = iso[:10].split("-")
    return f"{d}/{m}/{y}"


def regle_salage(r: dict) -> str | None:
    mini = f", minimum {r['salage_min_jours']} j" if r.get("salage_min_jours") else ""
    if r.get("salage_mode") == "cm" and r.get("jours_salage_par_cm"):
        aj = r.get("salage_ajout_jours")
        aj = 1 if aj is None else aj
        return f"{r['jours_salage_par_cm']:g} j/cm d'épaisseur + {aj:g} j{mini}".replace(".", ",")
    if r.get("salage_mode") != "cm" and r.get("jours_salage_par_kg"):
        return f"{r['jours_salage_par_kg']:g} j/kg{mini}".replace(".", ",")
    return None


class _Doc(FPDF):
    def footer(self):
        self.set_y(-12)
        self.set_font("Helvetica", size=8)
        self.set_text_color(*GRIS)
        self.cell(0, 5, _t(f"Salaisons - édité le {date.today().strftime('%d/%m/%Y')} - page {self.page_no()}"), align="C")


def fiche_lot(lot: dict) -> bytes:
    doc = _Doc(format="A4")
    doc.set_auto_page_break(True, margin=18)
    doc.set_margins(16, 16, 16)
    doc.add_page()
    w = doc.epw

    def h2(txt):
        doc.ln(4)
        doc.set_font("Helvetica", "B", 12)
        doc.set_text_color(0)
        doc.cell(0, 8, _t(txt), new_x="LMARGIN", new_y="NEXT")
        doc.set_draw_color(*ACCENT)
        doc.line(doc.l_margin, doc.get_y(), doc.l_margin + w, doc.get_y())
        doc.ln(2)

    def table(cols, data, widths, aligns):
        doc.set_font("Helvetica", "B", 9)
        doc.set_text_color(*GRIS)
        for c, wd, al in zip(cols, widths, aligns):
            doc.cell(wd, 6, _t(c), align=al)
        doc.ln()
        doc.set_font("Helvetica", size=10)
        doc.set_text_color(0)
        for r in data:
            for v, wd, al in zip(r, widths, aligns):
                doc.cell(wd, 6, _t(v), align=al)
            doc.ln()

    # En-tête (photo du lot ou du type à droite, si une vraie photo existe)
    tw = 0
    pid = lot.get("photo") or lot.get("photo_type")
    f = photos.file(f"{pid}_m.jpg") if pid else None
    if f:
        doc.image(str(f), x=doc.l_margin + w - 52, y=doc.t_margin, w=52, h=34, keep_aspect_ratio=True)
        tw = w - 58
    doc.set_font("Helvetica", size=10)
    doc.set_text_color(*ACCENT)
    doc.cell(tw, 6, _t(f"{lot['type_libelle']} - lot {lot['code']}"), new_x="LMARGIN", new_y="NEXT")
    doc.set_font("Helvetica", "B", 22)
    doc.set_text_color(0)
    doc.cell(tw, 11, _t(lot["type_libelle"]), new_x="LMARGIN", new_y="NEXT")
    doc.set_font("Helvetica", size=10)
    doc.set_text_color(*GRIS)
    statut = f"terminé le {_d(lot['termine_le'])}" if lot["statut"] == "termine" else \
        f"en cours : {lot['phase_courante'].get('libelle') or PHASES.get(lot['phase_courante']['type'], lot['phase_courante']['type'])}" if lot["phase_courante"] else ""
    if lot.get("process_nom"):
        statut += f" - process {lot['process_nom']}"
    doc.multi_cell(tw, 5, _t(f"{lot['recette_nom']} v{lot['recette_version']} - début le {_d(lot['cree_le'])} - objectif -{lot['objectif_perte_pct']:g} % - {statut}"),
                   new_x="LMARGIN", new_y="NEXT")
    if lot["commune"]:
        tot = f"{lot['melee_pieces']} pièces, " if lot["melee_pieces"] else ""
        qui = f" - avec {lot['participants']}" if lot["participants"] else ""
        doc.multi_cell(tw, 5, _t(f"Fabrication commune : {tot}{_g(lot['melee_g'])} de mêlée{qui} - "
                                 f"{len(lot['pieces'])} pièce{'s' if len(lot['pieces']) > 1 else ''} suivie{'s' if len(lot['pieces']) > 1 else ''} ici"),
                       new_x="LMARGIN", new_y="NEXT")
    if f:
        doc.set_y(max(doc.get_y(), doc.t_margin + 36))

    # Pièces
    h2(f"Pièces - {len(lot['pieces'])} - {_g(lot['poids_total_g'])} au départ")
    table(["#", "Départ", "Pré-sèche", "Dernier poids", "Le", "Perte totale", "Perte sèche", "Cible"],
          [[p["numero"], _g(p["poids_depart_g"]), _g(p["poids_pre_seche_g"]), ("~" if p.get("estime") else "") + _g(p["dernier_poids_g"]),
            _d(p["derniere_pesee"]), _pct(p["perte_pct"]), _pct(p["perte_seche_pct"]), _g(p["cible_g"])] for p in lot["pieces"]],
          [10, 22, 24, 26, 22, 24, 24, w - 152], ["L", "R", "R", "R", "R", "R", "R", "R"])

    notes = []
    if any(p.get("estime") for p in lot["pieces"]):
        notes.append("~ : poids estimé d'après les pièces témoins sur cellule")
    if lot.get("vitesse_pct_j"):
        notes.append(f"vitesse de perte (7 derniers jours) : {lot['vitesse_pct_j']:g} %/j".replace(".", ","))
    if lot.get("fin_estimee"):
        notes.append(f"objectif atteint vers le {_d(lot['fin_estimee'])} au rythme actuel (pièce la plus lente)")
    if notes:
        doc.set_font("Helvetica", size=9)
        doc.set_text_color(*GRIS)
        doc.multi_cell(0, 5, _t(" - ".join(notes)), new_x="LMARGIN", new_y="NEXT")

    # Étapes
    h2("Étapes")
    rows = []
    for ph in lot["phases"]:
        det = []
        if ph.get("bois"):
            det.append(f"bois : {ph['bois']}")
        if ph.get("duree_h"):
            det.append(f"{ph['duree_h']:g} h")
        if ph.get("notes"):
            det.append(ph["notes"])
        fin = _d(ph["fin"]) if ph["fin"] else (f"prévu {_d(ph['fin_prevue'])}" if ph["fin_prevue"] else "en cours")
        rows.append([ph.get("libelle") or PHASES.get(ph["type"], ph["type"]), _d(ph["debut"]), fin, " - ".join(det)[:60]])
    table(["Étape", "Début", "Fin", "Détails"], rows, [52, 24, 30, w - 106], ["L", "L", "L", "L"])

    # Recette
    if lot.get("composition"):
        h2(f"Viande - {_g(lot['quantites_pour_g'])}")
        table(["Composant", "Part", "Poids"],
              [[x["nom"], f"{x['pct']:g} %".replace(".", ","), _g(x["poids_g"])] for x in lot["composition"]],
              [80, 40, 40], ["L", "R", "R"])
    prep = lot.get("temps_prep_min") or lot.get("recette_temps_prep_min")
    if prep:
        doc.set_font("Helvetica", size=9)
        doc.multi_cell(w, 5, _t(f"Temps de préparation : {prep // 60} h {prep % 60:02d}" if prep >= 60 else f"Temps de préparation : {prep} min")
                       + ("" if lot.get("temps_prep_min") else _t(" (indiqué par la recette)")), new_x="LMARGIN", new_y="NEXT")
    h2(f"Quantités pour {_g(lot['quantites_pour_g'])}" + (" de mêlée (fabrication commune)" if lot["commune"] else " de viande brute" if lot.get("melee_g") else ""))
    table(["Ingrédient", "Dose", "Quantité"],
          [[q["nom"], f"{q['g_par_kg']:g} g/kg", f"{q['quantite_g']:g} g".replace(".", ",")] for q in lot["quantites"]],
          [80, 40, 40], ["L", "R", "R"])
    regle = regle_salage(lot)
    if regle:
        doc.set_font("Helvetica", size=9)
        doc.set_text_color(*GRIS)
        doc.cell(0, 6, _t(f"Salage sous vide : {regle}"), new_x="LMARGIN", new_y="NEXT")

    # Historique des pesées
    pesees = [(p["numero"], x) for p in lot["pieces"] for x in p["pesees"]]
    if pesees:
        h2("Pesées")
        pesees.sort(key=lambda t: (t[1]["horodatage"], t[0]))
        table(["Date", "Pièce", "Poids", "Type"],
              [[_d(x["horodatage"]), f"#{n}", _g(x["poids_g"]), "    " + SOURCES.get(x["source"], x["source"])] for n, x in pesees[-60:]],
              [30, 20, 30, 40], ["L", "L", "R", "L"])

    if lot.get("commentaires"):
        h2("Commentaires")
        for co in lot["commentaires"]:
            doc.set_font("Helvetica", "B", 9)
            doc.set_text_color(*GRIS)
            tete = [_d(co["date"]), co.get("etape") or "", CATEGORIES.get(co["categorie"], co["categorie"])]
            if co.get("note"):
                tete.append(f"{co['note']}/5")
            if co.get("piece_numero"):
                tete.append(f"pièce #{co['piece_numero']}")
            doc.multi_cell(0, 5, _t(" - ".join(t for t in tete if t)), new_x="LMARGIN", new_y="NEXT")
            doc.set_font("Helvetica", size=10)
            doc.set_text_color(0)
            doc.multi_cell(0, 5, _t(co["texte"]), new_x="LMARGIN", new_y="NEXT")
            doc.ln(1)

    if lot.get("notes"):
        h2("Notes")
        doc.set_font("Helvetica", size=10)
        doc.set_text_color(0)
        doc.multi_cell(0, 5, _t(lot["notes"]))

    return bytes(doc.output())
