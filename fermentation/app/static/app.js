"use strict";
/* Fermentation — front sans build. Routage par hash, URL relatives (compatibles Ingress). */

// ---------- utilitaires ----------
const $view = document.getElementById("view");

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

async function api(path, opts = {}) {
  const r = await fetch("api/" + path, {
    headers: { "Content-Type": "application/json" }, ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 204) return null;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const d = data.detail;
    throw new Error(Array.isArray(d) ? d.map(e => `${e.loc.slice(-1)[0]} : ${e.msg}`).join(" · ") : d || r.statusText);
  }
  return data;
}

function toast(msg, err = false) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.className = "show" + (err ? " err" : "");
  clearTimeout(t._t); t._t = setTimeout(() => (t.className = ""), err ? 5000 : 3000);
}
/* Exécute une action ; une erreur s'affiche au lieu de se perdre. */
const essayer = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, true); } };

const today = () => new Date().toLocaleDateString("sv-SE");
const jours = iso => Math.round((new Date(iso + "T00:00:00") - new Date(today() + "T00:00:00")) / 86400000);
const fmtD = iso => new Date(iso + "T00:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const s = n => (n > 1 ? "s" : "");
const nbBocaux = n => `${n} ${n > 1 ? "bocaux" : "bocal"}`;
const plat = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const nomLot = l => l.produit_nom + (l.detail ? ` · ${l.detail}` : "");
const STATUTS = { depasse: "Date dépassée", bientot: "À manger bientôt", ok: "Tranquille", inconnu: "À vérifier" };
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
let CATS = {};

function delai(l) {
  if (!l.limite) return "à vérifier";
  const j = jours(l.limite), a = Math.abs(j);
  const t = a < 60 ? `${a} jour${s(a)}` : `${Math.round(a / 30.44)} mois`;
  return j < 0 ? `dépassé de ${t}` : j === 0 ? "aujourd'hui" : `dans ${t}`;
}
const fabrique = l => l.date_precision === "inconnue" ? "date de fabrication inconnue" : l.date_precision === "jour" ? `fait le ${fmtD(l.date_fab)}` : `fait : ${l.fab_texte}`;

/* URL du panneau dans Home Assistant (page parente, même origine), pour les QR codes. */
function panelBase() {
  try { const t = window.top.location; if (t.origin === location.origin && t !== location) return t.origin + t.pathname; } catch { /* hors iframe */ }
  return location.origin + location.pathname;
}
const urlEtiquettes = q => `api/etiquettes.pdf?${q ? q + "&" : ""}base=${encodeURIComponent(panelBase())}`;

// ---------- composants ----------

function ligneLot(l) {
  return h("a", { class: `lot s-${l.statut}`, href: `#/lots/${l.id}` },
    h("span", { class: "nb num", title: `${nbBocaux(l.reste)} en cave` }, l.reste),
    h("span", {}, h("div", { class: "t" }, nomLot(l)), h("div", { class: "sub" }, `${l.code} · ${fabrique(l)}`)),
    h("span", { class: "quand" }, delai(l), l.limite ? h("div", { class: "sub" }, fmtD(l.limite)) : null));
}

const AVERTISSEMENT = () => h("div", { class: "note" }, "Les dates sont des repères de qualité, pas une garantie. Jette sans goûter un bocal bombé, qui fuit, qui n'est plus étanche ou qui sent mauvais. Les conserves peu acides (légumes, viandes) mal stérilisées peuvent transmettre le botulisme sans aucun signe.");

/* Carte de sortie, commune au scan et à l'ouverture d'un QR code : un appui pour confirmer, annulation possible. */
function carteSortie({ lot: l, bocal: b }, { fermer, consulter, apres } = {}) {
  const box = h("section", { class: `panel sortie s-${l.statut}`, role: "status" });
  const titre = () => [h("h2", {}, nomLot(l)), h("div", { class: "sub" }, `Bocal ${b.code} · ${fabrique(l)}`)];
  const sortir = essayer(async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await api(`bocaux/${b.id}/sortie`, { method: "POST", body: {} });
      b.sortie_le = r.sortie_le; l.reste = r.reste; dessiner(); apres?.();
    } finally { btn.disabled = false; }
  });
  const annuler = essayer(async () => {
    await api(`bocaux/${b.id}/sortie`, { method: "DELETE" });
    b.sortie_le = null; l.reste++; dessiner(); toast(`Bocal ${b.code} remis en cave`); apres?.();
  });
  function dessiner() {
    box.classList.toggle("faite", !!b.sortie_le);
    if (b.sortie_le) box.replaceChildren(...titre(),
      h("div", {}, b.sortie_le === today() ? "✓ Sorti aujourd'hui" : `Déjà sorti le ${fmtD(b.sortie_le)}`, ` · il en reste ${l.reste} dans ce lot`),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: annuler }, "Annuler la sortie"),
        consulter || fermer ? h("button", { type: "button", class: "btn", onclick: fermer || consulter }, fermer ? "Scanner le suivant" : "Fermer") : null));
    else box.replaceChildren(...titre(),
      h("div", {}, h("span", { class: "pill" }, l.limite ? `${STATUTS[l.statut]} · ${fmtD(l.limite)} (${delai(l)})` : "Date limite inconnue, à vérifier")),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn pri xl", onclick: sortir }, "Sortir aujourd'hui"),
        h("button", { type: "button", class: "btn xl", onclick: consulter }, "Juste consulter")));
  }
  dessiner();
  return box;
}

