"use strict";
/* Salaisons — front sans build. Routage par hash, URL relatives (compatibles Ingress). */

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
    const err = new Error(Array.isArray(d) ? d.map(e => `${e.loc.slice(-1)[0]} : ${e.msg}`).join(" · ")
      : typeof d === "object" && d ? d.message : d || r.statusText);
    err.detail = d;
    throw err;
  }
  return data;
}

function toast(msg, err = false) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.className = "show" + (err ? " err" : "");
  clearTimeout(t._t); t._t = setTimeout(() => (t.className = ""), 3000);
}

/* Sélection d'une photo, réduction dans le navigateur (1600 px, JPEG) puis envoi brut. */
function choisirPhoto() {
  return new Promise(resolve => {
    const inp = h("input", { type: "file", accept: "image/*", style: "display:none" });
    inp.addEventListener("change", () => { resolve(inp.files[0] || null); inp.remove(); });
    document.body.append(inp); inp.click();
  });
}
async function reduirePhoto(file, max = 1600) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("Format d'image non pris en charge par ce navigateur"); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  return await new Promise(r => cv.toBlob(r, "image/jpeg", 0.88));
}
async function envoyerPhoto(path) {
  const f = await choisirPhoto();
  if (!f) return null;
  toast("Envoi de la photo…");
  const blob = await reduirePhoto(f);
  const r = await fetch("api/" + path, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || r.statusText);
  toast("Photo enregistrée");
  return data;
}
const img = (src, alt, cls) => h("img", { src, alt: alt || "", class: cls, loading: "lazy", decoding: "async" });

const fmtG = g => g >= 1000 ? `${(g / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} kg` : `${Math.round(g).toLocaleString("fr-FR")} g`;
const fmtN = (n, d = 1) => n == null ? "—" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: d });
const fmtD = s => s ? new Date(s + (s.length === 10 ? "T00:00:00" : "")).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—";
const today = () => new Date().toLocaleDateString("sv-SE");
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const daysUntil = iso => Math.round((new Date(iso + "T00:00:00") - new Date(today() + "T00:00:00")) / 86400000);
const num = v => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };

const PHASES = {
  salage_sous_vide: "Salage sous vide", preparation: "Préparation / embossage", embossage: "Embossage",
  etuvage: "Étuvage", fumage: "Fumage", seche: "Sèche", homogeneisation: "Sous vide — homogénéisation", termine: "Terminé",
};
const fmtP = p => p == null ? "—" : `${fmtN(p)} %`;
let ETAPES = [];
/* Libellés des étapes : liste éditable côté serveur (écran Réglages → Étapes). */
async function chargerEtapes() {
  try { ETAPES = await api("etapes"); for (const t of ETAPES) PHASES[t.code] = t.libelle; } catch { /* libellés par défaut */ }
}
const CAT_COM = { observation: "Observation", probleme: "Problème", degustation: "Dégustation" };
const etoiles = n => "★".repeat(n) + "☆".repeat(5 - n);
const MODES_DUREE = { fixe: "Durée fixe (jours)", salage: "Règle de salage de la recette", par_kg: "Jours par kg (pièce la plus lourde)", objectif: "Jusqu'à l'objectif de perte", libre: "Pas de durée prévue" };
function regleSalage(r) {
  const mini = r.salage_min_jours ? ` · min ${r.salage_min_jours} j` : "";
  if (r.salage_mode === "cm" && r.jours_salage_par_cm) return `${fmtN(r.jours_salage_par_cm)} j/cm + ${fmtN(r.salage_ajout_jours ?? 1)} j${mini}`;
  if (r.salage_mode !== "cm" && r.jours_salage_par_kg) return `${fmtN(r.jours_salage_par_kg)} j/kg${mini}`;
  return null;
}
function joursSalage(r, poids, ep) {
  const mini = r.salage_min_jours || 1;
  if (r.salage_mode === "cm") { if (!r.jours_salage_par_cm || !ep) return null; return Math.max(mini, Math.ceil(r.jours_salage_par_cm * ep + (r.salage_ajout_jours ?? 1) - 1e-9)); }
  if (!r.jours_salage_par_kg) return null;
  return Math.max(mini, Math.ceil(poids / 1000 * r.jours_salage_par_kg - 1e-9));
}

/* Appel qui peut être refusé pour « poids en hausse » : on montre les pièces concernées et on renvoie avec force. */
async function avecControleHausse(call) {
  try { return await call(false); }
  catch (e) {
    if (e.detail && e.detail.code === "hausse") {
      const l = e.detail.pieces.map(p => `${p.lot} #${p.numero} : ${fmtG(p.precedent_g)} → ${fmtG(p.nouveau_g)}`).join("\n");
      if (confirm(`Poids en hausse par rapport à la pesée précédente :\n\n${l}\n\nErreur de saisie ou capteur qui dérive ? Confirmer quand même ?`)) return await call(true);
      return null;
    }
    throw e;
  }
}
const CATS = { sel: "Sel", sucre: "Sucre", epice: "Épice", aromate: "Aromate", ferment: "Ferment", autre: "Autre" };

// ---------- vues ----------

let ALERTES_LOT = {};
async function viewLots() {
  const [tous, alertes] = await Promise.all([api("lots"), api("alertes").catch(() => [])]);
  const lots = tous.filter(l => l.statut !== "termine"), finis = tous.length - lots.length;
  const nonVues = alertes.filter(a => !a.vue);
  ALERTES_LOT = {};
  for (const a of alertes) if (a.lot_id) ALERTES_LOT[a.lot_id] = (ALERTES_LOT[a.lot_id] || 0) + 1;
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, "Lots en cours"), h("div", { class: "sub" }, `${lots.length} lot${lots.length > 1 ? "s" : ""} en cours`,
        finis ? [" · ", h("a", { href: "#/historique" }, `${finis} terminé${finis > 1 ? "s" : ""} dans l'historique`)] : null)),
      h("a", { class: "btn pri", href: "#/lots/nouveau" }, "Nouveau lot")),
    alertesBox(nonVues),
    lots.length ? h("div", { class: "grid" }, lots.map(lotCard))
      : h("div", { class: "empty" }, tous.length ? "Aucun lot en cours." : "Aucun lot. Crée d'abord une recette, puis un lot."),
  ];
}

function lotCard(l) {
  const ph = l.phase_courante;
  let fin = null;
  if (ph && ph.fin_prevue) {
    const d = daysUntil(ph.fin_prevue);
    fin = h("span", { class: d <= 0 ? "pill acc" : "pill" }, d <= 0 ? "À sortir" : `fin dans ${d} j`);
  }
  return h("a", { class: "card has-img", href: `#/lots/${l.id}` },
    img(l.image.thumb, "", "card-img"),
    h("div", { class: "row" }, h("span", { class: "sub" }, l.code),
      l.commentaires.some(c => c.categorie === "probleme") ? h("span", { class: "pill warn" }, "problème signalé") : null,
      (ALERTES_LOT[l.id] || 0) ? h("span", { class: "pill warn" }, `${ALERTES_LOT[l.id]} alerte${ALERTES_LOT[l.id] > 1 ? "s" : ""}`) : null),
    h("div", { class: "t" }, l.type_libelle),
    h("div", { class: "sub" }, h("strong", {}, l.recette_nom), ` v${l.recette_version} · ${l.pieces.length} pièce${l.pieces.length > 1 ? "s" : ""} · ${fmtG(l.poids_total_g)}`, l.commune ? ` · commun${l.melee_pieces ? ` (${l.melee_pieces})` : ""}` : ""),
    h("div", { class: "row" }, h("span", {}, ph ? PHASES[ph.type] || ph.type : "Terminé"), fin, perteMoy(l) != null ? h("span", { class: "pill" }, `−${fmtN(perteMoy(l))} %`) : null));
}

function perteMoy(l) {
  const ps = l.pieces.filter(p => p.perte_pct != null);
  return ps.length ? ps.reduce((a, p) => a + p.perte_pct, 0) / ps.length : null;
}

async function viewLot(id) {
  const l = await api(`lots/${id}`);
  const enCours = l.statut !== "termine";
  const [cel, cb, cl, alertes] = await Promise.all([
    enCours ? api("cellules").catch(() => null) : null,
    l.pieces.some(p => p.nb_mesures || p.pesees.length) ? api(`lots/${id}/courbe`).catch(() => null) : null,
    api(`lots/${id}/climat`).catch(() => null),
    enCours ? api("alertes").catch(() => []) : [],
  ]);
  const avecCourbe = cb && (cb.series.length || cb.pesees.length > 1), avecClimat = cl && cl.points.length > 1;
  const pl = plageCourbes(avecCourbe ? cb : null, avecClimat ? cl : null, l.cree_le.slice(0, 10));
  const occupe = {};
  if (cel) for (const c of cel.cellules) if (c.piece) occupe[c.cellule] = c.piece;
  async function affecter(p, v) {
    try { await api(`pieces/${p.id}/cellule`, { method: "PUT", body: { cellule: v ? +v : null } });
      toast(v ? `Pièce #${p.numero} sur la cellule ${v}` : `Pièce #${p.numero} retirée de sa cellule`); route();
    } catch (e) { toast(e.message, true); route(); }
  }
  const selCellule = p => h("select", { "aria-label": `Cellule de la pièce ${p.numero}`, style: "height:34px;width:auto;padding:0 6px", onchange: e => affecter(p, e.target.value) },
    h("option", { value: "" }, "—"),
    [1, 2, 3, 4].map(n => { const o = occupe[n]; const pris = o && o.id !== p.id;
      return h("option", { value: n, selected: p.cellule === n, disabled: pris }, pris ? `${n} · ${o.lot} #${o.numero}` : `${n}`); }));
  const ph = l.phase_courante;
  const enSalage = ph && ph.type === "salage_sous_vide";
  const enCm = l.salage_mode === "cm" && l.salage;
  const cols = [["#", 0], ...(enCours ? [["Cellule", 0]] : []), ["Départ", 1], ...(enCm ? [["Épaisseur", 1]] : []), ...(enSalage ? [["Salage", 1], ["Sortie", 1]] : []), ["Pré-sèche", 1], ["Dernier poids", 1], ["Perte", 1], ["Perte sèche", 1], [`Cible −${fmtN(l.objectif_perte_pct)} %`, 1], ...(enCours ? [["Objectif vers", 1], ["", 1]] : [])];
  // Sortie d'une pièce : petite ligne de saisie (date, pesée facultative) sous la pièce
  function ouvrirSortie(p, tr) {
    if (tr.nextSibling && tr.nextSibling.classList?.contains("sortie-form")) return tr.nextSibling.remove();
    const poids = h("input", { inputmode: "decimal", placeholder: "facultatif", style: "width:110px", "aria-label": `Poids de sortie pièce ${p.numero}` });
    const jour = h("input", { type: "date", value: today(), style: "width:auto" });
    async function valider() {
      try {
        const r = await avecControleHausse(force => api(`pieces/${p.id}/sortie`, { method: "POST", body: { date: jour.value, poids_g: num(poids.value) || null, force } }));
        if (!r) return;
        toast(r.toutes_sorties ? `Pièce #${p.numero} sortie. Toutes les pièces sont sorties : tu peux clore le lot (étape « Terminé »).` : `Pièce #${p.numero} sortie`);
        route();
      } catch (e) { toast(e.message, true); }
    }
    tr.after(h("tr", { class: "sortie-form" }, h("td", { colspan: cols.length },
      h("div", { class: "row", style: "justify-content:flex-end" },
        h("span", { class: "sub" }, `Sortir la pièce #${p.numero} de la cave`), jour,
        h("label", { class: "row", style: "gap:6px" }, h("span", { class: "sub" }, "Poids à la sortie (g)"), poids),
        h("button", { type: "button", class: "btn sm pri", onclick: valider }, "Sortir"),
        h("button", { type: "button", class: "btn sm", onclick: () => tr.nextSibling.remove() }, "Annuler")))));
    poids.focus();
  }
  async function annulerSortie(p) {
    try { await api(`pieces/${p.id}/sortie`, { method: "DELETE" }); toast(`Pièce #${p.numero} remise en cave`); route(); } catch (e) { toast(e.message, true); }
  }
  async function changerPhoto() {
    try { if (await envoyerPhoto(`lots/${l.id}/photo`)) route(); } catch (e) { toast(e.message, true); }
  }
  async function retirerPhoto() {
    try { await api(`lots/${l.id}/photo`, { method: "DELETE" }); toast("Photo du lot retirée"); route(); } catch (e) { toast(e.message, true); }
  }
  return [
    scanBandeau(l),     // en premier : visible sans défiler sur le téléphone
    h("div", { class: "hero" + (l.image.source === "illustration" ? " ill" : "") },
      img(l.image.full, `Photo — ${l.recette_nom}`),
      h("div", { class: "hero-actions" },
        h("button", { type: "button", class: "btn sm glass", onclick: changerPhoto }, l.image.source === "lot" ? "Changer la photo" : "Photo du lot"),
        l.image.source === "lot" ? h("button", { type: "button", class: "btn sm glass", onclick: retirerPhoto }, "Retirer") : null),
      l.image.source !== "lot" ? h("span", { class: "hero-note" }, l.image.source === "type" ? `Photo par défaut · ${l.type_libelle}` : "Illustration") : null),
    h("div", { class: "head" },
      h("div", {},
        h("div", { class: "row" }, h("span", { class: "sub" }, `${l.code} · démarré le ${fmtD(l.cree_le.slice(0, 10))}`),
          l.statut === "termine" ? h("span", { class: "pill acc" }, `Terminé le ${fmtD(l.termine_le)}`) : null),
        h("h1", {}, l.type_libelle),
        h("div", { class: "sub" }, h("a", { href: `#/recettes/${l.recette_id}` }, `${l.recette_nom} v${l.recette_version}`), ` · objectif −${fmtN(l.objectif_perte_pct)} % · `,
          l.process_nom ? h("a", { href: `#/process/${l.process_id}` }, `process ${l.process_nom}`) : "étapes libres")),
      h("div", { class: "row" },
        h("a", { class: "btn", href: `api/lots/${l.id}/etiquettes?base=${encodeURIComponent(panelBase())}`, target: "_blank", rel: "noopener", title: "Une étiquette par pièce" }, "Étiquettes QR"),
        h("a", { class: "btn", href: `api/lots/${l.id}/etiquettes?pieces=false&lot=true&base=${encodeURIComponent(panelBase())}`, target: "_blank", rel: "noopener", title: "Une seule étiquette pour tout le lot (sac, bac…)" }, "Étiquette du lot"),
        h("a", { class: "btn", href: `api/lots/${l.id}/pdf`, download: `lot-${l.code}.pdf` }, "Fiche PDF"),
        h("a", { class: "btn", href: `#/lots/${l.id}/modifier` }, "Modifier"),
        h("a", { class: "btn", href: "#/" }, "Retour"))),
    alertesBox(alertes.filter(a => a.lot_id === l.id || !a.lot_id), { lien: false }),
    h("div", { class: "split" },
      h("div", { class: "main" },
        h("section", { class: "panel", style: "overflow-x:auto" },
          h("h2", {}, "Pièces"),
          h("table", {},
            h("thead", {}, h("tr", {}, cols.map(c => h("th", { class: c[1] ? "num" : null }, c[0])))),
            h("tbody", {}, l.pieces.map(p => h("tr", { class: p.sortie_le ? "sortie" : null, title: p.sortie_le ? `Sortie le ${fmtD(p.sortie_le)}` : null },
              h("td", {}, p.numero), enCours ? h("td", {}, p.sortie_le ? h("span", { class: "sub" }, "—") : selCellule(p)) : null, h("td", { class: "num" }, fmtG(p.poids_depart_g)),
              enCm ? h("td", { class: "num" }, p.epaisseur_cm ? `${fmtN(p.epaisseur_cm)} cm` : "—") : null,
              enSalage ? (p.jours_salage ? [h("td", { class: "num" }, `${p.jours_salage} j`), h("td", { class: "num" }, fmtD(addDays(ph.debut.slice(0, 10), p.jours_salage)))]
                : [h("td", { class: "num muted" }, "épaisseur ?"), h("td", { class: "num" }, "—")]) : null,
              h("td", { class: "num" }, p.poids_pre_seche_g ? fmtG(p.poids_pre_seche_g) : "—"),
              h("td", { class: "num" }, p.dernier_poids_g ? [(p.estime ? "≈ " : "") + fmtG(p.dernier_poids_g), h("div", { class: "sub" }, sourceLabel(p))] : "—"),
              h("td", { class: "num" }, h("strong", {}, fmtP(p.perte_pct))),
              h("td", { class: "num" }, fmtP(p.perte_seche_pct)),
              h("td", { class: "num" }, fmtG(p.cible_g)),
              enCours ? h("td", { class: "num" }, p.sortie_le ? h("span", { class: "pill" }, `sortie le ${fmtD(p.sortie_le)}`)
                : p.perte_pct != null && p.perte_pct >= l.objectif_perte_pct ? h("span", { class: "pill acc" }, "atteint")
                : p.fin_estimee ? [fmtD(p.fin_estimee), h("div", { class: "sub" }, `${fmtN(p.vitesse_pct_j, 2)} %/j`)] : "—") : null,
              enCours ? h("td", { class: "num" }, p.sortie_le
                ? h("button", { type: "button", class: "btn sm", title: "Remettre la pièce en cave", onclick: () => annulerSortie(p) }, "Annuler la sortie")
                : h("button", { type: "button", class: "btn sm", title: "La pièce quitte la cave (consommée, donnée…)", onclick: e => ouvrirSortie(p, e.target.closest("tr")) }, "Sortir")) : null))))),
        avecCourbe ? h("section", { class: "panel" }, h("h2", {}, "Courbe de perte"), courbeSVG(cb, pl), legende(cb)) : null,
        avecClimat ? climatPanel(cl, pl) : null,
        l.etapes_suivantes.length ? etapeForm(l) : null,
        planPanel(l),
        commentairesPanel(l),
        l.notes ? h("section", { class: "panel" }, h("h2", {}, "Notes de création"), h("div", { style: "white-space:pre-line" }, l.notes)) : null),
      h("aside", { class: "side" },
        h("section", { class: "panel" },
          h("div", { class: "sub" }, "Poids total de départ"), h("div", { class: "big" }, fmtG(l.poids_total_g)),
          perteMoy(l) != null ? [h("div", { class: "sub" }, "Perte moyenne"), h("div", { class: "big" }, fmtP(perteMoy(l)))] : null,
          l.vitesse_pct_j != null ? [h("div", { class: "sub" }, "Vitesse (7 derniers jours)"), h("div", { class: "big" }, `${fmtN(l.vitesse_pct_j, 2)} %/j`)] : null,
          l.fin_estimee ? [h("div", { class: "sub" }, "Objectif atteint vers (pièce la plus lente, au rythme actuel)"), h("div", { class: "big" }, fmtD(l.fin_estimee))] : null,
          ph && ph.fin_prevue ? [h("div", { class: "sub" }, `Fin ${(PHASES[ph.type] || ph.type).toLowerCase()}`), h("div", { class: "big" }, fmtD(ph.fin_prevue))] : null),
        l.melee_g && !l.commune ? h("section", { class: "panel" },
          h("div", { class: "sub" }, "Viande brute"), h("div", { class: "big" }, fmtG(l.melee_g)),
          l.rendement_pct != null ? h("div", { class: "sub" }, `Rendement ${fmtN(l.rendement_pct)} % (pièces / brut)`) : null) : null,
        l.temps_prep_min || l.recette_temps_prep_min ? h("section", { class: "panel" },
          h("div", { class: "sub" }, "Temps de préparation"), h("div", { class: "big" }, fmtDuree(l.temps_prep_min || l.recette_temps_prep_min)),
          l.temps_prep_min ? null : h("div", { class: "sub" }, "indiqué par la recette")) : null,
        l.commune ? h("section", { class: "panel" },
          h("div", { class: "sub" }, "Fabrication commune"), h("div", { class: "big" }, `${l.melee_pieces ? l.melee_pieces + " pièces · " : ""}${fmtG(l.melee_g)}`),
          h("div", { class: "sub" }, `${l.pieces.length} pièce${l.pieces.length > 1 ? "s" : ""} suivie${l.pieces.length > 1 ? "s" : ""} ici`),
          l.participants ? h("div", { style: "margin-top:6px" }, `Avec ${l.participants}`) : null) : null,
        compositionPanel(l.composition, l.quantites_pour_g, l.commune),
        quantitesPanel(l.quantites, l.quantites_pour_g, l.commune, !!l.melee_g))),
  ];
}

