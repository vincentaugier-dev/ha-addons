"""Dates de fabrication plus ou moins précises, et dates limites."""
import calendar
from datetime import date

PRECISIONS = ("jour", "mois", "saison", "annee", "inconnue")
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
SAISONS = {12: "hiver", 3: "printemps", 6: "été", 9: "automne"}


def debut_periode(d: date, precision: str) -> date:
    """Premier jour de la période : la date limite est calculée au plus tôt, donc du côté prudent."""
    if precision == "mois":
        return d.replace(day=1)
    if precision == "annee":
        return date(d.year, 1, 1)
    if precision == "saison":
        if d.month < 3:
            return date(d.year - 1, 12, 1)
        return date(d.year, d.month - d.month % 3, 1)
    return d


def ajouter_mois(d: date, n: int) -> date:
    a, m = divmod(d.year * 12 + d.month - 1 + n, 12)
    return date(a, m + 1, min(d.day, calendar.monthrange(a, m + 1)[1]))


def jjmmaaaa(iso: str | None) -> str:
    return f"{iso[8:10]}/{iso[5:7]}/{iso[:4]}" if iso else ""


def texte(iso: str | None, precision: str) -> str:
    """« 15/08/2026 », « août 2026 », « été 2026 », « hiver 2025-2026 », « 2026 » ou « date inconnue »."""
    if not iso or precision == "inconnue":
        return "date inconnue"
    d = date.fromisoformat(iso)
    if precision == "mois":
        return f"{MOIS[d.month - 1]} {d.year}"
    if precision == "saison":
        return f"{SAISONS[d.month]} {d.year}" + (f"-{d.year + 1}" if d.month == 12 else "")
    return str(d.year) if precision == "annee" else jjmmaaaa(iso)