function barreEtiquettes(ids) {
  if (!ids.length) return null;
  const n = ids.length;
  const box = h("section", { class: "panel" });
  const fait = essayer(async () => { await api("etiquettes/imprimees", { method: "POST", body: { bocaux: ids } }); box.remove(); toast("Étiquettes marquées comme imprimées"); });
  box.append(h("div", { class: "row" },
    h("div", { style: "flex:1 1 220px" }, h("h2", {}, `${n} étiquette${s(n)} à imprimer`), h("div", { class: "sub" }, "Un PDF, une étiquette QR par bocal. Une fois collées, confirme pour vider la liste.")),
    h("a", { class: "btn pri", href: urlEtiquettes(), target: "_blank", rel: "noopener" }, "Ouvrir le PDF"),
    h("button", { type: "button", class: "btn", onclick: fait }, "C'est imprimé")));
  return box;
}

// ---------- vues ----------

async function viewManger() {
  const [lots, att] = await Promise.all([api("lots"), api("etiquettes/attente")]);
  const head = h("div", { class: "head" },
    h("div", {}, h("h1", {}, "À manger en premier"), h("div", { class: "sub" }, `${nbBocaux(lots.reduce((a, l) => a + l.reste, 0))} en cave`)),
    h("div", { class: "row" }, h("a", { class: "btn pri", href: "#/scanner" }, "Scanner un bocal"), h("a", { class: "btn", href: "#/lots/nouveau" }, "Ajouter des bocaux")));
  if (!lots.length) return [head, h("div", { class: "empty" }, "Aucun bocal en cave. Commence par l'inventaire : ajoute tes bocaux lot par lot, même sans date connue."), barreEtiquettes(att.bocaux)];
  let filtre = null;
  const liste = h("div", { class: "lots" }), vide = h("div", { class: "empty" }, "Aucun bocal dans cette catégorie.");
  const tuiles = Object.entries(STATUTS).map(([k, t]) => h("button", { type: "button", class: `tile ${k}`, "aria-pressed": "false", onclick: e => { filtre = filtre === k ? null : k; maj(); } },
    h("b", { class: "num" }, lots.filter(l => l.statut === k).reduce((a, l) => a + l.reste, 0)), t));
  function maj() {
    tuiles.forEach((t, i) => t.setAttribute("aria-pressed", String(Object.keys(STATUTS)[i] === filtre)));
    const sel = lots.filter(l => filtre ? l.statut === filtre : l.statut !== "inconnu");
    liste.replaceChildren(...sel.map(ligneLot));
    liste.hidden = !sel.length; vide.hidden = !!sel.length; averifier.hidden = !!filtre || !inconnus.length;
  }
  const inconnus = lots.filter(l => l.statut === "inconnu");
  const averifier = h("div", { style: "display:flex;flex-direction:column;gap:12px" },
    h("h2", {}, "À vérifier : date inconnue"), h("div", { class: "lots" }, inconnus.map(ligneLot)));
  maj();
  return [head, h("div", { class: "tiles" }, tuiles), barreEtiquettes(att.bocaux), liste, vide, averifier, AVERTISSEMENT()];
}