/* Étapes faites, en cours et à venir (prévisions du process), avec correction des dates. */
function planPanel(l) {
  const box = h("div", { class: "plan" });
  function ligne(p) {
    const ph = p.phase_id ? l.phases.find(x => x.id === p.phase_id) : null;
    const etat = { fait: "✓", en_cours: "●", a_venir: "○" }[p.statut];
    const dates = p.debut ? `${fmtD(p.debut)} → ${p.fin ? (p.prevu ? `${p.statut === "a_venir" ? "" : "prévu "}${fmtD(p.fin)}` : fmtD(p.fin)) : (p.statut === "en_cours" ? "en cours" : "?")}` : "date à venir";
    const row = h("div", { class: "plan-row " + p.statut },
      h("span", { class: "plan-dot", "aria-hidden": "true" }, etat),
      h("div", { style: "flex:1;min-width:0" },
        h("div", { class: "row", style: "gap:8px" }, h("strong", {}, p.libelle), h("span", { class: "sub" }, dates),
          p.statut === "a_venir" ? h("span", { class: "pill" }, "prévision") : null,
          ph && ph.bois ? h("span", { class: "pill" }, ph.bois) : null, ph && ph.duree_h ? h("span", { class: "pill" }, `${fmtN(ph.duree_h)} h`) : null),
        ph && ph.notes ? h("div", { class: "sub" }, ph.notes) : null,
        p.consigne ? h("div", { class: "sub" }, p.consigne) : null),
      ph ? h("button", { type: "button", class: "btn sm", onclick: () => row.replaceWith(edition(ph, row)) }, "Corriger") : null);
    return row;
  }
  function edition(ph, row) {
    const f = h("form", { class: "plan-edit", onsubmit: async e => {
      e.preventDefault();
      const body = { debut: f.debut.value, fin: f.fin ? f.fin.value || null : null, fin_prevue: f.prevue ? f.prevue.value || null : ph.fin_prevue, notes: f.notes.value || null };
      try { await api(`phases/${ph.id}`, { method: "PUT", body }); toast("Étape corrigée"); route(); } catch (err) { toast(err.message, true); }
    } },
      h("strong", {}, ph.libelle),
      h("div", { class: "fields" },
        h("label", {}, "Début", h("input", { type: "date", name: "debut", value: ph.debut.slice(0, 10), required: true })),
        ph.fin ? h("label", {}, "Fin", h("input", { type: "date", name: "fin", value: ph.fin.slice(0, 10) }))
          : h("label", {}, "Fin prévue", h("input", { type: "date", name: "prevue", value: ph.fin_prevue ? ph.fin_prevue.slice(0, 10) : "" })),
        h("label", {}, "Notes", h("input", { name: "notes", value: ph.notes || "" }))),
      h("div", { class: "row" }, h("button", { class: "btn sm pri", type: "submit" }, "Enregistrer"),
        h("button", { class: "btn sm", type: "button", onclick: () => f.replaceWith(row) }, "Annuler")));
    return f;
  }
  box.append(...l.plan.map(ligne));
  if (l.statut === "termine") box.append(h("div", { class: "plan-row fait" }, h("span", { class: "plan-dot" }, "✓"), h("strong", {}, `Terminé le ${fmtD(l.termine_le)}`)));
  return h("section", { class: "panel" }, h("h2", {}, "Étapes"), box);
}

/* Journal du lot : observations pendant le process, problèmes, dégustations notées après. */
function commentairesPanel(l) {
  const st = { categorie: l.statut === "termine" ? "degustation" : "observation", note: null, edit: null };
  const liste = h("div", { class: "journal" });
  const form = h("form", { class: "journal-form" });
  function item(c) {
    return h("div", { class: "com " + c.categorie },
      h("div", { class: "row", style: "gap:8px" },
        h("span", { class: "pill" + (c.categorie === "probleme" ? " warn" : c.categorie === "degustation" ? " acc" : "") }, CAT_COM[c.categorie]),
        h("span", { class: "sub" }, `${fmtD(c.date)}${c.etape ? " · " + c.etape : ""}${c.piece_numero ? ` · pièce #${c.piece_numero}` : ""}`),
        c.note ? h("span", { class: "stars", "aria-label": `${c.note} sur 5` }, etoiles(c.note)) : null,
        h("span", { style: "margin-left:auto;display:flex;gap:6px" },
          h("button", { type: "button", class: "btn sm", onclick: () => { st.edit = c; st.categorie = c.categorie; st.note = c.note; draw(); form.scrollIntoView({ block: "center" }); } }, "Modifier"),
          h("button", { type: "button", class: "btn sm danger", "aria-label": "Supprimer le commentaire", onclick: async () => {
            if (!confirm("Supprimer ce commentaire ?")) return;
            try { await api(`commentaires/${c.id}`, { method: "DELETE" }); route(); } catch (e) { toast(e.message, true); } } }, "×"))),
      h("div", { style: "white-space:pre-line" }, c.texte));
  }
  function draw() {
    const c = st.edit;
    form.replaceChildren(...[
      h("div", { class: "fields" },
        h("label", {}, "Type", h("select", { name: "categorie", onchange: e => { st.categorie = e.target.value; if (st.categorie !== "degustation") st.note = null; draw(); } },
          Object.entries(CAT_COM).map(([k, v]) => h("option", { value: k, selected: k === st.categorie }, v)))),
        h("label", {}, "Date", h("input", { type: "date", name: "date", value: c ? c.date : today() })),
        h("label", {}, "Pièce", h("select", { name: "piece" }, h("option", { value: "" }, "Tout le lot"),
          l.pieces.map(p => h("option", { value: p.id, selected: c && c.piece_id === p.id }, `#${p.numero}`))))),
      st.categorie === "degustation" ? h("div", { class: "row", role: "radiogroup", "aria-label": "Note sur 5" }, h("span", { class: "sub" }, "Note"),
        [1, 2, 3, 4, 5].map(n => h("button", { type: "button", class: "star" + (st.note >= n ? " on" : ""), "aria-label": `${n} sur 5`, "aria-pressed": String(st.note === n),
          onclick: () => { st.note = st.note === n ? null : n; draw(); } }, "★"))) : null,
      h("textarea", { name: "texte", required: true, "aria-label": "Commentaire", value: c ? c.texte : "",
        placeholder: st.categorie === "degustation" ? "Sel, texture, goût, couleur, croûte…" : st.categorie === "probleme" ? "Ce qui ne va pas, sur quelle pièce, ce que tu as fait…" : "Fleur, odeur, fermeté, conditions de cave…" }),
      h("div", { class: "row" }, h("button", { class: "btn pri sm", type: "submit" }, c ? "Enregistrer" : "Ajouter"),
        c ? h("button", { class: "btn sm", type: "button", onclick: () => { st.edit = null; draw(); } }, "Annuler") : null)].filter(Boolean));
  }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const body = { texte: form.texte.value, categorie: st.categorie, note: st.categorie === "degustation" ? st.note : null,
      piece_id: form.piece.value ? +form.piece.value : null, date: form.date.value || null };
    try {
      await api(st.edit ? `commentaires/${st.edit.id}` : `lots/${l.id}/commentaires`, { method: st.edit ? "PUT" : "POST", body });
      toast(st.edit ? "Commentaire modifié" : "Commentaire ajouté"); route();
    } catch (err) { toast(err.message, true); }
  });
  liste.append(...(l.commentaires.length ? [...l.commentaires].reverse().map(item) : [h("div", { class: "sub" }, "Aucun commentaire pour l'instant.")]));
  draw();
  return h("section", { class: "panel" }, h("h2", {}, `Journal · ${l.commentaires.length} commentaire${l.commentaires.length > 1 ? "s" : ""}`), form, liste);
}

function etapeForm(l) {
  const st = { type: l.etapes_suivantes[0], date: today() };
  const extra = h("div", { style: "display:flex;flex-direction:column;gap:14px" });
  const titre = { seche: "Pesée pré-sèche (référence de la perte en sèche)", termine: "Pesée finale" };

  function draw() {
    const kids = [];
    if (st.type === "fumage") kids.push(h("div", { class: "fields" },
      h("label", {}, "Bois", h("input", { name: "bois", placeholder: "ex. hêtre + genévrier" })),
      h("label", {}, "Durée (h)", h("input", { name: "duree", inputmode: "decimal", placeholder: "ex. 12" }))));
    if (titre[st.type]) kids.push(h("div", {}, h("h2", {}, titre[st.type]),
      h("div", { class: "fields" }, l.pieces.map(p => h("label", {}, `Pièce #${p.numero}${p.dernier_poids_g ? ` · dernier ${fmtG(p.dernier_poids_g)}` : ` · départ ${fmtG(p.poids_depart_g)}`}`,
        h("input", { name: `p${p.id}`, inputmode: "decimal", placeholder: "g" }))))));
    if (!titre[st.type] && (ETAPES.find(t => t.code === st.type) || {}).pesee) kids.push(h("div", {}, h("h2", {}, "Pesée"),
      h("div", { class: "fields" }, l.pieces.map(p => h("label", {}, `Pièce #${p.numero}${p.dernier_poids_g ? ` · dernier ${fmtG(p.dernier_poids_g)}` : ""}`,
        h("input", { name: `p${p.id}`, inputmode: "decimal", placeholder: "g" }))))));
    kids.push(h("label", {}, "Notes d'étape", h("input", { name: "enotes", placeholder: "facultatif" })));
    extra.replaceChildren(...kids);
  }

  async function submit(e) {
    e.preventDefault();
    const f = e.target, pesees = {};
    for (const p of l.pieces) { const g = f[`p${p.id}`] ? num(f[`p${p.id}`].value) : null; if (g) pesees[p.id] = g; }
    const body = { type: st.type, date: st.date, pesees, notes: f.enotes.value || null,
      bois: f.bois ? f.bois.value || null : null, duree_h: f.duree ? num(f.duree.value) : null };
    if (st.type === "termine" && !confirm("Clore ce lot ?")) return;
    try {
      const r = await avecControleHausse(force => api(`lots/${l.id}/etapes`, { method: "POST", body: { ...body, force } }));
      if (r) { toast(st.type === "termine" ? "Lot terminé" : `Étape : ${PHASES[st.type]}`); route(); }
    } catch (err) { toast(err.message, true); }
  }

  draw();
  async function quitterProcess() {
    if (!confirm(`Quitter le process « ${l.process_nom} » ? Les étapes suivantes de ce lot se choisiront librement.`)) return;
    try { await api(`lots/${l.id}/process`, { method: "PUT", body: { process_id: null } }); toast("Lot en étapes libres"); route(); }
    catch (err) { toast(err.message, true); }
  }
  const imposee = l.process && l.phase_courante && l.phase_courante.process_ordre != null;
  const prochaine = imposee ? l.plan.find(p => p.statut === "a_venir") : null;
  const aVenir = l.plan.filter(p => p.statut === "a_venir");
  function sauteTexte(code) {
    const k = aVenir.findIndex(p => p.code === code);
    return k > 0 ? ` — sauter ${aVenir.slice(0, k).map(p => p.libelle.toLowerCase()).join(", ")}` : "";
  }
  return h("form", { class: "panel", onsubmit: submit },
    h("h2", {}, imposee ? "Étape suivante du process" : "Passer à l'étape suivante"),
    imposee ? h("div", { class: "sub" }, prochaine ? `Process ${l.process_nom} : prochaine étape « ${prochaine.libelle} »${prochaine.consigne ? ` — ${prochaine.consigne}` : ""}. Pour sauter une étape, choisis une étape plus loin dans la liste.` : `Process ${l.process_nom} : toutes les étapes sont faites.`, " ",
      h("a", { href: "javascript:void 0", onclick: quitterProcess }, "Quitter le process")) : null,
    h("div", { class: "fields" },
      h("label", {}, "Étape", h("select", { onchange: e => { st.type = e.target.value; draw(); } },
        l.etapes_suivantes.map((t, i) => h("option", { value: t }, t === "termine" ? "Terminer le lot" : PHASES[t] + (imposee && i ? sauteTexte(t) : ""))))),
      h("label", {}, "Date", h("input", { type: "date", value: st.date, onchange: e => (st.date = e.target.value) }))),
    extra,
    h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Valider l'étape")));
}

async function cellulesPanel() {
  let cel;
  try { cel = await api("cellules"); } catch { return null; }
  async function collecter() {
    try { const r = await api("cellules/collecter", { method: "POST" }); toast(r.ha ? `${r.nouvelles} nouvelle${r.nouvelles > 1 ? "s" : ""} mesure${r.nouvelles > 1 ? "s" : ""}` : "Home Assistant non joignable"); route(); }
    catch (e) { toast(e.message, true); }
  }
  return h("section", { class: "panel" },
    h("div", { class: "row", style: "justify-content:space-between" }, h("h2", { style: "margin:0" }, "Cellules de charge"),
      h("button", { type: "button", class: "btn sm", onclick: collecter }, "Collecter maintenant")),
    !cel.ha ? h("div", { class: "alert" }, "Home Assistant non joignable : les cellules ne sont pas lues (normal hors Home Assistant).") : null,
    h("div", { class: "grid", style: "grid-template-columns:repeat(auto-fill,minmax(220px,1fr))" }, cel.cellules.map(c => h("div", { class: "card", style: "background:var(--bg)" },
      h("div", { class: "row", style: "justify-content:space-between" }, h("strong", {}, `Cellule ${c.cellule}`),
        c.direct && !isNaN(parseFloat(c.direct.etat)) ? h("span", { class: "pill" }, `${fmtN(parseFloat(c.direct.etat), 0)} ${c.direct.unite || "g"}`) : h("span", { class: "pill warn" }, c.direct ? c.direct.etat : "pas de valeur")),
      c.piece ? h("a", { href: `#/lots/${c.piece.lot_id}` }, `${c.piece.recette} · ${c.piece.lot} #${c.piece.numero}`) : h("span", { class: "sub" }, "Libre — affecter une pièce depuis la fiche d'un lot"),
      c.piece && c.piece.derniere_mesure ? h("span", { class: "sub" }, `dernière mesure ${fmtG(c.piece.derniere_mesure.poids_g)} · ${fmtD(c.piece.derniere_mesure.horodatage.slice(0, 10))} ${c.piece.derniere_mesure.horodatage.slice(11, 16)}`) : null,
      h("span", { class: "sub", style: "word-break:break-all" }, c.entite || "entité non configurée")))),
    h("div", { class: "sub" }, `Collecte automatique toutes les ${cel.intervalle} s.`));
}

async function viewCave() {
  const lots = (await api("lots")).filter(l => l.statut !== "termine");
  const panneauCellules = await cellulesPanel();
  const st = { date: today() };
  async function submit(e) {
    e.preventDefault();
    const pesees = [];
    for (const l of lots) for (const p of l.pieces) { if (p.sortie_le) continue; const g = num(e.target[`p${p.id}`].value); if (g) pesees.push({ piece_id: p.id, poids_g: g }); }
    if (!pesees.length) return toast("Aucun poids saisi", true);
    try {
      const r = await avecControleHausse(force => api("pesees", { method: "POST", body: { pesees, date: st.date, force } }));
      if (r) { toast(`${r.enregistrees} pesée${r.enregistrees > 1 ? "s" : ""} enregistrée${r.enregistrees > 1 ? "s" : ""}`); route(); }
    } catch (err) { toast(err.message, true); }
  }
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Tour de cave"),
      h("div", { class: "sub" }, "Pesées manuelles de toutes les pièces en cours. Laisse vide ce que tu ne pèses pas."))),
    panneauCellules,
    lots.length ? h("form", { class: "panel", onsubmit: submit },
      h("div", { class: "fields" }, h("label", {}, "Date des pesées", h("input", { type: "date", value: st.date, onchange: e => (st.date = e.target.value) }))),
      lots.map(l => h("div", { style: "overflow-x:auto" },
        h("h2", {}, `${l.type_libelle} · ${l.recette_nom} `, h("span", { class: "sub" }, `${l.code} · ${PHASES[l.phase_courante?.type] || ""}`)),
        h("table", {},
          h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", { class: "num" }, "Départ"), h("th", { class: "num" }, "Dernier poids"), h("th", { class: "num" }, "Perte"), h("th", { class: "num" }, "Cible"), h("th", { class: "num" }, "Nouveau poids (g)"))),
          h("tbody", {}, l.pieces.map(p => h("tr", { class: p.sortie_le ? "sortie" : null },
            h("td", {}, p.numero), h("td", { class: "num" }, fmtG(p.poids_depart_g)),
            h("td", { class: "num" }, p.dernier_poids_g ? `${p.estime ? "≈ " : ""}${fmtG(p.dernier_poids_g)} · ${sourceLabel(p)}` : "—"),
            h("td", { class: "num" }, fmtP(p.perte_pct)), h("td", { class: "num" }, fmtG(p.cible_g)),
            h("td", { class: "num" }, p.sortie_le ? h("span", { class: "sub" }, `sortie le ${fmtD(p.sortie_le)}`)
              : h("input", { name: `p${p.id}`, inputmode: "decimal", style: "width:120px;margin-left:auto", "aria-label": `Poids ${l.code} pièce ${p.numero}` })))))))),
      h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Enregistrer les pesées")))
      : h("div", { class: "empty" }, "Aucun lot en cours."),
  ];
}