let STOCK = { q: "", cat: null };
async function viewStock() {
  const lots = await api("lots");
  const cats = Object.keys(CATS).filter(k => lots.some(l => l.categorie === k));
  if (!cats.includes(STOCK.cat)) STOCK.cat = null;
  const zone = h("div", { style: "display:flex;flex-direction:column;gap:20px" });
  const chips = [null, ...cats].map(k => h("button", { type: "button", class: "chip", onclick: () => { STOCK.cat = k; maj(); } }, k ? CATS[k] : "Tout"));
  function maj() {
    chips.forEach((c, i) => c.setAttribute("aria-pressed", String((i ? cats[i - 1] : null) === STOCK.cat)));
    const mots = plat(STOCK.q).split(/\s+/).filter(Boolean);
    const sel = lots.filter(l => (!STOCK.cat || l.categorie === STOCK.cat) && mots.every(m => plat(`${nomLot(l)} ${l.code} ${l.fab_texte} ${l.notes || ""}`).includes(m)));
    const groupes = new Map();
    for (const l of sel) (groupes.get(l.produit_id) || groupes.set(l.produit_id, []).get(l.produit_id)).push(l);
    zone.replaceChildren(...[...groupes.values()].sort((a, b) => a[0].produit_nom.localeCompare(b[0].produit_nom, "fr")).flatMap(g => [
      h("div", { class: "stock-h" }, h("h2", {}, g[0].produit_nom), h("span", { class: "num" }, nbBocaux(g.reduce((a, l) => a + l.reste, 0)))),
      h("div", { class: "lots" }, g.map(ligneLot))]));
    if (!sel.length) zone.append(h("div", { class: "empty" }, lots.length ? "Rien ne correspond." : "Aucun bocal en cave."));
  }
  maj();
  return [
    h("div", { class: "head" }, h("h1", {}, "Stock"), h("a", { class: "btn pri", href: "#/lots/nouveau" }, "Ajouter des bocaux")),
    h("input", { type: "search", placeholder: "Chercher : abricot, kimchi, B12…", "aria-label": "Chercher dans le stock", value: STOCK.q, oninput: e => { STOCK.q = e.target.value; maj(); } }),
    cats.length > 1 ? h("div", { class: "chips" }, chips) : null, zone];
}

/* Champs communs à la création et à la correction d'un lot. lire() renvoie le corps à envoyer. */
function champsLot(produits, l = null) {
  const auj = new Date(), an = auj.getFullYear();
  const opt = (v, t, sel) => h("option", { value: v, selected: sel }, t);
  const produit = h("select", { name: "produit", required: true, onchange: () => majProduit(true) },
    l ? null : opt("", "Choisir…"), produits.map(p => opt(p.id, p.nom, l && p.id === l.produit_id)), opt("nouveau", "+ Nouveau produit…"));
  const detail = h("input", { maxlength: 60, value: l?.detail || "", placeholder: "abricot, au basilic…", autocomplete: "off" });
  const nb = h("input", { type: "number", min: 1, max: 300, required: true, inputmode: "numeric", value: l ? l.total : "" });
  const pNom = h("input", { maxlength: 60, placeholder: "Pâte de coing" });
  const pCat = h("select", {}, Object.entries(CATS).map(([k, t]) => opt(k, t)));
  const nouveau = h("div", { class: "fields", hidden: true }, h("label", {}, "Nom du produit", pNom), h("label", {}, "Catégorie", pCat));
  const prec = h("select", { onchange: majDate }, [["jour", "Jour précis"], ["mois", "Mois"], ["saison", "Saison"], ["annee", "Année"], ["inconnue", "Inconnue"]].map(([v, t]) => opt(v, t, l?.date_precision === v)));
  const d0 = l?.date_fab;
  const jour = h("input", { type: "date", max: today(), value: l?.date_precision === "jour" ? d0 : today() });
  const periodes = (n, f) => { const out = []; for (let i = 0; i < n; i++) out.push(f(i)); return out; };
  const avec = (ops, t) => d0 && !ops.some(o => o[0] === d0) && t ? [...ops, [d0, l.fab_texte]] : ops;
  const choix = (ops, p) => h("select", {}, avec(ops, l?.date_precision === p).map(([v, t]) => opt(v, t, l?.date_precision === p && v === d0)));
  const mois = choix(periodes(72, i => { const d = new Date(an, auj.getMonth() - i, 1); return [d.toLocaleDateString("sv-SE"), `${MOIS[d.getMonth()]} ${d.getFullYear()}`]; }), "mois");
  const saison = choix(periodes(24, i => {
    const base = auj.getMonth() === 11 ? new Date(an, 11, 1) : new Date(an, Math.floor((auj.getMonth() + 1) / 3) * 3 - 1, 1);
    base.setMonth(base.getMonth() - 3 * i);
    const nom = { 11: "Hiver", 2: "Printemps", 5: "Été", 8: "Automne" }[base.getMonth()];
    return [base.toLocaleDateString("sv-SE"), `${nom} ${base.getFullYear()}${base.getMonth() === 11 ? `-${base.getFullYear() + 1}` : ""}`];
  }), "saison");
  const annee = choix(periodes(20, i => [`${an - i}-01-01`, String(an - i)]), "annee");
  const quand = { jour, mois, saison, annee };
  const lQuand = h("label", {}, "Fabriqué", Object.values(quand));
  const duree = h("input", { type: "number", min: 1, max: 120, inputmode: "numeric", value: l ? l.duree_mois || l.duree_produit : "", oninput: majLimite });
  const limite = h("input", { type: "date", value: l?.date_limite || "", oninput: majLimite });
  const notes = h("textarea", { maxlength: 2000 }, l?.notes || "");
  const apercu = h("div", { class: "sub", role: "status" });
  for (const c of Object.values(quand)) c.addEventListener("input", majLimite);
  const leProduit = () => produits.find(p => String(p.id) === produit.value);
  function majProduit(changer) {
    nouveau.hidden = produit.value !== "nouveau";
    pNom.required = !nouveau.hidden;
    if (changer) duree.value = leProduit()?.duree_mois ?? (produit.value === "nouveau" ? 12 : "");
    majLimite();
  }
  function majDate() {
    for (const [k, c] of Object.entries(quand)) c.hidden = k !== prec.value;
    lQuand.hidden = prec.value === "inconnue";
    majLimite();
  }
  function majLimite() {
    if (limite.value) return void (apercu.textContent = `À manger avant le ${fmtD(limite.value)} (date fixée à la main).`);
    if (prec.value === "inconnue") return void (apercu.textContent = "Sans date, le lot sera rangé dans « À vérifier ». Tu peux fixer une date limite ici, après contrôle d'un bocal.");
    const v = quand[prec.value].value, n = +duree.value;
    if (!v || !n) return void (apercu.textContent = "");
    const d = new Date(v + "T00:00:00"), q = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(q, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    apercu.textContent = `À manger avant le ${fmtD(d.toLocaleDateString("sv-SE"))}${prec.value === "jour" ? "" : ", compté depuis le début de la période par prudence"}.`;
  }
  majProduit(false); majDate();
  async function lire() {
    let p = leProduit();
    if (produit.value === "nouveau") {
      p = await api("produits", { method: "POST", body: { nom: pNom.value, categorie: pCat.value, duree_mois: +duree.value || 12 } });
      produits.push(p);
      produit.insertBefore(opt(p.id, p.nom), produit.lastChild); produit.value = p.id; pNom.value = ""; majProduit(false);
    }
    const d = prec.value === "inconnue" ? null : quand[prec.value].value;
    return { produit_id: p.id, detail: detail.value || null, nb: +nb.value, date_fab: d || null, date_precision: prec.value,
      duree_mois: +duree.value && +duree.value !== p.duree_mois ? +duree.value : null, date_limite: limite.value || null, notes: notes.value || null };
  }
  const champs = [
    h("div", { class: "fields" }, h("label", {}, "Produit", produit), h("label", {}, "Précision (facultatif)", detail), h("label", {}, l ? "Nombre de bocaux du lot, sortis compris" : "Nombre de bocaux", nb)),
    nouveau,
    h("div", { class: "fields" }, h("label", {}, "Date connue au…", prec), lQuand, h("label", {}, "Conservation (mois)", duree)),
    apercu,
    h("details", { open: !!(l && (l.date_limite || l.notes)) }, h("summary", { class: "sub" }, "Date limite à la main, notes"),
      h("div", { class: "fields", style: "margin-top:12px" }, h("label", {}, "Date limite (remplace le calcul)", limite), h("label", {}, "Notes", notes)))];
  const suivant = () => { detail.value = ""; nb.value = ""; limite.value = ""; notes.value = ""; majLimite(); detail.focus(); };
  return { champs, lire, suivant };
}

async function viewNouveau() {
  const produits = await api("produits");
  const f = champsLot(produits);
  const ajoutes = h("div", { class: "lots", hidden: true });
  const titre = h("h2", { hidden: true }, "Ajoutés à l'instant");
  const suite = h("div", { class: "row", hidden: true }, h("a", { class: "btn", href: "#/" }, "Terminé, voir les étiquettes à imprimer"));
  const save = essayer(async e => {
    e.preventDefault();
    const btn = e.submitter || e.target.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const l = await api("lots", { method: "POST", body: await f.lire() });
      ajoutes.prepend(ligneLot(l)); ajoutes.hidden = titre.hidden = suite.hidden = false;
      toast(`${nbBocaux(l.total)} ajouté${s(l.total)} : lot ${l.code}`);
      f.suivant();
    } finally { btn.disabled = false; }
  });
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Ajouter des bocaux"), h("div", { class: "sub" }, "Un lot = des bocaux identiques, faits en même temps. Le produit et la date restent remplis pour saisir le lot suivant.")),
      h("a", { class: "btn", href: "#/" }, "Retour")),
    h("form", { class: "panel", onsubmit: save }, f.champs, h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Ajouter ce lot"))),
    titre, ajoutes, suite];
}