function sourceLabel(p) {
  const d = p.derniere_pesee ? `${fmtD(p.derniere_pesee.slice(0, 10))}${p.derniere_pesee.length > 10 ? " " + p.derniere_pesee.slice(11, 16) : ""}` : "";
  if (p.source_dernier === "cellule") return `cellule ${p.cellule || ""} · ${d}`;
  if (p.source_dernier === "estimation") return "estimé (témoins)";
  return d;
}

const COULEURS = ["#E07A4F", "#8FB8E0", "#9CCB96", "#E8B04A", "#C792EA", "#F28FAD", "#7FD1C7", "#D9C27A"];
const coulPiece = n => COULEURS[(n - 1) % COULEURS.length];
function courbeSVG(cb, pl) {
  const W = 640, H = 240, L = 44, R = 44, T = 12, B = 28;
  const { t0, t1, t } = pl || plageCourbes(cb, null, cb.debut);
  const yMax = Math.ceil(Math.max(cb.objectif + 5, ...cb.series.flatMap(s => s.points.map(p => p[1])), ...cb.pesees.map(p => p.perte)) / 10) * 10;
  const X = v => L + (v - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - v / yMax) * (H - T - B);
  let g = "";
  for (let v = 0; v <= yMax; v += 10) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#3A2E25"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#B5A99C" font-size="11">${v} %</text>`;
  const jours = (t1 - t0) / 86400000, pas = jours > 60 ? 14 : jours > 20 ? 7 : jours > 8 ? 2 : 1;
  for (let d = 0; d <= jours; d += pas) { const x = X(t0 + d * 86400000);
    g += `<text x="${x}" y="${H - 8}" text-anchor="middle" fill="#B5A99C" font-size="11">J${d}</text>`; }
  g += `<line x1="${L}" x2="${W - R}" y1="${Y(cb.objectif)}" y2="${Y(cb.objectif)}" stroke="#9CCB96" stroke-dasharray="5 5"/>`;
  g += `<text x="${W - R}" y="${Y(cb.objectif) - 5}" text-anchor="end" fill="#9CCB96" font-size="11">objectif ${cb.objectif} %</text>`;
  // pesées manuelles : une ligne fine pointillée par pièce, dans la couleur de la pièce
  const parPiece = {};
  for (const p of cb.pesees) (parPiece[p.numero] ||= []).push(p);
  for (const [n, ps] of Object.entries(parPiece)) {
    if (ps.length < 2 || cb.series.some(s => s.numero == n)) continue;
    const pts = ps.sort((a, b) => t(a.le) - t(b.le)).map(p => `${X(t(p.le)).toFixed(1)},${Y(p.perte).toFixed(1)}`).join(" ");
    g += `<polyline points="${pts}" fill="none" stroke="${coulPiece(+n)}" stroke-width="1.6" stroke-dasharray="4 3" stroke-linejoin="round"/>`;
    const d = ps[ps.length - 1];
    g += `<text x="${X(t(d.le)) + 7}" y="${Y(d.perte) + 4}" fill="${coulPiece(+n)}" font-size="11" font-weight="600">#${n}</text>`;
  }
  cb.series.forEach(s => {
    const pts = s.points.map(p => `${X(t(p[0])).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ");
    g += `<polyline points="${pts}" fill="none" stroke="${coulPiece(s.numero)}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const d = s.points[s.points.length - 1];
    if (d) g += `<text x="${X(t(d[0])) + 4}" y="${Y(d[1]) + 4}" fill="${coulPiece(s.numero)}" font-size="11" font-weight="600">#${s.numero}</text>`;
  });
  // courbe type : allure habituelle d'une sèche jusqu'à l'objectif, pour comparer
  if (cb.reference) {
    const pts = cb.reference.points.map(p => `${X(t(p[0])).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ");
    g = `<polyline points="${pts}" fill="none" stroke="#CFC6B8" stroke-opacity=".28" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"><title>Courbe type : objectif en ${Math.round(cb.reference.duree_j / 7)} semaines de sèche</title></polyline>` + g;
  }
  // projection par pièce : depuis sa dernière mesure (cellule ou pesée), à sa vitesse des 7 derniers jours
  for (const pr of cb.projections || []) {
    g += `<line x1="${X(t(pr.depuis[0]))}" y1="${Y(pr.depuis[1])}" x2="${X(t(pr.fin))}" y2="${Y(cb.objectif)}" stroke="${coulPiece(pr.numero)}" stroke-opacity=".55" stroke-width="1.8" stroke-dasharray="2 5" stroke-linecap="round"/>`;
    g += `<circle cx="${X(t(pr.fin))}" cy="${Y(cb.objectif)}" r="3" fill="none" stroke="${coulPiece(pr.numero)}" stroke-width="1.5"><title>Pièce #${pr.numero} : objectif vers le ${fmtD(pr.fin.slice(0, 10))}</title></circle>`;
  }
  for (const p of cb.pesees) g += `<circle cx="${X(t(p.le))}" cy="${Y(p.perte)}" r="4" fill="${coulPiece(p.numero)}" stroke="#17130F" stroke-width="1.2"><title>Pièce #${p.numero} : ${fmtN(p.perte)} %</title></circle>`;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", "100%");
  svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Courbe de perte en pourcentage depuis le début du lot");
  svg.innerHTML = g;
  return svg;
}
function legende(cb) {
  return h("div", { class: "row sub" },
    [...new Set([...cb.series.map(s => s.numero), ...cb.pesees.map(p => p.numero)])].sort((a, b) => a - b).map(n =>
      h("span", { style: `color:${coulPiece(n)}` }, cb.series.some(s => s.numero === n) ? `━ pièce #${n} (cellule)` : `● pièce #${n} (pesées)`)),
    (cb.projections || []).length ? h("span", {}, "┈ projection de chaque pièce (vitesse des 7 derniers jours)") : null,
    cb.reference ? h("span", { style: "color:#CFC6B8" }, `▬ courbe type (objectif en ${fmtN(cb.reference.duree_j / 7, 1)} sem. de sèche)`) : null,
    h("span", { style: "color:#9CCB96" }, "┅ objectif"));
}

function dureeTexte(e) {
  const mini = e.duree_min ? ` · min ${fmtN(e.duree_min)} j` : "";
  return { fixe: `${fmtN(e.duree_valeur)} j`, salage: "durée de salage de la recette", par_kg: `${fmtN(e.duree_valeur)} j/kg`,
    objectif: "jusqu'à l'objectif de perte", libre: "durée libre" }[e.duree_mode] + mini;
}

/* Temps de préparation saisi à la main : « 2h30 », « 2 h », « 45 » (minutes). */
function lireDuree(v) {
  const t = String(v || "").trim().toLowerCase().replace(",", ".");
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)\s*h\s*(\d+)?\s*(?:min|mn)?$/);
  if (m) return Math.round(parseFloat(m[1]) * 60 + (m[2] ? +m[2] : 0));
  const n = t.match(/^(\d+)\s*(?:min|mn)?$/);
  return n ? +n[1] : NaN;
}
const fmtDuree = m => m == null ? "" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`;

/* Viande du lot : poids brut (toute la mêlée si fabrication commune), temps de préparation, fabrication commune. */
function viandeFields(st, onchange) {
  const box = h("div", { class: "fields" });
  function draw() {
    box.style.display = st.commune ? "" : "none";
    box.replaceChildren(
      h("label", {}, "Nombre total de pièces", h("input", { inputmode: "numeric", value: st.meleeN, placeholder: "ex. 25", oninput: e => { st.meleeN = e.target.value; onchange(); } })),
      h("label", { style: "flex:2 1 260px" }, "Participants", h("input", { value: st.participants, placeholder: "ex. Paul, Marie, Jean", oninput: e => { st.participants = e.target.value; } })));
  }
  draw();
  const prep = h("input", { name: "prep", value: st.prep, placeholder: "ex. 2h30", oninput: e => { st.prep = e.target.value; st.prepSaisi = true; } });
  st.majPrep = v => { if (!st.prepSaisi) { st.prep = v; prep.value = v; } };
  return h("div", { style: "display:flex;flex-direction:column;gap:10px" },
    h("div", { class: "fields" },
      h("label", {}, "Poids brut de viande (g)", h("input", { inputmode: "decimal", value: st.melee, placeholder: "facultatif, ex. 11500", oninput: e => { st.melee = e.target.value; onchange(); } })),
      h("label", {}, "Temps de préparation", prep)),
    h("div", { class: "sub" }, "Poids brut : la viande pesée avant préparation (maigre + gras). S'il est saisi, les quantités d'ingrédients et la composition sont calculées dessus ; sinon sur le poids des pièces."),
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: st.commune, onchange: e => { st.commune = e.target.checked; draw(); onchange(); } }),
      "Fabrication commune : la mêlée est faite à plusieurs, je ne suis ici que mes pièces"),
    box);
}
function viandeBody(st) {
  const brut = num(st.melee) > 0 ? num(st.melee) : null, commune = st.commune && !!brut, prep = lireDuree(st.prep);
  if (Number.isNaN(prep)) throw new Error("Temps de préparation : écris par exemple 2h30 ou 45 (minutes)");
  return { melee_g: brut, commune, melee_pieces: commune && num(st.meleeN) ? Math.round(num(st.meleeN)) : null,
    participants: commune ? st.participants.trim() || null : null, temps_prep_min: prep };
}

function compositionPanel(compo, base, commune) {
  if (!compo || !compo.length) return null;
  return h("section", { class: "panel" },
    h("h2", {}, `Viande${base ? ` pour ${fmtG(base)}` : ""}${commune ? " de mêlée" : ""}`),
    h("table", {}, h("tbody", {}, compo.map(x => h("tr", {},
      h("td", {}, x.nom), h("td", { class: "num muted" }, `${fmtN(x.pct)} %`),
      h("td", { class: "num" }, base ? h("strong", {}, fmtG(base * x.pct / 100)) : "—"))))));
}

function quantitesPanel(qs, total, commune, brut) {
  return h("section", { class: "panel" },
    h("h2", {}, `Quantités pour ${fmtG(total || 0)}${commune ? " de mêlée" : brut ? " de viande brute" : ""}`),
    qs.length ? h("table", {}, h("tbody", {}, qs.map(q => h("tr", {},
      h("td", {}, q.nom), h("td", { class: "num muted" }, `${fmtN(q.g_par_kg)} g/kg`), h("td", { class: "num" }, h("strong", {}, `${fmtN(q.quantite_g)} g`))))))
      : h("div", { class: "sub" }, "Aucun ingrédient dans la recette."));
}

async function viewLotNew() {
  const [recettes, procs] = await Promise.all([api("recettes"), api("process")]);
  if (!recettes.length) return [h("h1", {}, "Nouveau lot"), h("div", { class: "empty" }, "Aucune recette. ", h("a", { href: "#/recettes/nouveau" }, "Créer une recette"))];
  const actifs = procs.filter(p => p.actif);
  const procDefaut = r => r.process_id || (actifs.find(p => p.produit_type_id === r.produit_type_id) || {}).id || "";
  const st = { recette: recettes[0], debut: today(), pieces: [{ poids: "", ep: "" }], process: procDefaut(recettes[0]), commune: false, melee: "", meleeN: "", participants: "", prep: fmtDuree(recettes[0].temps_prep_min) };
  const piecesBox = h("div", { style: "display:flex;flex-direction:column;gap:8px" });
  const side = h("aside", { class: "side" });
  const selProc = h("select", { name: "process", onchange: e => { st.process = e.target.value ? +e.target.value : ""; refresh(); } });
  function drawProc() {
    selProc.replaceChildren(h("option", { value: "" }, "Aucun — étapes au choix"),
      ...actifs.map(p => h("option", { value: p.id, selected: p.id === st.process }, `${p.nom}${p.type_libelle ? ` (${p.type_libelle})` : ""}`)));
  }
  const selRec = h("select", { onchange: e => { st.recette = recettes.find(r => r.id == e.target.value); st.process = procDefaut(st.recette); st.majPrep?.(fmtDuree(st.recette.temps_prep_min)); drawProc(); drawPieces(); refresh(); } },
    recettes.map(r => h("option", { value: r.id }, `${r.type_libelle} — ${r.nom} (v${r.version})`)));
  const enCm = () => st.recette.salage_mode === "cm" && !!st.recette.jours_salage_par_cm;

  function drawPieces(focusLast) {
    piecesBox.replaceChildren(...st.pieces.map((v, i) => h("div", { class: "row" },
      h("span", { class: "muted", style: "width:28px" }, `#${i + 1}`),
      h("input", { type: "text", inputmode: "decimal", placeholder: "Poids en g", value: v.poids, style: "max-width:150px", "aria-label": `Poids pièce ${i + 1} en grammes`,
        oninput: e => { v.poids = e.target.value; refresh(); },
        onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); st.pieces.push({ poids: "", ep: "" }); drawPieces(true); } } }),
      h("span", { class: "muted" }, "g"),
      enCm() ? [h("input", { type: "text", inputmode: "decimal", placeholder: "Épaisseur", value: v.ep, style: "max-width:110px", "aria-label": `Épaisseur pièce ${i + 1} en cm`,
        oninput: e => { v.ep = e.target.value; refresh(); },
        onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); st.pieces.push({ poids: "", ep: "" }); drawPieces(true); } } }), h("span", { class: "muted" }, "cm")] : null,
      st.pieces.length > 1 ? h("button", { type: "button", class: "btn sm icon", "aria-label": `Retirer la pièce ${i + 1}`, onclick: () => { st.pieces.splice(i, 1); drawPieces(); refresh(); } }, "×") : null)));
    if (focusLast) piecesBox.querySelector("div:last-child input").focus();
  }

  function refresh() {
    const r = st.recette, ps = st.pieces.map(p => ({ poids: num(p.poids), ep: num(p.ep) })).filter(p => p.poids > 0);
    const poids = ps.map(p => p.poids), total = poids.reduce((a, b) => a + b, 0);
    const brut = num(st.melee) > 0 ? num(st.melee) : null, melee = st.commune ? brut : null, base = brut || total;
    const qs = r.ingredients.map(l => ({ nom: l.nom, g_par_kg: l.g_par_kg, quantite_g: Math.round(l.g_par_kg * base / 100) / 10 }));
    let salage = null;
    const regle = regleSalage(r);
    if (regle && ps.length) {
      const js = ps.map(p => joursSalage(r, p.poids, p.ep)).filter(j => j != null);
      salage = [h("div", { class: "sub" }, `Salage sous vide · ${regle}`),
        js.length ? h("div", { class: "big" }, `${Math.max(...js)} j → ${fmtD(addDays(st.debut, Math.max(...js)))}`) : h("div", { class: "sub" }, "Saisis l'épaisseur des pièces pour calculer la durée.")];
    }
    const pr = actifs.find(p => p.id === st.process);
    const etapesProc = pr ? h("section", { class: "panel" }, h("h2", {}, `Process ${pr.nom}`),
      h("ol", { class: "steps" }, pr.etapes.map(e => h("li", {}, h("strong", {}, e.libelle), h("span", { class: "sub" }, ` · ${dureeTexte(e)}`))))) : null;
    side.replaceChildren(...[
      h("section", { class: "panel" },
        brut ? [h("div", { class: "sub" }, melee ? `Mêlée commune${num(st.meleeN) ? ` · ${Math.round(num(st.meleeN))} pièces` : ""}` : "Viande brute"), h("div", { class: "big" }, fmtG(brut)),
          !melee && total ? h("div", { class: "sub" }, `Rendement ${fmtN(total / brut * 100)} % (pièces / brut)`) : null] : null,
        h("div", { class: "sub" }, `${poids.length} pièce${poids.length > 1 ? "s" : ""} ${melee ? "suivie" + (poids.length > 1 ? "s" : "") + " ici" : "· poids total"}`), h("div", { class: "big" }, fmtG(total)),
        h("div", { class: "sub" }, `Cible −${fmtN(r.objectif_perte_pct)} %`), h("div", { class: "big" }, fmtG(total * (1 - r.objectif_perte_pct / 100))),
        salage),
      etapesProc,
      compositionPanel(r.composition, base, !!melee),
      quantitesPanel(qs, base, !!melee, !!brut),
      r.alertes.length ? h("div", { class: "alert" }, r.alertes.join(" · ")) : null].filter(Boolean));
  }

  async function submit(e) {
    e.preventDefault();
    const pieces = st.pieces.map(p => ({ poids_g: num(p.poids), epaisseur_cm: enCm() ? num(p.ep) : null })).filter(p => p.poids_g != null);
    if (!pieces.length) return toast("Saisis au moins une pièce", true);
    if (enCm() && pieces.some(p => !p.epaisseur_cm) && !confirm("Épaisseur manquante pour certaines pièces : leur durée de salage ne sera pas calculée. Continuer ?")) return;
    try {
      const lot = await api("lots", { method: "POST", body: { recette_id: st.recette.id, debut: st.debut, pieces, process_id: st.process || null, notes: e.target.notes.value || null, ...viandeBody(st) } });
      toast(`Lot ${lot.code} créé`); location.hash = `#/lots/${lot.id}`;
    } catch (err) { toast(err.message, true); }
  }

  drawProc(); drawPieces(); refresh();
  return [
    h("div", { class: "head" }, h("h1", {}, "Nouveau lot")),
    h("div", { class: "split" },
      h("form", { class: "panel main", onsubmit: submit },
        h("div", { class: "fields" },
          h("label", {}, "Recette", selRec),
          h("label", {}, "Date de début", h("input", { type: "date", value: st.debut, required: true, onchange: e => { st.debut = e.target.value; refresh(); } })),
          h("label", {}, "Process", selProc)),
        h("div", {}, h("h2", {}, "Pièces — poids avant salage"), h("div", { class: "sub", style: "margin:-6px 0 12px" }, "Entrée ajoute une ligne. L'épaisseur est demandée quand la recette sale en jours par cm."), piecesBox),
        h("button", { type: "button", class: "btn", style: "align-self:flex-start", onclick: () => { st.pieces.push({ poids: "", ep: "" }); drawPieces(true); } }, "+ Ajouter une pièce"),
        viandeFields(st, refresh),
        h("label", {}, "Notes", h("textarea", { name: "notes", placeholder: "Origine de la viande, boucher, remarques…" })),
        h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Créer le lot"), h("a", { class: "btn", href: "#/" }, "Annuler"))),
      side),
  ];
}