async function viewModifier(id) {
  const [produits, l] = await Promise.all([api("produits"), api(`lots/${id}`)]);
  const f = champsLot(produits, l);
  const save = essayer(async e => {
    e.preventDefault();
    const body = await f.lire();
    if (body.nb < l.total && !confirm(`Retirer ${nbBocaux(l.total - body.nb)} de ce lot ? Les derniers numéros encore en cave seront supprimés, sans compter comme des sorties.`)) return;
    await api(`lots/${id}`, { method: "PUT", body });
    toast("Lot corrigé"); location.hash = `#/lots/${id}`;
  });
  const suppr = essayer(async () => {
    if (!confirm(`Supprimer le lot ${l.code} (${nomLot(l)}) et ses ${nbBocaux(l.total)} ? L'historique de ses sorties est perdu aussi.`)) return;
    await api(`lots/${id}`, { method: "DELETE" });
    toast(`Lot ${l.code} supprimé`); location.hash = "#/";
  });
  return [
    h("div", { class: "head" }, h("h1", {}, `Modifier ${l.code}`), h("a", { class: "btn", href: `#/lots/${id}` }, "Retour")),
    h("form", { class: "panel", onsubmit: save }, f.champs,
      h("div", { class: "sub" }, "Si tu changes le produit ou une date, réimprime les étiquettes du lot : le QR code reste valable, mais pas le texte."),
      h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Enregistrer"), h("button", { class: "btn danger", type: "button", onclick: suppr }, "Supprimer le lot")))];
}

async function viewLot(id) { return pageLot(await api(`lots/${id}`)); }

/* QR code ouvert depuis l'appareil photo : fiche du lot, avec la carte de sortie en tête. */
async function viewBocal(code) {
  const r = await api(`scan?contenu=${encodeURIComponent(code)}`);
  return pageLot(r.lot, r);
}

function pageLot(l, scan = null) {
  const agir = (b, methode, msg) => essayer(async () => {
    await api(`bocaux/${b.id}/sortie`, { method: methode, body: methode === "POST" ? {} : undefined });
    toast(msg); route();
  });
  const sortis = l.total - l.reste;
  return [
    scan ? carteSortie(scan, { consulter: () => { location.hash = `#/lots/${l.id}`; } }) : null,
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, nomLot(l)), h("div", { class: "sub" }, `Lot ${l.code} · ${CATS[l.categorie] || ""} · ${fabrique(l)}`)),
      h("div", { class: "row" },
        l.reste ? h("a", { class: "btn", href: urlEtiquettes(`lot=${l.id}`), target: "_blank", rel: "noopener" }, "Étiquettes QR") : null,
        h("a", { class: "btn", href: `#/lots/${l.id}/modifier` }, "Modifier"))),
    h("section", { class: `panel s-${l.statut}` },
      h("div", { class: "row" }, h("span", { class: "pill" }, STATUTS[l.statut]),
        h("span", {}, l.limite ? `À manger avant le ${fmtD(l.limite)} (${delai(l)})` : "Date limite inconnue")),
      h("div", { class: "sub" }, l.limite_fixee ? "Date limite fixée à la main." : l.limite ? `Conservation : ${l.duree_mois || l.duree_produit} mois${l.duree_mois ? " pour ce lot" : ", durée du produit"}.` : "Contrôle un bocal, puis fixe une date avec « Modifier »."),
      l.notes ? h("div", { style: "white-space:pre-line" }, l.notes) : null),
    h("section", { class: "panel" },
      h("h2", {}, `${nbBocaux(l.reste)} en cave${sortis ? `, ${sortis} sorti${s(sortis)}` : ""}`),
      h("div", {}, l.bocaux.map(b => h("div", { class: "bocal" + (b.sortie_le ? " sorti" : "") },
        h("span", { class: "etat" }, h("div", { class: "code num" }, b.code), h("div", { class: "sub" }, b.sortie_le ? `sorti le ${fmtD(b.sortie_le)}` : b.etiquette ? "en cave" : "étiquette à imprimer")),
        b.sortie_le ? h("button", { type: "button", class: "btn sm", onclick: agir(b, "DELETE", `Bocal ${b.code} remis en cave`) }, "Annuler la sortie")
          : [h("a", { class: "btn sm", href: urlEtiquettes(`bocal=${b.id}`), target: "_blank", rel: "noopener", "aria-label": `Étiquette du bocal ${b.code}` }, "Étiquette"),
            h("button", { type: "button", class: "btn sm", onclick: agir(b, "POST", `Bocal ${b.code} sorti`) }, "Sortir")])))),
    AVERTISSEMENT()];
}