async function viewRecettes() {
  const rs = await api("recettes");
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, "Recettes"), h("div", { class: "sub" }, "Une recette se corrige sur place. Pour garder l'ancienne recette telle quelle sur les lots déjà faits, enregistre une nouvelle version.")),
      h("a", { class: "btn pri", href: "#/recettes/nouveau" }, "Nouvelle recette")),
    rs.length ? h("div", { class: "grid" }, rs.map(r => h("a", { class: "card", href: `#/recettes/${r.id}` },
      h("div", { class: "row" }, h("span", { class: "pill" }, r.type_libelle), h("span", { class: "sub" }, `v${r.version} · ${r.nb_lots} lot${r.nb_lots > 1 ? "s" : ""}`),
        r.alertes.length ? h("span", { class: "pill warn" }, "dose max dépassée") : null),
      h("div", { class: "t" }, r.nom),
      h("div", { class: "sub" }, [`objectif −${fmtN(r.objectif_perte_pct)} %`,
        regleSalage(r) ? `salage ${regleSalage(r)}` : null,
        r.seche_temp_c != null ? `${fmtN(r.seche_temp_c)} °C` : null, r.seche_hr_pct != null ? `${fmtN(r.seche_hr_pct, 0)} % HR` : null].filter(Boolean).join(" · ")),
      h("div", { class: "sub" }, r.ingredients.map(i => `${i.nom} ${fmtN(i.g_par_kg)}`).join(" · ") || "—"))))
      : h("div", { class: "empty" }, "Aucune recette."),
  ];
}

async function viewRecetteForm(id) {
  const [types, ingr, rec, procs] = await Promise.all([api("types"), api("ingredients"), id ? api(`recettes/${id}`) : null, api("process")]);
  const actifs = ingr.filter(i => i.actif || (rec && rec.ingredients.some(l => l.ingredient_id === i.id)));
  const byId = Object.fromEntries(ingr.map(i => [i.id, i]));
  const st = {
    lignes: rec ? rec.ingredients.map(l => ({ ingredient_id: l.ingredient_id, g_par_kg: String(l.g_par_kg) })) : [{ ingredient_id: "", g_par_kg: "" }],
    salage: rec ? !!regleSalage(rec) : true,
    mode: rec?.salage_mode || "kg",
    compo: rec ? rec.composition.map(x => ({ nom: x.nom, pct: String(x.pct).replace(".", ",") })) : [],
  };
  const box = h("div", { style: "display:flex;flex-direction:column;gap:8px" });
  const compoBox = h("div", { style: "display:flex;flex-direction:column;gap:8px" }), compoTot = h("div", { class: "sub" });
  function totCompo() {
    const t = st.compo.reduce((a, x) => a + (num(x.pct) || 0), 0);
    compoTot.textContent = st.compo.length ? `Total : ${fmtN(t)} %${Math.abs(t - 100) > 0.5 ? " — doit faire 100 %" : ""}` : "Ex. saucisson : maigre de porc 85 %, gras de bardière 15 %.";
    compoTot.classList.toggle("warn-txt", st.compo.length > 0 && Math.abs(t - 100) > 0.5);
  }
  function drawCompo() {
    compoBox.replaceChildren(...st.compo.map((x, i) => h("div", { class: "row" },
      h("input", { value: x.nom, placeholder: i ? "ex. Gras de bardière" : "ex. Maigre de porc", style: "flex:1 1 220px", "aria-label": "Viande ou gras", oninput: e => { x.nom = e.target.value; } }),
      h("input", { inputmode: "decimal", value: x.pct, placeholder: "%", style: "width:90px", "aria-label": "Part en %", oninput: e => { x.pct = e.target.value; totCompo(); } }),
      h("span", { class: "muted" }, "%"),
      h("button", { type: "button", class: "btn sm icon", "aria-label": "Retirer", onclick: () => { st.compo.splice(i, 1); drawCompo(); } }, "×"))));
    totCompo();
  }
  const alertBox = h("div");
  const champKg = h("label", {}, "Jours par kg",
      h("input", { name: "jours", type: "text", inputmode: "decimal", value: rec?.jours_salage_par_kg ?? "", placeholder: "ex. 4" }));
  const champCm = h("div", { class: "fields", style: "grid-column:1/-1" },
    h("label", {}, "Jours par cm d'épaisseur", h("input", { name: "jourscm", type: "text", inputmode: "decimal", value: rec?.jours_salage_par_cm ?? "", placeholder: "ex. 1" })),
    h("label", {}, "+ jours", h("input", { name: "ajout", type: "text", inputmode: "decimal", value: rec?.salage_ajout_jours ?? "1", placeholder: "1" })));
  const exemple = h("div", { class: "sub", style: "grid-column:1/-1" });
  const salageField = h("div", { class: "fields", style: "grid-column:1/-1" },
    h("div", { class: "row", role: "radiogroup", "aria-label": "Règle de salage", style: "grid-column:1/-1" },
      h("label", { class: "check" }, h("input", { type: "radio", name: "mode", value: "kg", checked: st.mode === "kg", onchange: () => { st.mode = "kg"; drawMode(); } }), "Jours par kg"),
      h("label", { class: "check" }, h("input", { type: "radio", name: "mode", value: "cm", checked: st.mode === "cm", onchange: () => { st.mode = "cm"; drawMode(); } }), "Jours par cm d'épaisseur + n jours")),
    champKg, champCm, exemple,
    h("label", {}, "Durée minimale de salage (jours)",
      h("input", { name: "minj", type: "text", inputmode: "numeric", value: rec?.salage_min_jours ?? "", placeholder: "facultatif" })));
  function drawMode() {
    champKg.style.display = st.mode === "kg" ? "" : "none";
    champCm.style.display = st.mode === "cm" ? "" : "none";
    exemple.textContent = st.mode === "cm" ? "Exemple : 1 j/cm + 1 j → une coppa de 8 cm d'épaisseur sale 9 jours. L'épaisseur de chaque pièce est demandée à la création du lot." : "Exemple : 4 j/kg → une pièce de 1,5 kg sale 6 jours.";
  }

  function checkAlerts() {
    const msgs = st.lignes.map(l => { const i = byId[l.ingredient_id], g = num(l.g_par_kg);
      return i && i.dose_max_g_par_kg && g > i.dose_max_g_par_kg ? `${i.nom} : ${fmtN(g)} g/kg > max ${fmtN(i.dose_max_g_par_kg)} g/kg` : null; }).filter(Boolean);
    alertBox.replaceChildren(msgs.length ? h("div", { class: "alert" }, msgs.join(" · ")) : "");
  }
  function draw() {
    box.replaceChildren(...st.lignes.map((l, i) => h("div", { class: "row" },
      h("select", { style: "flex:1 1 220px", "aria-label": "Ingrédient", onchange: e => { l.ingredient_id = +e.target.value; checkAlerts(); } },
        h("option", { value: "" }, "— ingrédient —"),
        Object.entries(CATS).map(([c, lib]) => { const opts = actifs.filter(x => x.categorie === c);
          return opts.length ? h("optgroup", { label: lib }, opts.map(x => h("option", { value: x.id, selected: x.id === l.ingredient_id }, x.nom))) : null; })),
      h("input", { type: "text", inputmode: "decimal", value: l.g_par_kg, placeholder: "g/kg", style: "width:110px", "aria-label": "Dose en g/kg",
        oninput: e => { l.g_par_kg = e.target.value; checkAlerts(); } }),
      h("span", { class: "muted" }, "g/kg"),
      h("button", { type: "button", class: "btn sm icon", "aria-label": "Retirer l'ingrédient", onclick: () => { st.lignes.splice(i, 1); draw(); } }, "×"))));
    checkAlerts();
  }

  async function submit(e) {
    e.preventDefault();
    const f = e.target;
    const lignes = st.lignes.filter(l => l.ingredient_id);
    if (lignes.some(l => !(num(l.g_par_kg) > 0))) return toast("Dose manquante pour un ingrédient", true);
    const body = {
      produit_type_id: +f.type.value, nom: f.nom.value, objectif_perte_pct: num(f.objectif.value),
      salage_mode: st.mode,
      jours_salage_par_kg: st.salage && st.mode === "kg" ? num(f.jours.value) : null,
      jours_salage_par_cm: st.salage && st.mode === "cm" ? num(f.jourscm.value) : null,
      salage_ajout_jours: st.salage && st.mode === "cm" ? (num(f.ajout.value) ?? 0) : null,
      salage_min_jours: st.salage && num(f.minj.value) ? Math.round(num(f.minj.value)) : null,
      process_id: f.process.value ? +f.process.value : null,
      seche_temp_c: num(f.temp.value), seche_hr_pct: num(f.hr.value), notes: f.notes.value || null,
      ingredients: lignes.map(l => ({ ingredient_id: +l.ingredient_id, g_par_kg: num(l.g_par_kg) })),
      composition: st.compo.filter(x => x.nom.trim() || num(x.pct)).map(x => ({ nom: x.nom.trim(), pct: num(x.pct) })),
      temps_prep_min: lireDuree(f.prep.value),
      seche_type_j: num(f.sechej.value) ? Math.round(num(f.sechej.value) * 7) : null,
      nouvelle_version: e.submitter && e.submitter.name === "version",
    };
    if (Number.isNaN(body.temps_prep_min)) return toast("Temps de préparation : écris par exemple 2h30 ou 45 (minutes)", true);
    if (body.composition.some(x => !x.nom || !(x.pct > 0))) return toast("Composition : un nom et un pourcentage par ligne", true);
    if (st.salage && st.mode === "kg" && !body.jours_salage_par_kg) return toast("Indique la durée de salage en jours/kg", true);
    if (st.salage && st.mode === "cm" && !body.jours_salage_par_cm) return toast("Indique la durée de salage en jours/cm", true);
    try {
      if (rec && body.nom.trim() !== rec.nom) await api(`recettes/${rec.id}/nom`, { method: "PUT", body: { nom: body.nom.trim() } });
      const r = await api(rec ? `recettes/${rec.id}` : "recettes", { method: rec ? "PUT" : "POST", body });
      toast(rec && r.id !== rec.id ? `Version ${r.version} créée` : rec ? "Recette corrigée" : "Recette enregistrée");
      location.hash = "#/recettes";
    } catch (err) { toast(err.message, true); }
  }

  async function remove() {
    if (!confirm(`Supprimer la recette « ${rec.nom} » ?`)) return;
    try { await api(`recettes/${rec.id}`, { method: "DELETE" }); toast("Recette supprimée"); location.hash = "#/recettes"; }
    catch (err) { toast(err.message, true); }
  }

  draw(); drawMode(); drawCompo();
  salageField.style.display = st.salage ? "" : "none";
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, rec ? rec.nom : "Nouvelle recette"),
        rec ? h("div", { class: "sub" }, `v${rec.version} · ${rec.nb_lots} lot${rec.nb_lots > 1 ? "s" : ""}`, rec.modifiee_le ? ` · corrigée le ${fmtD(rec.modifiee_le.slice(0, 10))}` : "") : null)),
    h("form", { class: "panel", onsubmit: submit },
      h("div", { class: "fields" },
        h("label", {}, "Nom", h("input", { name: "nom", required: true, value: rec?.nom ?? "", placeholder: "ex. Nature", title: rec && rec.version > 1 ? "Renomme aussi les versions précédentes" : null })),
        h("label", {}, "Produit", h("select", { name: "type" }, types.map(t => h("option", { value: t.id, selected: rec?.produit_type_id === t.id }, t.libelle)))),
        h("label", {}, "Objectif de perte (%)", h("input", { name: "objectif", required: true, inputmode: "decimal", value: rec?.objectif_perte_pct ?? "35" })),
        h("label", {}, "Process par défaut", h("select", { name: "process" }, h("option", { value: "" }, "Aucun"),
          procs.filter(p => p.actif || p.id === rec?.process_id).map(p => h("option", { value: p.id, selected: p.id === rec?.process_id }, p.nom))))),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: st.salage, onchange: e => { st.salage = e.target.checked; salageField.style.display = st.salage ? "" : "none"; } }), "Salage sous vide avant la sèche"),
      h("div", { class: "fields" }, salageField,
        h("label", {}, "Sèche — température (°C)", h("input", { name: "temp", inputmode: "decimal", value: rec?.seche_temp_c ?? "", placeholder: "ex. 13" })),
        h("label", {}, "Sèche — hygrométrie (%)", h("input", { name: "hr", inputmode: "decimal", value: rec?.seche_hr_pct ?? "", placeholder: "ex. 75" })),
        h("label", {}, "Durée de sèche typique (semaines)", h("input", { name: "sechej", inputmode: "decimal", value: rec?.seche_type_j ? String(Math.round(rec.seche_type_j / 7 * 10) / 10).replace(".", ",") : "",
          placeholder: rec ? `par défaut ${fmtN(rec.seche_type_defaut_j / 7, 1)}` : "ex. 5" }))),
      h("div", { class: "sub" }, "Sert à tracer la courbe type sur la courbe de perte des lots : perte rapide au début, puis ralentissement jusqu'à l'objectif au bout de cette durée."),
      h("div", {}, h("h2", {}, "Ingrédients"), box,
        h("div", { class: "row", style: "margin-top:10px" },
          h("button", { type: "button", class: "btn sm", onclick: () => { st.lignes.push({ ingredient_id: "", g_par_kg: "" }); draw(); } }, "+ Ajouter un ingrédient"),
          h("a", { href: "#/ingredients", class: "sub" }, "Gérer le catalogue"))),
      h("div", {}, h("h2", {}, "Composition de la viande"), compoBox, compoTot,
        h("button", { type: "button", class: "btn sm", style: "margin-top:10px", onclick: () => { st.compo.push({ nom: "", pct: "" }); drawCompo(); } }, "+ Ajouter une viande ou un gras")),
      h("div", { class: "fields" }, h("label", {}, "Temps de préparation", h("input", { name: "prep", value: fmtDuree(rec?.temps_prep_min), placeholder: "ex. 2h30" }))),
      alertBox,
      h("label", {}, "Notes", h("textarea", { name: "notes", value: rec?.notes ?? "" })),
      rec && rec.nb_lots ? h("div", { class: "sub" }, `Utilisée par ${rec.nb_lots} lot${rec.nb_lots > 1 ? "s" : ""}. « Corriger » modifie cette version, y compris pour ces lots. « Nouvelle version » crée la v${rec.version + 1} et laisse ces lots sur la v${rec.version}.`) : null,
      h("div", { class: "row" },
        h("button", { class: "btn pri", type: "submit", name: "corriger" }, rec && rec.nb_lots ? "Corriger cette version" : "Enregistrer"),
        rec && rec.nb_lots ? h("button", { class: "btn", type: "submit", name: "version" }, `Enregistrer en v${rec.version + 1}`) : null,
        h("a", { class: "btn", href: "#/recettes" }, "Annuler"),
        rec && !rec.nb_lots ? h("button", { type: "button", class: "btn danger", style: "margin-left:auto", onclick: remove }, "Supprimer") : null)),
  ];
}