let arreterScan = null;
function bip(ok) {
  try {
    const c = bip.c ||= new AudioContext(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = ok ? 880 : 220; g.gain.value = 0.15;
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + (ok ? 0.12 : 0.35));
  } catch { /* son bloqué par le navigateur */ }
  navigator.vibrate?.(ok ? 80 : [80, 60, 80]);
}
async function viewScanner() {
  const resultat = h("div", { "aria-live": "polite" });
  const etat = h("div", { class: "sub" });
  const video = h("video", { playsinline: true, muted: true });
  video.muted = true;
  const cam = h("div", { class: "cam", hidden: true }, video);
  let attente = false;      // une carte attend une réponse : on ne lit pas d'autre code
  const fermer = () => { attente = false; resultat.replaceChildren(); };
  async function traiter(contenu) {
    if (attente) return;
    attente = true;
    try {
      const r = await api(`scan?contenu=${encodeURIComponent(contenu)}`);
      bip(!r.bocal.sortie_le);
      const carte = carteSortie(r, { fermer, consulter: () => { location.hash = `#/lots/${r.lot.id}`; }, apres: () => { attente = !r.bocal.sortie_le; } });
      if (r.bocal.sortie_le) attente = false;
      resultat.replaceChildren(carte);
      carte.scrollIntoView({ block: "nearest" });
    } catch (e) { attente = false; bip(false); toast(e.message, true); }
  }
  const fichier = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true, onchange: essayer(async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const c = await Scan.lireImage(f);
    if (!c) { bip(false); throw new Error("Aucun QR code lisible sur la photo : rapproche-toi et recommence"); }
    fermer(); await traiter(c);
  }) });
  const code = h("input", { placeholder: "B12-3", "aria-label": "Code du bocal", autocapitalize: "characters", autocomplete: "off", style: "width:130px" });
  let fini = false, stop = null, encours = false;
  async function demarrer() {
    if (fini || stop || encours) return;
    encours = true;
    try {
      cam.hidden = false; etat.textContent = "Ouverture de la caméra…";
      const st = await Scan.camera(video, traiter);
      if (fini || document.hidden) st(); else { stop = st; etat.textContent = "Place le QR code du bocal dans le cadre."; }
    } catch (e) {
      cam.hidden = true;
      etat.textContent = e.name === "NotAllowedError" ? "La caméra est bloquée : autorise-la pour Home Assistant dans les réglages du téléphone, ou prends une photo du QR code."
        : "Caméra indisponible ici. Prends une photo du QR code à la place.";
    } finally { encours = false; }
  }
  const visibilite = () => { if (document.hidden) { stop?.(); stop = null; } else if (Scan.cameraPossible()) demarrer(); };
  document.addEventListener("visibilitychange", visibilite);
  arreterScan = () => { fini = true; stop?.(); document.removeEventListener("visibilitychange", visibilite); };
  if (Scan.cameraPossible()) demarrer();
  else etat.textContent = "La caméra en direct demande d'ouvrir Home Assistant en https. Ici, prends le QR code en photo : il est lu tout de suite.";
  return [
    h("div", { class: "head" }, h("h1", {}, "Scanner un bocal")), resultat, cam, etat,
    h("div", { class: "row" },
      h("button", { type: "button", class: "btn" + (Scan.cameraPossible() ? "" : " pri xl"), onclick: () => fichier.click() }, "Prendre le QR code en photo"), fichier,
      h("form", { class: "row", onsubmit: e => { e.preventDefault(); if (code.value.trim()) { fermer(); traiter(code.value); code.value = ""; } } }, code, h("button", { class: "btn", type: "submit" }, "Chercher")))];
}