async function viewIngredients() {
  const list = await api("ingredients");
  const tbody = h("tbody");

  function line(i) {
    const s = { nom: i?.nom ?? "", categorie: i?.categorie ?? "epice", dose_max_g_par_kg: i?.dose_max_g_par_kg ?? "", actif: i ? !!i.actif : true };
    const save = h("button", { type: "button", class: "btn sm" + (i ? "" : " pri"), onclick: async () => {
      const body = { nom: s.nom, categorie: s.categorie, dose_max_g_par_kg: num(s.dose_max_g_par_kg), actif: s.actif };
      try { await api(i ? `ingredients/${i.id}` : "ingredients", { method: i ? "PUT" : "POST", body }); toast("Enregistré"); route(); }
      catch (err) { toast(err.message, true); } } }, i ? "Enregistrer" : "Ajouter");
    return h("tr", {},
      h("td", {}, h("input", { value: s.nom, placeholder: "Nom", "aria-label": "Nom", oninput: e => (s.nom = e.target.value) })),
      h("td", {}, h("select", { "aria-label": "Catégorie", onchange: e => (s.categorie = e.target.value) },
        Object.entries(CATS).map(([c, l]) => h("option", { value: c, selected: c === s.categorie }, l)))),
      h("td", {}, h("input", { value: s.dose_max_g_par_kg, inputmode: "decimal", placeholder: "—", style: "width:100px", "aria-label": "Dose max g/kg", oninput: e => (s.dose_max_g_par_kg = e.target.value) })),
      h("td", {}, h("input", { type: "checkbox", checked: s.actif, "aria-label": "Actif", style: "width:20px;height:20px", onchange: e => (s.actif = e.target.checked) })),
      h("td", { class: "num muted" }, i ? i.nb_recettes : ""),
      h("td", { class: "num" }, save));
  }

  tbody.append(...list.map(line), line(null));
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Ingrédients"),
      h("div", { class: "sub" }, "Dose max : alerte dans les recettes qui la dépassent. Un ingrédient inactif n'est plus proposé."))),
    h("section", { class: "panel", style: "overflow-x:auto" },
      h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Nom"), h("th", {}, "Catégorie"), h("th", {}, "Dose max (g/kg)"), h("th", {}, "Actif"), h("th", { class: "num" }, "Recettes"), h("th", {}))), tbody)),
  ];
}

async function viewProduits() {
  const types = await api("types");
  const grid = h("div", { class: "grid" });

  function card(t) {
    const s = { libelle: t.libelle, prefixe: t.prefixe || "" };
    async function save() {
      try { await api(`types/${t.id}`, { method: "PUT", body: s }); toast("Enregistré"); route(); } catch (e) { toast(e.message, true); }
    }
    async function photo() {
      try { if (await envoyerPhoto(`types/${t.id}/photo`)) route(); } catch (e) { toast(e.message, true); }
    }
    async function retirer() {
      try { await api(`types/${t.id}/photo`, { method: "DELETE" }); toast("Illustration rétablie"); route(); } catch (e) { toast(e.message, true); }
    }
    return h("div", { class: "card has-img" },
      img(t.image.thumb, `Photo par défaut — ${t.libelle}`, "card-img"),
      h("div", { class: "row" }, h("span", { class: "pill" }, t.image.source === "type" ? "Ta photo" : "Illustration"), h("span", { class: "sub" }, `${t.nb_recettes} recette${t.nb_recettes > 1 ? "s" : ""}`)),
      h("div", { class: "fields", style: "grid-template-columns:1fr 90px" },
        h("label", {}, "Nom", h("input", { value: s.libelle, oninput: e => (s.libelle = e.target.value) })),
        h("label", {}, "Code lot", h("input", { value: s.prefixe, maxlength: 3, style: "text-transform:uppercase", oninput: e => (s.prefixe = e.target.value) }))),
      h("div", { class: "row" },
        h("button", { type: "button", class: "btn sm pri", onclick: photo }, t.image.source === "type" ? "Changer la photo" : "Mettre ma photo"),
        t.image.source === "type" ? h("button", { type: "button", class: "btn sm", onclick: retirer }, "Illustration") : null,
        h("button", { type: "button", class: "btn sm", onclick: save, style: "margin-left:auto" }, "Enregistrer")));
  }

  const nv = { libelle: "", prefixe: "" };
  async function add(e) {
    e.preventDefault();
    try { await api("types", { method: "POST", body: nv }); toast("Produit ajouté"); route(); } catch (err) { toast(err.message, true); }
  }
  grid.append(...types.map(card),
    h("form", { class: "card", onsubmit: add },
      h("div", { class: "t" }, "Nouveau produit"),
      h("div", { class: "sub" }, "Ex. ventrèche (V), bresaola (B)… Le code sert à numéroter les lots : V-2026-01."),
      h("div", { class: "fields", style: "grid-template-columns:1fr 90px" },
        h("label", {}, "Nom", h("input", { required: true, oninput: e => (nv.libelle = e.target.value) })),
        h("label", {}, "Code lot", h("input", { required: true, maxlength: 3, style: "text-transform:uppercase", oninput: e => (nv.prefixe = e.target.value) }))),
      h("button", { class: "btn sm pri", type: "submit", style: "align-self:flex-start" }, "Ajouter")));
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Produits"),
      h("div", { class: "sub" }, "Photo par défaut de chaque produit, utilisée pour tous ses lots sauf ceux qui ont leur propre photo. Sans photo, une illustration s'affiche."))),
    grid,
  ];
}

// ---------- historique ----------

async function viewHistorique() {
  const lots = await api("historique");
  const st = { statut: "", type: "", recette: "", q: "", tri: "debut", sens: -1 };
  const types = [...new Map(lots.map(l => [l.type_code, l.type_libelle])).entries()];
  const recettes = [...new Set(lots.map(l => l.recette_nom))].sort();
  const tableBox = h("div", { style: "overflow-x:auto" }), compBox = h("div");
  const COLS = [["code", "Lot"], ["recette_nom", "Recette"], ["debut", "Début"], ["duree_j", "Durée"], ["fin_estimee", "Objectif estimé"], ["perte_pct", "Perte"], ["ecart_pct", "Écart objectif"], ["cave", "Cave (sèche)"], ["ind", "Indicateur"], ["note", "Note"], ["nb_problemes", "Problèmes"], ["nb_commentaires", "Commentaires"]];
  const RANG = { bon: 3, moyen: 2, mauvais: 1 };
  for (const l of lots) { l.cave = l.climat ? l.climat.part_consigne : null; l.ind = l.indicateur ? RANG[l.indicateur.niveau] : null; }
  function filtre() {
    const q = st.q.trim().toLowerCase();
    return lots.filter(l => (!st.statut || (st.statut === "termine") === (l.statut === "termine"))
      && (!st.type || l.type_code === st.type) && (!st.recette || l.recette_nom === st.recette)
      && (!q || [l.code, l.recette_nom, l.type_libelle, l.dernier_commentaire, l.process_nom].some(x => x && x.toLowerCase().includes(q))));
  }
  function draw() {
    const ls = filtre().sort((a, b) => { const x = a[st.tri], y = b[st.tri]; return (x == null) - (y == null) || (x < y ? -1 : x > y ? 1 : 0) * st.sens; });
    tableBox.replaceChildren(ls.length ? h("table", { class: "histo" },
      h("thead", {}, h("tr", {}, COLS.map(([k, lib]) => h("th", { class: ["code", "recette_nom"].includes(k) ? null : "num" },
        h("button", { type: "button", class: "th-sort", onclick: () => { st.sens = st.tri === k ? -st.sens : -1; st.tri = k; draw(); } }, lib, st.tri === k ? (st.sens > 0 ? " ▲" : " ▼") : ""))))),
      h("tbody", {}, ls.map(l => h("tr", { class: l.nb_problemes || (l.note != null && l.note <= 2) || l.indicateur?.niveau === "mauvais" ? "alerte" : null },
        h("td", {}, h("a", { href: `#/lots/${l.id}` }, l.code), h("div", { class: "sub" }, l.statut === "termine" ? `terminé ${fmtD(l.fin)}` : l.etape || "en cours")),
        h("td", {}, `${l.recette_nom} `, h("span", { class: "sub" }, `v${l.recette_version}`), h("div", { class: "sub" }, `${l.type_libelle}${l.process_nom ? " · process " + l.process_nom : ""} · ${l.nb_pieces} p. · ${fmtG(l.poids_total_g)}`)),
        h("td", { class: "num" }, fmtD(l.debut)),
        h("td", { class: "num" }, l.duree_j != null ? `${l.duree_j} j` : "—", l.durees.seche ? h("div", { class: "sub" }, `sèche ${l.durees.seche} j`) : null),
        h("td", { class: "num" }, l.statut === "termine" ? "—" : l.fin_estimee ? [fmtD(l.fin_estimee), h("div", { class: "sub" }, `${fmtN(l.vitesse_pct_j, 2)} %/j`)] : "—"),
        h("td", { class: "num" }, h("strong", {}, fmtP(l.perte_pct)), h("div", { class: "sub" }, `obj. ${fmtN(l.objectif_perte_pct)} %`)),
        h("td", { class: "num" + (l.ecart_pct != null && Math.abs(l.ecart_pct) > 3 ? " warn-txt" : "") }, l.ecart_pct == null || l.statut !== "termine" ? "—" : `${l.ecart_pct > 0 ? "+" : ""}${fmtN(l.ecart_pct)} pt`),
        h("td", { class: "num" }, l.climat ? [h("span", {}, `${fmtN(l.climat.temp_moy)} °C · ${fmtN(l.climat.hr_moy, 0)} %`),
          h("div", { class: "sub" }, l.climat.part_consigne != null ? `${l.climat.part_consigne} % dans la consigne` : `${l.climat.heures} h relevées`)] : "—"),
        h("td", { class: "num" }, l.indicateur ? h("span", { class: "ind", title: l.indicateur.raisons.join("\n") }, indPill(l.indicateur.niveau), h("div", { class: "sub" }, l.indicateur.raisons[0])) : "—"),
        h("td", { class: "num" }, l.note != null ? h("span", { class: "stars", title: `${fmtN(l.note)} / 5` }, etoiles(Math.round(l.note))) : "—"),
        h("td", { class: "num" }, l.nb_problemes ? h("span", { class: "pill warn" }, l.nb_problemes) : "—"),
        h("td", { class: "num" }, l.nb_commentaires || "—")))))
      : h("div", { class: "empty" }, "Aucun lot ne correspond."));
    // comparaison par recette (lots terminés)
    const groupes = {};
    for (const l of filtre().filter(l => l.statut === "termine")) (groupes[l.recette_nom] ||= []).push(l);
    const moy = (ls, f) => { const v = ls.map(f).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const g = Object.entries(groupes).sort();
    compBox.replaceChildren(g.length ? h("section", { class: "panel", style: "overflow-x:auto;margin-top:20px" }, h("h2", {}, "Comparaison par recette · lots terminés"),
      h("table", {}, h("thead", {}, h("tr", {}, ["Recette", "Lots", "Versions", "Perte moy.", "Écart moy.", "Durée moy.", "Sèche moy.", "Temp. moy.", "HR moy.", "Dans la consigne", "Note moy.", "Problèmes"].map((t, i) => h("th", { class: i ? "num" : null }, t)))),
        h("tbody", {}, g.map(([nom, ls]) => h("tr", {},
          h("td", {}, nom), h("td", { class: "num" }, ls.length), h("td", { class: "num" }, [...new Set(ls.map(l => "v" + l.recette_version))].join(", ")),
          h("td", { class: "num" }, fmtP(moy(ls, l => l.perte_pct))), h("td", { class: "num" }, moy(ls, l => l.ecart_pct) == null ? "—" : `${fmtN(moy(ls, l => l.ecart_pct))} pt`),
          h("td", { class: "num" }, moy(ls, l => l.duree_j) == null ? "—" : `${fmtN(moy(ls, l => l.duree_j), 0)} j`),
          h("td", { class: "num" }, moy(ls, l => l.durees.seche) == null ? "—" : `${fmtN(moy(ls, l => l.durees.seche), 0)} j`),
          h("td", { class: "num" }, moy(ls, l => l.climat?.temp_moy) == null ? "—" : `${fmtN(moy(ls, l => l.climat?.temp_moy))} °C`),
          h("td", { class: "num" }, moy(ls, l => l.climat?.hr_moy) == null ? "—" : `${fmtN(moy(ls, l => l.climat?.hr_moy), 0)} %`),
          h("td", { class: "num" }, moy(ls, l => l.cave) == null ? "—" : `${fmtN(moy(ls, l => l.cave), 0)} %`),
          h("td", { class: "num" }, moy(ls, l => l.note) == null ? "—" : `${fmtN(moy(ls, l => l.note))} / 5`),
          h("td", { class: "num" }, ls.reduce((a, l) => a + l.nb_problemes, 0) || "—")))))) : "");
  }
  draw();
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Historique des lots"),
      h("div", { class: "sub" }, "Tous les lots, en cours et terminés. « Cave » : température et hygrométrie moyennes pendant la sèche. L'indicateur combine conditions de cave, vitesse de sèche, écart à l'objectif, dégustation et problèmes (survole-le pour le détail)."))),
    h("section", { class: "panel" },
      h("div", { class: "fields" },
        h("label", {}, "Rechercher", h("input", { type: "search", placeholder: "Code, recette, commentaire…", oninput: e => { st.q = e.target.value; draw(); } })),
        h("label", {}, "Statut", h("select", { onchange: e => { st.statut = e.target.value; draw(); } },
          h("option", { value: "" }, "Tous"), h("option", { value: "en_cours" }, "En cours"), h("option", { value: "termine" }, "Terminés"))),
        h("label", {}, "Produit", h("select", { onchange: e => { st.type = e.target.value; draw(); } }, h("option", { value: "" }, "Tous"), types.map(([c, l]) => h("option", { value: c }, l)))),
        h("label", {}, "Recette", h("select", { onchange: e => { st.recette = e.target.value; draw(); } }, h("option", { value: "" }, "Toutes"), recettes.map(r => h("option", { value: r }, r))))),
      tableBox),
    compBox,
  ];
}

// ---------- calendrier ----------

const COUL_ETAPE = { salage_sous_vide: "#8FB8E0", preparation: "#B9A6D9", etuvage: "#E8B04A", fumage: "#A88B6E", seche: "#E07A4F", homogeneisation: "#9CCB96" };
const couleurEtape = code => COUL_ETAPE[code] || `hsl(${[...code].reduce((a, c) => a + c.charCodeAt(0), 0) * 47 % 360} 45% 65%)`;

async function viewCalendrier(mois) {
  const m = mois || today().slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  const d0 = `${m}-01`, nbJ = new Date(y, mo, 0).getDate(), d1 = `${m}-${String(nbJ).padStart(2, "0")}`;
  const decal = (mo2 => { const d = new Date(y, mo - 1 + mo2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
  const cal = await api(`calendrier?debut=${d0}&fin=${d1}`);
  const titre = new Date(y, mo - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const jours = Array.from({ length: nbJ }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`);
  const jIdx = iso => Math.round((new Date(iso + "T00:00:00") - new Date(d0 + "T00:00:00")) / 86400000);
  const auj = cal.aujourdhui.startsWith(m) ? jIdx(cal.aujourdhui) : -1;
  const evts = {};   // échéances par jour
  const addEvt = (d, e) => { if (d && d >= d0 && d <= d1) (evts[d] ||= []).push(e); };

  const lignes = cal.lots.map(l => {
    const segs = [];
    const auj2 = cal.aujourdhui;
    const seg = (deb, fin, cls, p, finExcl) => {
      if (fin < d0 || deb > d1 || fin < deb) return;
      const a = Math.max(0, jIdx(deb)), b = Math.min(nbJ - 1, jIdx(fin) - (finExcl && fin > deb ? 1 : 0));
      segs.push(h("div", { class: "seg " + cls, title: `${p.libelle} · ${fmtD(p.debut)} → ${p.fin ? fmtD(p.fin) : "?"}${p.statut !== "fait" && p.prevu ? " (prévu)" : ""}`,
        style: `grid-column:${a + 2} / ${Math.max(a, b) + 3};--c:${couleurEtape(p.code)}` }, h("span", {}, p.libelle)));
    };
    l.plan.forEach(p => {
      if (!p.debut) return;
      if (p.statut === "fait") return seg(p.debut, p.fin || p.debut, "fait", p, true);
      if (p.statut === "en_cours") {
        const retard = p.fin && p.fin < auj2;
        seg(p.debut, auj2, "en_cours" + (retard ? " retard" : ""), p, false);
        if (p.fin && p.fin > auj2) seg(addDays(auj2, 1), p.fin, "prevu suite", p, true);
        if (retard) addEvt(auj2, { lot: l, txt: `${p.libelle.toLowerCase()} : fin prévue le ${fmtD(p.fin)}, dépassée`, com: "probleme" });
        else if (p.fin) addEvt(p.fin, { lot: l, txt: `fin ${p.libelle.toLowerCase()} (prévu)` });
        return;
      }
      seg(p.debut, p.fin || d1, "prevu" + (p.fin ? "" : " ouvert"), p, !!p.fin);
      if (p.fin) addEvt(p.fin, { lot: l, txt: `fin ${p.libelle.toLowerCase()} (prévu)` });
    });
    if (l.statut === "termine") addEvt(l.termine_le, { lot: l, txt: "lot terminé" });
    let obj = null;
    if (l.statut !== "termine" && l.fin_estimee) {
      addEvt(l.fin_estimee, { lot: l, txt: "objectif de perte atteint (estimation au rythme actuel)" });
      if (l.fin_estimee >= d0 && l.fin_estimee <= d1)
        obj = h("div", { class: "obj", title: `Objectif de perte estimé le ${fmtD(l.fin_estimee)}`, style: `grid-column:${jIdx(l.fin_estimee) + 2}` }, "◆");
    }
    for (const c of l.commentaires) addEvt(c.date, { lot: l, txt: `${CAT_COM[c.categorie].toLowerCase()} : ${c.texte}`, com: c.categorie });
    return h("div", { class: "gantt-row", style: `grid-template-columns:var(--lab) repeat(${nbJ}, minmax(var(--day),1fr))` },
      h("a", { class: "gantt-lab", href: `#/lots/${l.id}` }, h("strong", {}, l.code), h("span", { class: "sub" }, l.recette_nom)),
      auj >= 0 ? h("div", { class: "today", style: `grid-column:${auj + 2}` }) : null,
      ...segs, obj);
  });

  const entete = h("div", { class: "gantt-row gantt-head", style: `grid-template-columns:var(--lab) repeat(${nbJ}, minmax(var(--day),1fr))` },
    h("div", {}), jours.map((d, i) => { const wd = new Date(d + "T00:00:00").getDay();
      return h("div", { class: "gantt-day" + (wd === 0 || wd === 6 ? " we" : "") + (i === auj ? " auj" : "") }, h("span", {}, "DLMMJVS"[wd]), i + 1); }));

  const echeances = Object.entries(evts).sort();
  const legende = [...new Set(cal.lots.flatMap(l => l.plan.map(p => p.code)))];
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", { style: "text-transform:capitalize" }, titre), h("div", { class: "sub" }, `${cal.lots.length} lot${cal.lots.length > 1 ? "s" : ""} sur le mois · étapes faites, en cours et prévues`)),
      h("div", { class: "row" },
        h("a", { class: "btn", href: `#/calendrier/${decal(-1)}`, "aria-label": "Mois précédent" }, "←"),
        h("a", { class: "btn", href: "#/calendrier" }, "Aujourd'hui"),
        h("a", { class: "btn", href: `#/calendrier/${decal(1)}`, "aria-label": "Mois suivant" }, "→"))),
    cal.lots.length ? h("section", { class: "panel gantt-wrap" },
      h("div", { class: "gantt" }, entete, lignes),
      h("div", { class: "row sub" }, legende.map(c => h("span", { class: "leg" }, h("i", { style: `background:${couleurEtape(c)}` }), PHASES[c] || c)),
        h("span", { class: "leg" }, h("i", { class: "leg-prevu" }), "prévu"), h("span", { class: "leg" }, h("i", { class: "leg-retard" }), "en retard"), h("span", { class: "leg" }, "◆ objectif de perte estimé"))) : h("div", { class: "empty" }, "Aucun lot sur ce mois."),
    echeances.length ? h("section", { class: "panel" }, h("h2", {}, "Échéances et notes du mois"),
      echeances.map(([d, es]) => h("div", { class: "row", style: "align-items:flex-start;gap:16px" },
        h("strong", { style: "width:70px;flex:none" }, fmtD(d)),
        h("div", { style: "display:flex;flex-direction:column;gap:4px;min-width:0" }, es.map(e => h("div", {},
          h("a", { href: `#/lots/${e.lot.id}` }, e.lot.code), ` · ${e.txt}`, e.com === "probleme" ? h("span", { class: "pill warn", style: "margin-left:6px" }, "à voir") : null)))))) : null,
  ];
}

// ---------- réglages : process, étapes, étiquettes ----------

/* URL du panneau Salaisons dans Home Assistant (page parente, même origine), pour les QR codes. */
function panelBase() {
  try { const t = window.top.location; if (t.origin === location.origin && t !== location) return t.origin + t.pathname; } catch { /* hors iframe */ }
  return location.origin + location.pathname;
}

async function viewReglages() {
  const [reg, cap] = await Promise.all([api("reglages"), api("ha/capteurs").catch(() => ({ temperature: [], humidite: [], notify: [] }))]);
  const detecte = panelBase();
  const apercu = h("img", { src: `api/reglages/logo?t=${Date.now()}`, alt: "Logo des étiquettes", style: `width:96px;height:96px;object-fit:contain;background:#fff;border-radius:12px;padding:6px;transform:rotate(${-(+reg.etiquette_logo_rotation || 0)}deg)` });
  async function envoyerLogo() {
    const f = await choisirPhoto();
    if (!f) return;
    try {
      const r = await fetch("api/reglages/logo", { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: f });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
      toast("Logo enregistré"); route();
    } catch (err) { toast(err.message, true); }
  }
  async function retirerLogo() {
    try { await api("reglages/logo", { method: "DELETE" }); toast("Logo par défaut rétabli"); route(); } catch (err) { toast(err.message, true); }
  }
  async function save(e) {
    e.preventDefault();
    const f = e.target;
    try {
      await api("reglages", { method: "PUT", body: { url_base: f.url.value.trim(), etiquette_largeur_mm: num(f.lw.value), etiquette_hauteur_mm: num(f.lh.value), etiquette_planche: f.planche.checked, etiquette_drapeau: f.drapeau.checked,
        etiquette_logo_rotation: +f.rot.value, etiquette_logo_taille: Math.round(num(f.taille.value) || 100), qr_contenu: f.qr.value } });
      toast("Réglages enregistrés");
    } catch (err) { toast(err.message, true); }
  }
  const lien = (href, t, d) => h("a", { class: "card", href }, h("div", { class: "t" }, t), h("div", { class: "sub" }, d));
  return [
    h("div", { class: "head" }, h("h1", {}, "Réglages")),
    h("div", { class: "grid" },
      lien("#/process", "Process", "Les étapes et durées de chaque produit (coppa, saucisson…)."),
      lien("#/etapes", "Étapes", "La liste des étapes proposées dans « Passer à l'étape suivante »."),
      lien("#/produits", "Produits", "Photos par défaut, codes de lot, nouveaux produits."),
      lien("#/ingredients", "Ingrédients", "Catalogue et doses maximales."),
      lien("#/reglages#cave", "Cave et alertes", "Capteurs de la cave, consignes, seuils d'alerte, notifications.")),
    h("form", { class: "panel", style: "margin-top:20px", onsubmit: save },
      h("h2", {}, "Étiquettes"),
      h("div", { class: "fields" },
        h("label", {}, "Largeur (mm)", h("input", { name: "lw", inputmode: "decimal", value: reg.etiquette_largeur_mm })),
        h("label", {}, "Hauteur (mm)", h("input", { name: "lh", inputmode: "decimal", value: reg.etiquette_hauteur_mm }))),
      h("label", { class: "check" }, h("input", { type: "checkbox", name: "planche", checked: reg.etiquette_planche === "1" }), "Planche A4 (sinon une étiquette par page, pour une imprimante à rouleau)"),
      h("label", { class: "check" }, h("input", { type: "checkbox", name: "drapeau", checked: reg.etiquette_drapeau === "1" }), "Drapeau à plier autour du fil : QR code et infos d'un côté, logo et produit de l'autre (ex. 90 × 29 mm)"),
      h("div", { class: "row" }, apercu,
        h("div", { style: "display:flex;flex-direction:column;gap:8px" },
          h("div", { class: "sub" }, "Logo imprimé sur la face « produit » des étiquettes drapeau, à la taille du QR code. Image carrée de préférence (un logo rond y tient parfaitement), imprimée en noir et blanc."),
          h("div", { class: "row" }, h("button", { type: "button", class: "btn sm pri", onclick: envoyerLogo }, reg.logo_perso ? "Changer le logo" : "Mettre mon logo"),
            reg.logo_perso ? h("button", { type: "button", class: "btn sm", onclick: retirerLogo }, "Logo par défaut") : null))),
      h("div", { class: "fields" },
        h("label", {}, "Rotation du logo", h("select", { name: "rot", onchange: e => { apercu.style.transform = `rotate(${-e.target.value}deg)`; } },
          [["0", "Aucune"], ["90", "90° sens antihoraire"], ["180", "180°"], ["270", "90° sens horaire"]].map(([v, t]) => h("option", { value: v, selected: String(reg.etiquette_logo_rotation) === v }, t)))),
        h("label", {}, "Taille du logo (%)", h("input", { name: "taille", inputmode: "numeric", value: reg.etiquette_logo_taille, placeholder: "100" }))),
      h("div", { class: "sub" }, "100 % = la taille du QR code ; jusqu'à 150 %, le logo peut mordre sur la marge mais reste dans l'étiquette."),
      h("label", {}, "Contenu du QR code", h("select", { name: "qr" },
        [["lien", "Lien vers la fiche du lot (navigateur)"], ["app", "Lien vers l'application Home Assistant du téléphone"], ["texte", "Texte : produit, lot, date, poids (lisible sans connexion)"]]
          .map(([v, t]) => h("option", { value: v, selected: reg.qr_contenu === v }, t)))),
      h("div", { class: "sub" }, "« Application » ouvre l'app Home Assistant (Companion), déjà connectée, sur la fiche du lot. « Texte » s'affiche avec n'importe quel lecteur de QR code, sans réseau ni compte, mais n'ouvre pas la fiche."),
      h("label", {}, "Adresse ouverte par le QR code",
        h("input", { name: "url", value: reg.url_base, placeholder: detecte })),
      h("div", { class: "sub" }, "Laisse vide pour utiliser l'adresse actuelle de Home Assistant (", h("code", {}, detecte), "). Pour scanner depuis l'extérieur, mets l'adresse externe du panneau Salaisons, par exemple celle de Nabu Casa."),
      h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Enregistrer"))),
    reglagesCave(reg, cap),
  ];
}

async function viewEtapes() {
  const list = await api("etapes");
  const tbody = h("tbody");
  function line(t) {
    const s = { libelle: t?.libelle ?? "", ordre: t?.ordre ?? "", actif: t ? !!t.actif : true, pesee: t ? !!t.pesee : false };
    async function save() {
      const body = { libelle: s.libelle, ordre: num(s.ordre) != null ? Math.round(num(s.ordre)) : null, actif: s.actif, pesee: s.pesee };
      try { await api(t ? `etapes/${t.code}` : "etapes", { method: t ? "PUT" : "POST", body }); toast("Enregistré"); await chargerEtapes(); route(); }
      catch (err) { toast(err.message, true); }
    }
    async function del() {
      if (!confirm(`Supprimer l'étape « ${t.libelle} » ?`)) return;
      try { await api(`etapes/${t.code}`, { method: "DELETE" }); toast("Étape supprimée"); await chargerEtapes(); route(); } catch (err) { toast(err.message, true); }
    }
    return h("tr", {},
      h("td", {}, h("input", { value: s.ordre, inputmode: "numeric", style: "width:80px", "aria-label": "Ordre", placeholder: "auto", oninput: e => (s.ordre = e.target.value) })),
      h("td", {}, h("input", { value: s.libelle, placeholder: t ? "" : "Nouvelle étape, ex. Bridage", "aria-label": "Nom", oninput: e => (s.libelle = e.target.value) })),
      h("td", {}, h("input", { type: "checkbox", checked: s.pesee, "aria-label": "Demander une pesée", style: "width:20px;height:20px", onchange: e => (s.pesee = e.target.checked) })),
      h("td", {}, h("input", { type: "checkbox", checked: s.actif, "aria-label": "Active", style: "width:20px;height:20px", onchange: e => (s.actif = e.target.checked) })),
      h("td", { class: "num muted" }, t ? t.utilisations : ""),
      h("td", { class: "num", style: "white-space:nowrap" }, h("button", { type: "button", class: "btn sm" + (t ? "" : " pri"), onclick: save }, t ? "Enregistrer" : "Ajouter"),
        t && !t.systeme && !t.utilisations ? h("button", { type: "button", class: "btn sm danger", style: "margin-left:6px", onclick: del }, "Supprimer") : null));
  }
  tbody.append(...list.map(line), line(null));
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Étapes"),
      h("div", { class: "sub" }, "Liste proposée dans « Passer à l'étape suivante » (lots sans process) et dans les process. L'ordre fixe l'enchaînement : un lot sans process propose les étapes placées après l'étape en cours. Une étape désactivée n'est plus proposée."))),
    h("section", { class: "panel", style: "overflow-x:auto" },
      h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Ordre"), h("th", {}, "Nom"), h("th", {}, "Pesée"), h("th", {}, "Active"), h("th", { class: "num" }, "Utilisée"), h("th", {}))), tbody)),
  ];
}