async function viewSorties() {
  const l = await api("sorties");
  const annuler = b => essayer(async () => { await api(`bocaux/${b.id}/sortie`, { method: "DELETE" }); toast(`Bocal ${b.code} remis en cave`); route(); });
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Sorties"), h("div", { class: "sub" }, "Les 200 dernières."))),
    l.length ? h("section", { class: "panel" }, h("div", {}, l.map(b => h("div", { class: "bocal" },
      h("span", { class: "code num" }, b.code), h("span", { class: "etat" }, h("a", { href: `#/lots/${b.lot_id}` }, nomLot(b)), h("div", { class: "sub" }, fmtD(b.sortie_le))),
      h("button", { type: "button", class: "btn sm", onclick: annuler(b) }, "Annuler la sortie")))))
      : h("div", { class: "empty" }, "Aucun bocal sorti pour l'instant.")];
}

async function viewProduits() {
  const ps = await api("produits");
  const form = p => {
    const nom = h("input", { required: true, maxlength: 60, value: p?.nom || "", "aria-label": "Nom" });
    const cat = h("select", { "aria-label": "Catégorie" }, Object.entries(CATS).map(([k, t]) => h("option", { value: k, selected: p?.categorie === k }, t)));
    const mois = h("input", { type: "number", min: 1, max: 120, required: true, value: p?.duree_mois ?? 12, "aria-label": "Conservation en mois" });
    const save = essayer(async e => {
      e.preventDefault();
      await api(p ? `produits/${p.id}` : "produits", { method: p ? "PUT" : "POST", body: { nom: nom.value, categorie: cat.value, duree_mois: +mois.value } });
      toast("Produit enregistré"); route();
    });
    const suppr = essayer(async () => { await api(`produits/${p.id}`, { method: "DELETE" }); toast("Produit supprimé"); route(); });
    return h("form", { class: "panel", onsubmit: save },
      h("div", { class: "fields" }, h("label", {}, "Nom", nom), h("label", {}, "Catégorie", cat), h("label", {}, "Conservation (mois)", mois)),
      h("div", { class: "row" }, h("button", { class: p ? "btn sm" : "btn pri", type: "submit" }, p ? "Enregistrer" : "Ajouter le produit"),
        p ? h("span", { class: "sub" }, `${nbBocaux(p.reste)} en cave`) : null,
        p && !p.nb_lots ? h("button", { type: "button", class: "btn sm danger", onclick: suppr }, "Supprimer") : null));
  };
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Produits"), h("div", { class: "sub" }, "Changer une durée recalcule la date limite de tous les lots du produit, sauf ceux qui ont leur propre durée ou une date fixée à la main."))),
    h("h2", {}, "Nouveau produit"), form(null), h("h2", {}, "Produits existants"), ps.map(form), AVERTISSEMENT()];
}