async function viewProcessList() {
  const ps = await api("process");
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, "Process"), h("div", { class: "sub" }, "Un process enchaîne les étapes d'un produit dans l'ordre, avec leur durée. Un lot qui suit un process se voit proposer l'étape suivante, avec sa date prévue.")),
      h("a", { class: "btn pri", href: "#/process/nouveau" }, "Nouveau process")),
    ps.length ? h("div", { class: "grid" }, ps.map(p => h("a", { class: "card", href: `#/process/${p.id}` },
      h("div", { class: "row" }, p.type_libelle ? h("span", { class: "pill" }, p.type_libelle) : null, h("span", { class: "sub" }, `${p.nb_lots} lot${p.nb_lots > 1 ? "s" : ""}`),
        p.actif ? null : h("span", { class: "pill warn" }, "inactif")),
      h("div", { class: "t" }, p.nom),
      h("ol", { class: "steps" }, p.etapes.map(e => h("li", {}, e.libelle, h("span", { class: "sub" }, ` · ${dureeTexte(e)}`)))))))
      : h("div", { class: "empty" }, "Aucun process."),
  ];
}

async function viewProcessForm(id) {
  const [types, ets, p] = await Promise.all([api("types"), api("etapes"), id ? api(`process/${id}`) : null]);
  const st = { etapes: p ? p.etapes.map(e => ({ ...e })) : [{ etape_code: ets[0]?.code, duree_mode: "libre" }] };
  const box = h("div", { style: "display:flex;flex-direction:column;gap:10px" });
  function draw() {
    box.replaceChildren(...st.etapes.map((e, i) => h("div", { class: "proc-step" },
      h("span", { class: "proc-num" }, i + 1),
      h("select", { "aria-label": "Étape", onchange: ev => (e.etape_code = ev.target.value) },
        ets.filter(t => t.actif || t.code === e.etape_code).map(t => h("option", { value: t.code, selected: t.code === e.etape_code }, t.libelle))),
      h("select", { "aria-label": "Durée", onchange: ev => { e.duree_mode = ev.target.value; draw(); } },
        Object.entries(MODES_DUREE).map(([k, v]) => h("option", { value: k, selected: k === e.duree_mode }, v))),
      ["fixe", "par_kg"].includes(e.duree_mode) ? h("label", { class: "mini" }, e.duree_mode === "fixe" ? "jours" : "j/kg", h("input", { inputmode: "decimal", value: e.duree_valeur ?? "", style: "width:80px", oninput: ev => (e.duree_valeur = num(ev.target.value)) })) : null,
      e.duree_mode !== "libre" ? h("label", { class: "mini" }, "min. (j)", h("input", { inputmode: "decimal", value: e.duree_min ?? "", placeholder: "—", style: "width:80px", oninput: ev => (e.duree_min = num(ev.target.value)) })) : null,
      h("input", { value: e.consigne ?? "", placeholder: "Consigne (facultatif) : 13 °C, 75 % HR…", style: "flex:1 1 200px", "aria-label": "Consigne", oninput: ev => (e.consigne = ev.target.value || null) }),
      h("span", { class: "proc-btns" },
        h("button", { type: "button", class: "btn sm icon", "aria-label": "Monter", disabled: i === 0, onclick: () => { [st.etapes[i - 1], st.etapes[i]] = [st.etapes[i], st.etapes[i - 1]]; draw(); } }, "↑"),
        h("button", { type: "button", class: "btn sm icon", "aria-label": "Descendre", disabled: i === st.etapes.length - 1, onclick: () => { [st.etapes[i + 1], st.etapes[i]] = [st.etapes[i], st.etapes[i + 1]]; draw(); } }, "↓"),
        h("button", { type: "button", class: "btn sm icon", "aria-label": "Retirer l'étape", disabled: st.etapes.length === 1, onclick: () => { st.etapes.splice(i, 1); draw(); } }, "×")))));
  }
  async function submit(ev) {
    ev.preventDefault();
    const f = ev.target;
    const body = { nom: f.nom.value, produit_type_id: f.type.value ? +f.type.value : null, notes: f.notes.value || null, actif: f.actif.checked,
      etapes: st.etapes.map(e => ({ etape_code: e.etape_code, duree_mode: e.duree_mode, duree_valeur: ["fixe", "par_kg"].includes(e.duree_mode) ? e.duree_valeur : null, duree_min: e.duree_mode === "libre" ? null : e.duree_min || null, consigne: e.consigne || null })) };
    try { await api(p ? `process/${p.id}` : "process", { method: p ? "PUT" : "POST", body }); toast("Process enregistré"); location.hash = "#/process"; }
    catch (err) { toast(err.message, true); }
  }
  async function remove() {
    if (!confirm(`Supprimer le process « ${p.nom} » ?`)) return;
    try { await api(`process/${p.id}`, { method: "DELETE" }); toast("Process supprimé"); location.hash = "#/process"; } catch (err) { toast(err.message, true); }
  }
  draw();
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, p ? p.nom : "Nouveau process"),
      p && p.nb_lots ? h("div", { class: "sub" }, `${p.nb_lots} lot${p.nb_lots > 1 ? "s" : ""} suivent ce process : une modification s'applique à leurs prochaines étapes.`) : null)),
    h("form", { class: "panel", onsubmit: submit },
      h("div", { class: "fields" },
        h("label", {}, "Nom", h("input", { name: "nom", required: true, value: p?.nom ?? "", placeholder: "ex. Coppa" })),
        h("label", {}, "Produit", h("select", { name: "type" }, h("option", { value: "" }, "—"), types.map(t => h("option", { value: t.id, selected: p?.produit_type_id === t.id }, t.libelle))))),
      h("div", {}, h("h2", {}, "Étapes, dans l'ordre"),
        h("div", { class: "sub", style: "margin:-6px 0 12px" }, "« Règle de salage » reprend les jours/kg ou jours/cm de la recette du lot. « Jusqu'à l'objectif de perte » utilise la date estimée d'après la vitesse de perte ; le minimum sert de prévision tant qu'il n'y a pas de mesure."),
        box,
        h("div", { class: "row", style: "margin-top:10px" },
          h("button", { type: "button", class: "btn sm", onclick: () => { st.etapes.push({ etape_code: ets.find(t => t.actif)?.code, duree_mode: "libre" }); draw(); } }, "+ Ajouter une étape"),
          h("a", { href: "#/etapes", class: "sub" }, "Modifier la liste des étapes"))),
      h("label", { class: "check" }, h("input", { type: "checkbox", name: "actif", checked: p ? !!p.actif : true }), "Process actif (proposé à la création des lots)"),
      h("label", {}, "Notes", h("textarea", { name: "notes", value: p?.notes ?? "" })),
      h("div", { class: "row" },
        h("button", { class: "btn pri", type: "submit" }, "Enregistrer"),
        h("a", { class: "btn", href: "#/process" }, "Annuler"),
        p && !p.nb_lots ? h("button", { type: "button", class: "btn danger", style: "margin-left:auto", onclick: remove }, "Supprimer") : null)),
  ];
}

// ---------- routeur ----------
// ---------- alertes et conditions de cave ----------

const NIV_ALERTE = { info: "Info", attention: "Attention", alerte: "Alerte" };
const fmtDH = s => s ? new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

async function majBadgeAlertes(list) {
  const a = document.getElementById("nav-alertes");
  if (!a) return;
  try {
    const al = list || await api("alertes");
    const n = al.filter(x => !x.vue).length, grave = al.some(x => x.niveau === "alerte" && !x.vue);
    a.querySelector(".badge")?.remove();
    if (n) a.append(h("span", { class: "badge" + (grave ? " grave" : ""), "aria-label": `${n} alerte${n > 1 ? "s" : ""} non vue${n > 1 ? "s" : ""}` }, n));
  } catch { /* badge facultatif */ }
}

function alertesBox(list, { lien = true, titre = null } = {}) {
  if (!list.length) return null;
  async function vue(a) {
    try { await api(`alertes/${a.id}/vue`, { method: "PUT" }); route(); } catch (e) { toast(e.message, true); }
  }
  return h("section", { class: "alertes" },
    titre ? h("h2", {}, titre) : null,
    list.map(a => h("div", { class: `al al-${a.niveau}${a.vue ? " vue" : ""}${a.fin ? " close" : ""}` },
      h("span", { class: "al-niv" }, NIV_ALERTE[a.niveau]),
      h("div", { class: "al-txt" }, a.message,
        h("div", { class: "sub" }, a.fin ? `du ${fmtDH(a.debut)} au ${fmtDH(a.fin)}` : `depuis le ${fmtDH(a.debut)}`,
          lien && a.lot_id ? [" · ", h("a", { href: `#/lots/${a.lot_id}` }, `voir ${a.lot_code}`)] : null)),
      !a.vue && !a.fin ? h("button", { type: "button", class: "btn sm", onclick: () => vue(a) }, "Vu") : null)));
}

async function viewAlertes() {
  const [actives, toutes] = await Promise.all([api("alertes"), api("alertes?toutes=true")]);
  const passees = toutes.filter(a => a.fin);
  async function evaluer() {
    try { const r = await api("alertes/evaluer", { method: "POST" });
      toast(`${r.actives} alerte${r.actives > 1 ? "s" : ""} active${r.actives > 1 ? "s" : ""}${r.nouvelles ? `, dont ${r.nouvelles} nouvelle${r.nouvelles > 1 ? "s" : ""}` : ""}`); route();
    } catch (e) { toast(e.message, true); }
  }
  majBadgeAlertes(actives);
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, "Alertes"), h("div", { class: "sub" }, "Vérifiées à chaque collecte. Une alerte se ferme d'elle-même quand la condition disparaît.")),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: evaluer }, "Vérifier maintenant"), h("a", { class: "btn", href: "#/reglages#cave" }, "Seuils et notifications"))),
    actives.length ? alertesBox(actives, { titre: "En cours" }) : h("div", { class: "empty" }, "Aucune alerte en cours."),
    passees.length ? alertesBox(passees.slice(0, 50), { titre: "Terminées" }) : null,
  ];
}

/* Même échelle de temps pour la perte et les conditions de cave : J0 = début du lot. */
function plageCourbes(cb, cl, debut) {
  const t = iso => new Date(iso.length === 10 ? iso + "T00:00:00" : iso).getTime();
  const t0 = t((cb && cb.debut) || debut);
  const tous = [Date.now()];
  if (cb) { tous.push(...cb.series.flatMap(s => s.points.map(p => t(p[0]))), ...cb.pesees.map(p => t(p.le))); for (const pr of cb.projections || []) tous.push(t(pr.fin));
    if (cb.reference) tous.push(t(cb.reference.points[cb.reference.points.length - 1][0])); }
  if (cl) tous.push(...cl.points.map(p => t(p.h)));
  return { t0, t1: Math.max(...tous) + 86400000, t };
}

function climatSVG(cl, pl) {
  const W = 640, H = 200, L = 44, R = 44, T = 12, B = 28;
  const { t0, t1, t } = pl;
  const ts = cl.points.filter(p => p.t != null).map(p => p.t), hs = cl.points.filter(p => p.hr != null).map(p => p.hr);
  const bornes = (vs, c, e, pas) => { const all = [...vs, ...(c != null ? [c - e, c + e] : [])];
    return all.length ? [Math.floor(Math.min(...all) / pas) * pas, Math.ceil(Math.max(...all) / pas) * pas || pas] : [0, pas]; };
  let [tMin, tMax] = bornes(ts, cl.consigne_temp, cl.ecart_temp, 2); if (tMax - tMin < 4) tMax = tMin + 4;
  let [hMin, hMax] = bornes(hs, cl.consigne_hr, cl.ecart_hr, 10); if (hMax - hMin < 20) hMin = Math.max(0, hMax - 20);
  const X = v => L + (v - t0) / (t1 - t0) * (W - L - R);
  const YT = v => T + (1 - (v - tMin) / (tMax - tMin)) * (H - T - B), YH = v => T + (1 - (v - hMin) / (hMax - hMin)) * (H - T - B);
  let g = "";
  // zones de consigne : fond léger + bornes en pointillés de la couleur de la mesure, pour ne pas les confondre
  const zone = (haut, bas, coul) => `<rect x="${L}" width="${W - L - R}" y="${haut}" height="${bas - haut}" fill="${coul}" fill-opacity=".07"/>`
    + [haut, bas].map(y => `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${coul}" stroke-opacity=".7" stroke-dasharray="5 4"/>`).join("");
  if (cl.consigne_temp != null) g += zone(YT(cl.consigne_temp + cl.ecart_temp), YT(cl.consigne_temp - cl.ecart_temp), "#E8B04A");
  if (cl.consigne_hr != null) g += zone(YH(cl.consigne_hr + cl.ecart_hr), YH(cl.consigne_hr - cl.ecart_hr), "#8FB8E0");
  for (let i = 0; i <= 4; i++) {
    const y = T + i / 4 * (H - T - B), vt = tMax - i / 4 * (tMax - tMin), vh = hMax - i / 4 * (hMax - hMin);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#3A2E25"/>`;
    g += `<text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#E8B04A" font-size="11">${fmtN(vt)}°</text>`;
    g += `<text x="${W - R + 6}" y="${y + 4}" fill="#8FB8E0" font-size="11">${fmtN(vh, 0)} %</text>`;
  }
  const jours = (t1 - t0) / 86400000, pas = jours > 60 ? 14 : jours > 20 ? 7 : jours > 8 ? 2 : 1;
  for (let d = 0; d <= jours; d += pas) g += `<text x="${X(t0 + d * 86400000)}" y="${H - 8}" text-anchor="middle" fill="#B5A99C" font-size="11">J${d}</text>`;
  const ligne = (key, Y, coul) => {
    let pts = [], prev = null;
    for (const p of cl.points) {
      if (p[key] == null) continue;
      const tx = t(p.h);
      if (prev != null && tx - prev > 3 * 3600000 && pts.length) { g += `<polyline points="${pts.join(" ")}" fill="none" stroke="${coul}" stroke-width="1.8" stroke-linejoin="round"/>`; pts = []; }
      pts.push(`${X(tx).toFixed(1)},${Y(p[key]).toFixed(1)}`); prev = tx;
    }
    if (pts.length) g += `<polyline points="${pts.join(" ")}" fill="none" stroke="${coul}" stroke-width="1.8" stroke-linejoin="round"/>`;
  };
  ligne("hr", YH, "#8FB8E0"); ligne("t", YT, "#E8B04A");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", "100%");
  svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Température et hygrométrie de la cave depuis le début du lot");
  svg.innerHTML = g;
  return svg;
}

const IND_LIB = { bon: "Bon", moyen: "Moyen", mauvais: "Mauvais" };
const indPill = (niv, titre) => niv ? h("span", { class: `pill ind-${niv}`, title: titre || null }, IND_LIB[niv]) : null;

function climatPanel(cl, pl) {
  const b = cl.bilan;
  const cons = [cl.consigne_temp != null ? `${fmtN(cl.consigne_temp)} °C ± ${fmtN(cl.ecart_temp)}` : null, cl.consigne_hr != null ? `${fmtN(cl.consigne_hr, 0)} % ± ${fmtN(cl.ecart_hr, 0)}` : null].filter(Boolean).join(" · ");
  return h("section", { class: "panel" },
    h("div", { class: "row", style: "justify-content:space-between" }, h("h2", { style: "margin:0" }, "Conditions de cave"), b ? indPill(b.indicateur, b.part_consigne != null ? `Dans la consigne ${b.part_consigne} % du temps de sèche` : null) : null),
    climatSVG(cl, pl),
    h("div", { class: "row sub" }, h("span", { style: "color:#E8B04A" }, "━ température"), h("span", { style: "color:#8FB8E0" }, "━ hygrométrie"),
      cons ? h("span", {}, `┅ zones de consigne : ${cons}`) : h("span", {}, "pas de consigne (recette ou réglages)")),
    b ? h("div", { class: "kpis" },
      h("div", {}, h("div", { class: "sub" }, "Température pendant la sèche"), h("div", { class: "big" }, b.temp_moy != null ? `${fmtN(b.temp_moy)} °C` : "—"), b.temp_min != null ? h("div", { class: "sub" }, `${fmtN(b.temp_min)} à ${fmtN(b.temp_max)} °C`) : null),
      h("div", {}, h("div", { class: "sub" }, "Hygrométrie pendant la sèche"), h("div", { class: "big" }, b.hr_moy != null ? `${fmtN(b.hr_moy, 0)} %` : "—"), b.hr_min != null ? h("div", { class: "sub" }, `${fmtN(b.hr_min, 0)} à ${fmtN(b.hr_max, 0)} %`) : null),
      b.part_consigne != null ? h("div", {}, h("div", { class: "sub" }, "Temps dans la consigne"), h("div", { class: "big" }, `${b.part_consigne} %`), h("div", { class: "sub" }, `depuis le début de la sèche (${b.heures} h relevées)`)) : null,
      b.part_consigne_24h != null ? h("div", {}, h("div", { class: "sub" }, "Dans la consigne, récemment"), h("div", { class: "big" }, `${b.part_consigne_24h} %`),
        h("div", { class: "sub" }, `dernières 24 h${b.part_consigne_7j != null ? ` · ${b.part_consigne_7j} % sur 7 jours` : ""}`)) : null)
      : h("div", { class: "sub" }, "Le bilan (moyennes, temps dans la consigne) se calcule à partir du début de la sèche."));
}

function reglagesCave(reg, cap) {
  const dl = (id, list) => h("datalist", { id }, list.map(x => h("option", { value: x.id || x }, x.nom ? `${x.nom}${x.etat != null ? ` · ${x.etat}${x.unite || ""}` : ""}` : null)));
  async function save(e) {
    e.preventDefault();
    const f = e.target, v = n => f[n].value.trim();
    try {
      await api("reglages", { method: "PUT", body: Object.fromEntries(["capteur_temperature", "capteur_humidite", "consigne_temperature", "consigne_humidite",
        "alerte_ecart_temperature", "alerte_ecart_humidite", "alerte_duree_hors_consigne", "alerte_vitesse_max", "alerte_vitesse_min",
        "alerte_cellule_muette_h", "notification_service", "notification_niveau"].map(k => [k, v(k)])) });
      const changes = [["temperature", "capteur_temperature"], ["humidite", "capteur_humidite"]].filter(([, k]) => reg[k] && v(k) !== reg[k]);
      for (const [, k] of changes) reg[k] = v(k);
      if (changes.length && confirm("Capteur changé : effacer les relevés de l'ancien capteur et relire 10 jours d'historique du nouveau ?")) {
        for (const [col] of changes) await api(`climat?colonne=${col}`, { method: "DELETE" });
        toast("Réglages enregistrés, relevés de cave remplacés");
      } else toast("Réglages de la cave enregistrés");
    } catch (err) { toast(err.message, true); }
  }
  async function effacer() {
    if (!confirm("Effacer tous les relevés de température et d'hygrométrie de la cave ? Les 10 derniers jours seront relus depuis les capteurs réglés ci-dessus (s'ils sont enregistrés).")) return;
    try { const r = await api("climat?colonne=toutes", { method: "DELETE" }); toast(`${r.effaces} relevés effacés${r.relus ? `, ${r.relus} relus` : ""}`); }
    catch (err) { toast(err.message, true); }
  }
  async function tester() {
    try { const r = await api("alertes/evaluer", { method: "POST" });
      toast(`${r.actives} alerte${r.actives > 1 ? "s" : ""} en cours`); majBadgeAlertes();
    } catch (err) { toast(err.message, true); }
  }
  const champ = (lib, name, ph, extra = {}) => h("label", {}, lib, h("input", { name, value: reg[name], placeholder: ph, inputmode: extra.list ? null : "decimal", ...extra }));
  return h("form", { class: "panel", id: "cave", style: "margin-top:20px", onsubmit: save },
    h("h2", {}, "Cave et alertes"),
    h("div", { class: "sub" }, "Capteurs de la cave lus dans Home Assistant à chaque collecte. Leurs relevés s'affichent sur chaque lot, à côté de la courbe de perte, et dans l'historique."),
    dl("dl-temp", cap.temperature), dl("dl-hr", cap.humidite), dl("dl-notify", cap.notify),
    h("div", { class: "fields" },
      champ("Capteur de température", "capteur_temperature", "sensor.cave_temperature", { list: "dl-temp" }),
      champ("Capteur d'hygrométrie", "capteur_humidite", "sensor.cave_humidite", { list: "dl-hr" }),
      champ("Consigne température (°C)", "consigne_temperature", "ex. 13"),
      champ("Consigne hygrométrie (%)", "consigne_humidite", "ex. 75")),
    h("div", { class: "sub" }, "Les consignes de sèche d'une recette remplacent celles-ci pour ses lots."),
    h("h3", {}, "Seuils"),
    h("div", { class: "fields" },
      champ("Écart toléré température (± °C)", "alerte_ecart_temperature", "2"),
      champ("Écart toléré hygrométrie (± %)", "alerte_ecart_humidite", "5"),
      champ("Hors consigne depuis (min)", "alerte_duree_hors_consigne", "60"),
      champ("Sèche trop rapide au-delà de (%/j)", "alerte_vitesse_max", "1,5"),
      champ("Perte qui stagne en dessous de (%/j)", "alerte_vitesse_min", "0,1"),
      champ("Cellule muette depuis (h)", "alerte_cellule_muette_h", "3")),
    h("div", { class: "sub" }, "Laisse un seuil vide pour couper l'alerte correspondante. Les vitesses se calculent sur les 7 derniers jours de sèche (cellules et pesées du tour de cave)."),
    h("h3", {}, "Notifications"),
    h("div", { class: "fields" },
      champ("Service de notification", "notification_service", "notify.mobile_app_mon_telephone", { list: "dl-notify" }),
      h("label", {}, "À partir du niveau", h("select", { name: "notification_niveau" },
        Object.entries(NIV_ALERTE).map(([k, l]) => h("option", { value: k, selected: reg.notification_niveau === k }, l))))),
    h("div", { class: "sub" }, "Chaque nouvelle alerte crée une notification dans Home Assistant. Avec un service notify (application mobile), elle t'arrive aussi sur le téléphone."),
    h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Enregistrer"), h("button", { type: "button", class: "btn", onclick: tester }, "Vérifier les alertes maintenant"), h("a", { class: "btn", href: "#/alertes" }, "Voir les alertes"),
      h("button", { type: "button", class: "btn danger", style: "margin-left:auto", onclick: effacer }, "Effacer les relevés de cave")));
}

async function viewLotModifier(id) {
  const [l, recettes] = await Promise.all([api(`lots/${id}`), api("recettes")]);
  const st = { recette: recettes.find(r => r.id === l.recette_id) || { id: l.recette_id, salage_mode: l.salage_mode, jours_salage_par_cm: l.jours_salage_par_cm },
    commune: !!l.commune, prep: fmtDuree(l.temps_prep_min), prepSaisi: true, melee: l.melee_g ? String(l.melee_g).replace(".", ",") : "", meleeN: l.melee_pieces ? String(l.melee_pieces) : "", participants: l.participants || "",
    pieces: l.pieces.map(p => ({ id: p.id, numero: p.numero, poids: String(p.poids_depart_g).replace(".", ","), ep: p.epaisseur_cm != null ? String(p.epaisseur_cm).replace(".", ",") : "", mesures: p.nb_mesures + p.pesees.length })) };
  const enCm = () => st.recette.salage_mode === "cm" && !!st.recette.jours_salage_par_cm;
  const box = h("div", { style: "display:flex;flex-direction:column;gap:8px" });
  function draw() {
    box.replaceChildren(...st.pieces.map((v, i) => h("div", { class: "row" },
      h("span", { class: "muted", style: "width:36px" }, v.id ? `#${v.numero}` : "+"),
      h("input", { type: "text", inputmode: "decimal", placeholder: "Poids en g", value: v.poids, style: "max-width:150px", "aria-label": `Poids de départ pièce ${v.numero || i + 1} en grammes`, oninput: e => { v.poids = e.target.value; } }),
      h("span", { class: "muted" }, "g"),
      enCm() ? [h("input", { type: "text", inputmode: "decimal", placeholder: "Épaisseur", value: v.ep, style: "max-width:110px", "aria-label": `Épaisseur pièce ${v.numero || i + 1} en cm`, oninput: e => { v.ep = e.target.value; } }), h("span", { class: "muted" }, "cm")] : null,
      st.pieces.length > 1 ? h("button", { type: "button", class: "btn sm icon", "aria-label": `Retirer la pièce ${v.numero || i + 1}`, onclick: () => {
        if (v.mesures && !confirm(`La pièce #${v.numero} a ${v.mesures} pesée${v.mesures > 1 ? "s" : ""} : elles seront supprimées avec elle. Continuer ?`)) return;
        st.pieces.splice(i, 1); draw(); } }, "×") : null)));
  }
  const choix = recettes.filter(r => r.type_code === l.type_code);
  if (!choix.some(r => r.id === l.recette_id)) choix.unshift({ id: l.recette_id, nom: l.recette_nom, version: l.recette_version, archivee: true });
  async function submit(e) {
    e.preventDefault();
    const f = e.target;
    const pieces = st.pieces.map(p => ({ id: p.id || null, poids_g: num(p.poids), epaisseur_cm: enCm() ? num(p.ep) : null }));
    if (pieces.some(p => !(p.poids_g > 0))) return toast("Poids manquant pour une pièce", true);
    const suppr = l.pieces.length - pieces.filter(p => p.id).length;
    if (suppr && !confirm(`${suppr} pièce${suppr > 1 ? "s" : ""} retirée${suppr > 1 ? "s" : ""} du lot. Enregistrer ?`)) return;
    try {
      await api(`lots/${l.id}`, { method: "PUT", body: { debut: f.debut.value, notes: f.notes.value || null, recette_id: +f.recette.value, pieces, ...viandeBody(st) } });
      toast(`Lot ${l.code} modifié`); location.hash = `#/lots/${l.id}`;
    } catch (err) { toast(err.message, true); }
  }
  draw();
  return [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, `Modifier ${l.code}`), h("div", { class: "sub" }, `${l.type_libelle} · ${l.recette_nom}`))),
    h("form", { class: "panel", onsubmit: submit },
      h("div", { class: "fields" },
        h("label", {}, "Recette", h("select", { name: "recette", onchange: e => { st.recette = recettes.find(r => r.id == e.target.value) || st.recette; draw(); } },
          choix.map(r => h("option", { value: r.id, selected: r.id === l.recette_id }, `${r.nom} (v${r.version})${r.archivee ? " · archivée" : ""}`)))),
        h("label", {}, "Date de début", h("input", { type: "date", name: "debut", value: l.cree_le.slice(0, 10), required: true }))),
      h("div", { class: "sub" }, "Changer la date de début déplace aussi le début de la première étape. Le code du lot ne change pas."),
      h("div", {}, h("h2", {}, "Pièces — poids avant salage"), box),
      h("button", { type: "button", class: "btn", style: "align-self:flex-start", onclick: () => { st.pieces.push({ id: null, poids: "", ep: "", mesures: 0 }); draw(); } }, "+ Ajouter une pièce"),
      h("div", { class: "sub" }, "La durée prévue de l'étape en cours (salage) est recalculée avec les nouveaux poids et épaisseurs."),
      viandeFields(st, () => {}),
      h("label", {}, "Notes", h("textarea", { name: "notes", value: l.notes ?? "" })),
      h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Enregistrer"), h("a", { class: "btn", href: `#/lots/${l.id}` }, "Annuler"))),
  ];
}

const ROUTES = [
  [/^#?\/?$/, viewLots, "lots"],
  [/^#\/lots\/nouveau$/, viewLotNew, "lots"],
  [/^#\/lots\/(\d+)$/, viewLot, "lots"],
  [/^#\/lots\/(\d+)\/modifier$/, viewLotModifier, "lots"],
  [/^#\/alertes$/, viewAlertes, "alertes"],
  [/^#\/recettes$/, viewRecettes, "recettes"],
  [/^#\/recettes\/nouveau$/, () => viewRecetteForm(null), "recettes"],
  [/^#\/recettes\/(\d+)$/, viewRecetteForm, "recettes"],
  [/^#\/cave$/, viewCave, "cave"],
  [/^#\/produits$/, viewProduits, "reglages"],
  [/^#\/ingredients$/, viewIngredients, "reglages"],
  [/^#\/historique$/, viewHistorique, "historique"],
  [/^#\/calendrier(?:\/(\d{4}-\d{2}))?$/, viewCalendrier, "calendrier"],
  [/^#\/reglages(?:#cave)?$/, viewReglages, "reglages"],
  [/^#\/etapes$/, viewEtapes, "reglages"],
  [/^#\/process$/, viewProcessList, "reglages"],
  [/^#\/process\/nouveau$/, () => viewProcessForm(null), "reglages"],
  [/^#\/process\/(\d+)$/, viewProcessForm, "reglages"],
];

async function route() {
  const hash = location.hash || "#/";
  const [re, fn, nav] = ROUTES.find(([re]) => re.test(hash)) || ROUTES[0];
  document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === nav));
  try {
    const m = hash.match(re);
    $view.replaceChildren(...[await fn(m && m[1])].flat(Infinity).filter(Boolean));
  } catch (err) {
    $view.replaceChildren(h("div", { class: "empty" }, `Erreur : ${err.message}`));
  }
  const ancre = hash.split("#")[2];
  const cible = ancre && document.getElementById(ancre);
  if (cible) cible.scrollIntoView(); else window.scrollTo(0, 0);
  if (nav !== "alertes") majBadgeAlertes();
}

/* Pièce scannée (QR de son étiquette) : bandeau en tête de la fiche du lot pour la sortir en un appui,
   à la date du jour, puis l'annuler si besoin. Le scan seul ne sort rien : le QR sert aussi à consulter. */
let SCAN = null;   // { lot_id, numero, fait }
function scanBandeau(l) {
  if (!SCAN || SCAN.lot_id !== l.id) return null;
  const p = l.pieces.find(x => x.numero === SCAN.numero);
  if (!p) return null;
  const fermer = () => { SCAN = null; route(); };
  const bouton = (txt, cls, fn) => h("button", { type: "button", class: `btn ${cls}`, onclick: fn }, txt);
  async function sortir() {
    try {
      const r = await avecControleHausse(force => api(`pieces/${p.id}/sortie`, { method: "POST", body: { date: today(), force } }));
      if (!r) return;
      SCAN.fait = true;
      toast(r.toutes_sorties ? "Toutes les pièces du lot sont sorties : tu peux clore le lot." : `Pièce #${p.numero} sortie`);
      route();
    } catch (e) { toast(e.message, true); }
  }
  async function annuler() {
    try { await api(`pieces/${p.id}/sortie`, { method: "DELETE" }); SCAN.fait = false; toast(`Pièce #${p.numero} remise en cave`); route(); } catch (e) { toast(e.message, true); }
  }
  if (l.statut === "termine")
    return h("section", { class: "panel scan" }, h("div", {}, h("strong", {}, `Pièce #${p.numero}`), h("div", { class: "sub" }, "Lot terminé : rien à sortir.")), bouton("Fermer", "", fermer));
  if (p.sortie_le)
    return h("section", { class: "panel scan" },
      h("div", {}, h("strong", {}, SCAN.fait ? `Pièce #${p.numero} sortie aujourd'hui` : `Pièce #${p.numero} déjà sortie le ${fmtD(p.sortie_le)}`),
        h("div", { class: "sub" }, `${l.type_libelle} · ${l.code}`)),
      h("div", { class: "row" }, bouton("Annuler la sortie", "", annuler), bouton("Fermer", "", fermer)));
  return h("section", { class: "panel scan" },
    h("div", {}, h("strong", {}, `Pièce #${p.numero} scannée`), h("div", { class: "sub" }, `${l.type_libelle} · ${l.code} · ${p.dernier_poids_g ? fmtG(p.dernier_poids_g) + " · " : ""}perte ${fmtP(p.perte_pct)}`)),
    h("div", { class: "row" }, bouton(`Sortir aujourd'hui`, "pri big", sortir), bouton("Juste consulter", "", fermer)));
}

/* QR code scanné : la page Home Assistant est ouverte avec ?lot=CODE[&piece=N] ; on ouvre la fiche du lot. */
async function lienQR() {
  let t;
  try { t = window.top.location; if (t.origin !== location.origin) return; } catch { return; }
  const q = new URLSearchParams(t.search || location.search);
  const code = q.get("lot");
  if (!code) return;
  try {
    const { id } = await api(`lot-par-code/${encodeURIComponent(code)}`);
    const n = parseInt(q.get("piece"), 10);
    SCAN = n ? { lot_id: id, numero: n, fait: false } : null;
    location.hash = `#/lots/${id}`;
    q.delete("lot"); q.delete("piece");
    const reste = q.toString();
    window.top.history.replaceState(window.top.history.state, "", t.pathname + (reste ? "?" + reste : "") + t.hash);
  } catch (e) { toast(`Lot ${code} introuvable`, true); }
}

window.addEventListener("hashchange", route);
chargerEtapes().then(lienQR).then(route);