async function viewReglages() {
  const [r, notif] = await Promise.all([api("reglages"), api("ha/notify")]);
  const o = (v, t, cur) => h("option", { value: v, selected: v === cur }, t);
  if (r.notification_service && !notif.includes(r.notification_service)) notif.push(r.notification_service);
  const save = essayer(async e => {
    e.preventDefault();
    const f = e.target, n = v => parseFloat(String(v).replace(",", "."));
    await api("reglages", { method: "PUT", body: { alerte_jours: +f.jours.value, rappel_heure: +f.heure.value, notification_service: f.notif.value,
      etiquette_largeur_mm: n(f.lw.value), etiquette_hauteur_mm: n(f.lh.value), etiquette_planche: f.planche.checked, qr_contenu: f.qr.value, url_base: f.url.value.trim() } });
    toast("Réglages enregistrés");
  });
  return [
    h("div", { class: "head" }, h("h1", {}, "Réglages")),
    h("form", { style: "display:contents", onsubmit: save },
      h("section", { class: "panel" }, h("h2", {}, "Rappels"),
        h("div", { class: "fields" },
          h("label", {}, "« À manger bientôt » à partir de (jours)", h("input", { name: "jours", type: "number", min: 1, max: 365, required: true, value: r.alerte_jours })),
          h("label", {}, "Heure du rappel", h("select", { name: "heure" }, Array.from({ length: 24 }, (_, i) => o(String(i), `${i} h`, r.rappel_heure)))),
          h("label", {}, "Notification sur le téléphone", h("select", { name: "notif" }, o("", "Non, seulement dans Home Assistant", r.notification_service), notif.map(x => o(x, x.replace("notify.", ""), r.notification_service))))),
        h("div", { class: "sub" }, "Un seul message par jour au maximum, et seulement si un nouveau lot est à manger bientôt ou vient de dépasser sa date.")),
      h("section", { class: "panel" }, h("h2", {}, "Étiquettes"),
        h("div", { class: "fields" },
          h("label", {}, "Largeur (mm)", h("input", { name: "lw", inputmode: "decimal", required: true, value: r.etiquette_largeur_mm })),
          h("label", {}, "Hauteur (mm)", h("input", { name: "lh", inputmode: "decimal", required: true, value: r.etiquette_hauteur_mm })),
          h("label", {}, "Le QR code ouvre", h("select", { name: "qr" }, o("lien", "Home Assistant dans le navigateur", r.qr_contenu), o("app", "L'application Home Assistant", r.qr_contenu)))),
        h("label", { class: "check" }, h("input", { type: "checkbox", name: "planche", checked: r.etiquette_planche === "1" }), "Planche A4 (sinon une étiquette par page, pour une imprimante à rouleau)"),
        h("label", {}, "Adresse du QR code", h("input", { name: "url", type: "url", value: r.url_base, placeholder: panelBase() })),
        h("div", { class: "sub" }, "Laisse l'adresse vide pour utiliser celle affichée en gris. Le scanner intégré à l'app lit toutes les étiquettes, quelle que soit l'adresse.")),
      h("div", {}, h("button", { class: "btn pri", type: "submit" }, "Enregistrer")))];
}

// ---------- routage ----------

const ROUTES = [
  [/^#\/$/, viewManger, "manger"],
  [/^#\/stock$/, viewStock, "stock"],
  [/^#\/lots\/nouveau$/, viewNouveau, "stock"],
  [/^#\/lots\/(\d+)$/, viewLot, "stock"],
  [/^#\/lots\/(\d+)\/modifier$/, viewModifier, "stock"],
  [/^#\/bocal\/(B\d+-\d+)$/i, viewBocal, "scanner"],
  [/^#\/scanner$/, viewScanner, "scanner"],
  [/^#\/sorties$/, viewSorties, "sorties"],
  [/^#\/produits$/, viewProduits, "produits"],
  [/^#\/reglages$/, viewReglages, "reglages"],
];

let tourne = 0;
async function route() {
  const moi = ++tourne, hash = location.hash || "#/";
  arreterScan?.(); arreterScan = null;
  const [re, fn, nav] = ROUTES.find(([re]) => re.test(hash)) || ROUTES[0];
  document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === nav));
  let vue;
  try {
    if (!Object.keys(CATS).length) CATS = await api("categories");
    vue = [await fn(hash.match(re)?.[1])].flat(Infinity).filter(Boolean);
  } catch (err) { vue = [h("div", { class: "empty" }, `Erreur : ${err.message}`)]; }
  if (moi !== tourne) return;      // une autre page a été demandée entre-temps
  $view.replaceChildren(...vue);
  if (route.hash !== hash) window.scrollTo(0, 0);
  route.hash = hash;
}

/* QR code ouvert hors de l'app : Home Assistant s'ouvre avec ?bocal=B12-3. Le paramètre est surveillé, car l'application
   mobile peut changer l'adresse sans recharger ce panneau. */
function lienQR() {
  let t;
  try { t = window.top.location; if (t.origin !== location.origin) return false; } catch { return false; }
  const q = new URLSearchParams(t.search), code = q.get("bocal");
  if (!code) return false;
  q.delete("bocal");
  const reste = q.toString(), cible = `#/bocal/${code}`;
  window.top.history.replaceState(window.top.history.state, "", t.pathname + (reste ? "?" + reste : "") + (window.top === window ? "" : t.hash));
  if (location.hash === cible) return false;
  location.hash = cible;
  return true;
}
window.addEventListener("hashchange", route);
setInterval(() => { if (!document.hidden) lienQR(); }, 1000);
if (!lienQR()) route();
