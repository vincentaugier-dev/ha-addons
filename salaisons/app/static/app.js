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

async function viewLots() {
  const lots = await api("lots");
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, "Lots"), h("div", { class: "sub" }, `${lots.length} lot${lots.length > 1 ? "s" : ""}`)),
      h("a", { class: "btn pri", href: "#/lots/nouveau" }, "Nouveau lot")),
    lots.length ? h("div", { class: "grid" }, lots.map(lotCard))
      : h("div", { class: "empty" }, "Aucun lot. Crée d'abord une recette, puis un lot."),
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
    h("div", { class: "row" }, h("span", { class: "pill" }, l.type_libelle), h("span", { class: "sub" }, l.code)),
    h("div", { class: "t" }, `${l.recette_nom}`),
    h("div", { class: "sub" }, `${l.pieces.length} pièce${l.pieces.length > 1 ? "s" : ""} · ${fmtG(l.poids_total_g)} · v${l.recette_version}`),
    h("div", { class: "row" }, h("span", {}, ph ? PHASES[ph.type] || ph.type : "Terminé"), fin, perteMoy(l) != null ? h("span", { class: "pill" }, `−${fmtN(perteMoy(l))} %`) : null));
}

function perteMoy(l) {
  const ps = l.pieces.filter(p => p.perte_pct != null);
  return ps.length ? ps.reduce((a, p) => a + p.perte_pct, 0) / ps.length : null;
}

async function viewLot(id) {
  const l = await api(`lots/${id}`);
  const enCours = l.statut !== "termine";
  const [cel, cb] = await Promise.all([
    enCours ? api("cellules").catch(() => null) : null,
    l.pieces.some(p => p.nb_mesures || p.pesees.length) ? api(`lots/${id}/courbe`).catch(() => null) : null,
  ]);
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
  const cols = [["#", 0], ...(enCours ? [["Cellule", 0]] : []), ["Départ", 1], ...(enSalage ? [["Salage", 1], ["Sortie", 1]] : []), ["Pré-sèche", 1], ["Dernier poids", 1], ["Perte", 1], ["Perte sèche", 1], [`Cible −${fmtN(l.objectif_perte_pct)} %`, 1]];
  async function changerPhoto() {
    try { if (await envoyerPhoto(`lots/${l.id}/photo`)) route(); } catch (e) { toast(e.message, true); }
  }
  async function retirerPhoto() {
    try { await api(`lots/${l.id}/photo`, { method: "DELETE" }); toast("Photo du lot retirée"); route(); } catch (e) { toast(e.message, true); }
  }
  return [
    h("div", { class: "hero" + (l.image.source === "illustration" ? " ill" : "") },
      img(l.image.full, `Photo — ${l.recette_nom}`),
      h("div", { class: "hero-actions" },
        h("button", { type: "button", class: "btn sm glass", onclick: changerPhoto }, l.image.source === "lot" ? "Changer la photo" : "Photo du lot"),
        l.image.source === "lot" ? h("button", { type: "button", class: "btn sm glass", onclick: retirerPhoto }, "Retirer") : null),
      l.image.source !== "lot" ? h("span", { class: "hero-note" }, l.image.source === "type" ? `Photo par défaut · ${l.type_libelle}` : "Illustration") : null),
    h("div", { class: "head" },
      h("div", {},
        h("div", { class: "row" }, h("span", { class: "pill" }, l.type_libelle), h("span", { class: "sub" }, `${l.code} · démarré le ${fmtD(l.cree_le.slice(0, 10))}`),
          l.statut === "termine" ? h("span", { class: "pill acc" }, `Terminé le ${fmtD(l.termine_le)}`) : null),
        h("h1", {}, l.recette_nom),
        h("div", { class: "sub" }, h("a", { href: `#/recettes/${l.recette_id}` }, `Recette v${l.recette_version}`), ` · objectif −${fmtN(l.objectif_perte_pct)} %`)),
      h("div", { class: "row" },
        h("a", { class: "btn", href: `api/lots/${l.id}/pdf`, download: `lot-${l.code}.pdf` }, "Fiche PDF"),
        h("a", { class: "btn", href: "#/" }, "Retour"))),
    h("div", { class: "split" },
      h("div", { class: "main" },
        h("section", { class: "panel", style: "overflow-x:auto" },
          h("h2", {}, "Pièces"),
          h("table", {},
            h("thead", {}, h("tr", {}, cols.map(c => h("th", { class: c[1] ? "num" : null }, c[0])))),
            h("tbody", {}, l.pieces.map(p => h("tr", {},
              h("td", {}, p.numero), enCours ? h("td", {}, selCellule(p)) : null, h("td", { class: "num" }, fmtG(p.poids_depart_g)),
              enSalage ? [h("td", { class: "num" }, `${p.jours_salage} j`), h("td", { class: "num" }, fmtD(addDays(l.cree_le.slice(0, 10), p.jours_salage)))] : null,
              h("td", { class: "num" }, p.poids_pre_seche_g ? fmtG(p.poids_pre_seche_g) : "—"),
              h("td", { class: "num" }, p.dernier_poids_g ? [(p.estime ? "≈ " : "") + fmtG(p.dernier_poids_g), h("div", { class: "sub" }, sourceLabel(p))] : "—"),
              h("td", { class: "num" }, h("strong", {}, fmtP(p.perte_pct))),
              h("td", { class: "num" }, fmtP(p.perte_seche_pct)),
              h("td", { class: "num" }, fmtG(p.cible_g))))))),
        cb && (cb.series.length || cb.pesees.length > 1) ? h("section", { class: "panel" }, h("h2", {}, "Courbe de perte"), courbeSVG(cb), legende(cb)) : null,
        l.etapes_suivantes.length ? etapeForm(l) : null,
        h("section", { class: "panel" },
          h("h2", {}, "Étapes"),
          l.phases.map(p => h("div", { class: "row" },
            h("strong", {}, PHASES[p.type] || p.type),
            h("span", { class: "sub" }, `${fmtD(p.debut)} → ${p.fin ? fmtD(p.fin) : p.fin_prevue ? `prévu ${fmtD(p.fin_prevue)}` : "en cours"}`),
            p.bois ? h("span", { class: "pill" }, p.bois) : null,
            p.duree_h ? h("span", { class: "pill" }, `${fmtN(p.duree_h)} h`) : null,
            p.notes ? h("span", { class: "sub" }, p.notes) : null))),
        l.notes ? h("section", { class: "panel" }, h("h2", {}, "Notes"), h("div", { style: "white-space:pre-line" }, l.notes)) : null),
      h("aside", { class: "side" },
        h("section", { class: "panel" },
          h("div", { class: "sub" }, "Poids total de départ"), h("div", { class: "big" }, fmtG(l.poids_total_g)),
          perteMoy(l) != null ? [h("div", { class: "sub" }, "Perte moyenne"), h("div", { class: "big" }, fmtP(perteMoy(l)))] : null,
          l.vitesse_pct_j != null ? [h("div", { class: "sub" }, "Vitesse (72 h, cellules)"), h("div", { class: "big" }, `${fmtN(l.vitesse_pct_j, 2)} %/j`)] : null,
          l.fin_estimee ? [h("div", { class: "sub" }, "Objectif atteint vers (au rythme actuel)"), h("div", { class: "big" }, fmtD(l.fin_estimee))] : null,
          ph && ph.fin_prevue ? [h("div", { class: "sub" }, `Fin ${(PHASES[ph.type] || ph.type).toLowerCase()}`), h("div", { class: "big" }, fmtD(ph.fin_prevue))] : null),
        quantitesPanel(l.quantites, l.poids_total_g))),
  ];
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
  return h("form", { class: "panel", onsubmit: submit },
    h("h2", {}, "Passer à l'étape suivante"),
    h("div", { class: "fields" },
      h("label", {}, "Étape", h("select", { onchange: e => { st.type = e.target.value; draw(); } },
        l.etapes_suivantes.map(t => h("option", { value: t }, t === "termine" ? "Terminer le lot" : PHASES[t])))),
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
    for (const l of lots) for (const p of l.pieces) { const g = num(e.target[`p${p.id}`].value); if (g) pesees.push({ piece_id: p.id, poids_g: g }); }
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
          h("tbody", {}, l.pieces.map(p => h("tr", {},
            h("td", {}, p.numero), h("td", { class: "num" }, fmtG(p.poids_depart_g)),
            h("td", { class: "num" }, p.dernier_poids_g ? `${p.estime ? "≈ " : ""}${fmtG(p.dernier_poids_g)} · ${sourceLabel(p)}` : "—"),
            h("td", { class: "num" }, fmtP(p.perte_pct)), h("td", { class: "num" }, fmtG(p.cible_g)),
            h("td", { class: "num" }, h("input", { name: `p${p.id}`, inputmode: "decimal", style: "width:120px;margin-left:auto", "aria-label": `Poids ${l.code} pièce ${p.numero}` })))))))),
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

const COULEURS = ["#E07A4F", "#8FB8E0", "#9CCB96", "#E8B04A"];
function courbeSVG(cb) {
  const W = 640, H = 240, L = 40, R = 12, T = 12, B = 28;
  const t = iso => new Date(iso.length === 10 ? iso + "T00:00:00" : iso).getTime();
  const t0 = t(cb.debut);
  const tous = [...cb.series.flatMap(s => s.points.map(p => t(p[0]))), ...cb.pesees.map(p => t(p.le)), Date.now()];
  if (cb.fin_estimee) tous.push(t(cb.fin_estimee));
  const t1 = Math.max(...tous) + 86400000;
  const yMax = Math.ceil(Math.max(cb.objectif + 5, ...cb.series.flatMap(s => s.points.map(p => p[1])), ...cb.pesees.map(p => p.perte)) / 10) * 10;
  const X = v => L + (v - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - v / yMax) * (H - T - B);
  let g = "";
  for (let v = 0; v <= yMax; v += 10) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#3A2E25"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#B5A99C" font-size="11">${v} %</text>`;
  const jours = (t1 - t0) / 86400000, pas = jours > 60 ? 14 : jours > 20 ? 7 : jours > 8 ? 2 : 1;
  for (let d = 0; d <= jours; d += pas) { const x = X(t0 + d * 86400000);
    g += `<text x="${x}" y="${H - 8}" text-anchor="middle" fill="#B5A99C" font-size="11">J${d}</text>`; }
  g += `<line x1="${L}" x2="${W - R}" y1="${Y(cb.objectif)}" y2="${Y(cb.objectif)}" stroke="#9CCB96" stroke-dasharray="5 5"/>`;
  g += `<text x="${W - R}" y="${Y(cb.objectif) - 5}" text-anchor="end" fill="#9CCB96" font-size="11">objectif ${cb.objectif} %</text>`;
  cb.series.forEach((s, i) => {
    const pts = s.points.map(p => `${X(t(p[0])).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ");
    g += `<polyline points="${pts}" fill="none" stroke="${COULEURS[i % 4]}" stroke-width="2.5" stroke-linejoin="round"/>`;
  });
  if (cb.fin_estimee && cb.series.length) {
    const der = cb.series.map(s => s.points[s.points.length - 1]);
    const tx = Math.max(...der.map(p => t(p[0]))), py = der.reduce((a, p) => a + p[1], 0) / der.length;
    g += `<line x1="${X(tx)}" y1="${Y(py)}" x2="${X(t(cb.fin_estimee))}" y2="${Y(cb.objectif)}" stroke="#E07A4F" stroke-opacity=".6" stroke-width="2" stroke-dasharray="4 5"/>`;
  }
  for (const p of cb.pesees) g += `<circle cx="${X(t(p.le))}" cy="${Y(p.perte)}" r="3.5" fill="#F3EDE6" stroke="#17130F" stroke-width="1"/>`;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", "100%");
  svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Courbe de perte en pourcentage depuis le début du lot");
  svg.innerHTML = g;
  return svg;
}
function legende(cb) {
  return h("div", { class: "row sub" },
    cb.series.map((s, i) => h("span", { style: `color:${COULEURS[i % 4]}` }, `━ pièce #${s.numero} (cellule)`)),
    cb.pesees.length ? h("span", { style: "color:#F3EDE6" }, "● pesées manuelles") : null,
    cb.fin_estimee ? h("span", { style: "color:#E07A4F" }, "┅ projection") : null,
    h("span", { style: "color:#9CCB96" }, "┅ objectif"));
}

function quantitesPanel(qs, total) {
  return h("section", { class: "panel" },
    h("h2", {}, `Quantités pour ${fmtG(total || 0)}`),
    qs.length ? h("table", {}, h("tbody", {}, qs.map(q => h("tr", {},
      h("td", {}, q.nom), h("td", { class: "num muted" }, `${fmtN(q.g_par_kg)} g/kg`), h("td", { class: "num" }, h("strong", {}, `${fmtN(q.quantite_g)} g`))))))
      : h("div", { class: "sub" }, "Aucun ingrédient dans la recette."));
}

async function viewLotNew() {
  const recettes = await api("recettes");
  if (!recettes.length) return [h("h1", {}, "Nouveau lot"), h("div", { class: "empty" }, "Aucune recette. ", h("a", { href: "#/recettes/nouveau" }, "Créer une recette"))];
  const st = { recette: recettes[0], debut: today(), pieces: [""] };
  const piecesBox = h("div", { style: "display:flex;flex-direction:column;gap:8px" });
  const side = h("aside", { class: "side" });
  const selRec = h("select", { onchange: e => { st.recette = recettes.find(r => r.id == e.target.value); refresh(); } },
    recettes.map(r => h("option", { value: r.id }, `${r.type_libelle} — ${r.nom} (v${r.version})`)));

  function drawPieces(focusLast) {
    piecesBox.replaceChildren(...st.pieces.map((v, i) => h("div", { class: "row" },
      h("span", { class: "muted", style: "width:28px" }, `#${i + 1}`),
      h("input", { type: "text", inputmode: "decimal", placeholder: "Poids en g", value: v, style: "max-width:180px", "aria-label": `Poids pièce ${i + 1} en grammes`,
        oninput: e => { st.pieces[i] = e.target.value; refresh(); },
        onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); st.pieces.push(""); drawPieces(true); } } }),
      h("span", { class: "muted" }, "g"),
      st.pieces.length > 1 ? h("button", { type: "button", class: "btn sm icon", "aria-label": `Retirer la pièce ${i + 1}`, onclick: () => { st.pieces.splice(i, 1); drawPieces(); refresh(); } }, "×") : null)));
    if (focusLast) piecesBox.querySelector("div:last-child input").focus();
  }

  function refresh() {
    const r = st.recette, poids = st.pieces.map(num).filter(p => p > 0), total = poids.reduce((a, b) => a + b, 0);
    const qs = r.ingredients.map(l => ({ nom: l.nom, g_par_kg: l.g_par_kg, quantite_g: Math.round(l.g_par_kg * total / 100) / 10 }));
    let salage = null;
    if (r.jours_salage_par_kg && poids.length) {
      const j = Math.max(...poids.map(p => Math.max(r.salage_min_jours || 1, Math.ceil(p / 1000 * r.jours_salage_par_kg))));
      salage = [h("div", { class: "sub" }, `Salage sous vide · ${fmtN(r.jours_salage_par_kg)} j/kg${r.salage_min_jours ? ` · min ${r.salage_min_jours} j` : ""}`), h("div", { class: "big" }, `${j} j → ${fmtD(addDays(st.debut, j))}`)];
    }
    side.replaceChildren(...[
      h("section", { class: "panel" },
        h("div", { class: "sub" }, `${poids.length} pièce${poids.length > 1 ? "s" : ""} · poids total`), h("div", { class: "big" }, fmtG(total)),
        h("div", { class: "sub" }, `Cible −${fmtN(r.objectif_perte_pct)} %`), h("div", { class: "big" }, fmtG(total * (1 - r.objectif_perte_pct / 100))),
        salage),
      quantitesPanel(qs, total),
      r.alertes.length ? h("div", { class: "alert" }, r.alertes.join(" · ")) : null].filter(Boolean));
  }

  async function submit(e) {
    e.preventDefault();
    const pieces = st.pieces.map(num).filter(p => p != null);
    if (!pieces.length) return toast("Saisis au moins une pièce", true);
    try {
      const lot = await api("lots", { method: "POST", body: { recette_id: st.recette.id, debut: st.debut, pieces, notes: e.target.notes.value || null } });
      toast(`Lot ${lot.code} créé`); location.hash = `#/lots/${lot.id}`;
    } catch (err) { toast(err.message, true); }
  }

  drawPieces(); refresh();
  return [
    h("div", { class: "head" }, h("h1", {}, "Nouveau lot")),
    h("div", { class: "split" },
      h("form", { class: "panel main", onsubmit: submit },
        h("div", { class: "fields" },
          h("label", {}, "Recette", selRec),
          h("label", {}, "Date de début", h("input", { type: "date", value: st.debut, required: true, onchange: e => { st.debut = e.target.value; refresh(); } }))),
        h("div", {}, h("h2", {}, "Pièces — poids avant salage"), h("div", { class: "sub", style: "margin:-6px 0 12px" }, "Entrée ajoute une ligne."), piecesBox),
        h("button", { type: "button", class: "btn", style: "align-self:flex-start", onclick: () => { st.pieces.push(""); drawPieces(true); } }, "+ Ajouter une pièce"),
        h("label", {}, "Notes", h("textarea", { name: "notes", placeholder: "Origine de la viande, boucher, remarques…" })),
        h("div", { class: "row" }, h("button", { class: "btn pri", type: "submit" }, "Créer le lot"), h("a", { class: "btn", href: "#/" }, "Annuler"))),
      side),
  ];
}

async function viewRecettes() {
  const rs = await api("recettes");
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, "Recettes"), h("div", { class: "sub" }, "Une recette utilisée par un lot passe en nouvelle version quand on la modifie.")),
      h("a", { class: "btn pri", href: "#/recettes/nouveau" }, "Nouvelle recette")),
    rs.length ? h("div", { class: "grid" }, rs.map(r => h("a", { class: "card", href: `#/recettes/${r.id}` },
      h("div", { class: "row" }, h("span", { class: "pill" }, r.type_libelle), h("span", { class: "sub" }, `v${r.version} · ${r.nb_lots} lot${r.nb_lots > 1 ? "s" : ""}`),
        r.alertes.length ? h("span", { class: "pill warn" }, "dose max dépassée") : null),
      h("div", { class: "t" }, r.nom),
      h("div", { class: "sub" }, [`objectif −${fmtN(r.objectif_perte_pct)} %`,
        r.jours_salage_par_kg ? `salage ${fmtN(r.jours_salage_par_kg)} j/kg${r.salage_min_jours ? ` (min ${r.salage_min_jours} j)` : ""}` : null,
        r.seche_temp_c != null ? `${fmtN(r.seche_temp_c)} °C` : null, r.seche_hr_pct != null ? `${fmtN(r.seche_hr_pct, 0)} % HR` : null].filter(Boolean).join(" · ")),
      h("div", { class: "sub" }, r.ingredients.map(i => `${i.nom} ${fmtN(i.g_par_kg)}`).join(" · ") || "—"))))
      : h("div", { class: "empty" }, "Aucune recette."),
  ];
}

async function viewRecetteForm(id) {
  const [types, ingr, rec] = await Promise.all([api("types"), api("ingredients"), id ? api(`recettes/${id}`) : null]);
  const actifs = ingr.filter(i => i.actif || (rec && rec.ingredients.some(l => l.ingredient_id === i.id)));
  const byId = Object.fromEntries(ingr.map(i => [i.id, i]));
  const st = {
    lignes: rec ? rec.ingredients.map(l => ({ ingredient_id: l.ingredient_id, g_par_kg: String(l.g_par_kg) })) : [{ ingredient_id: "", g_par_kg: "" }],
    salage: rec ? !!rec.jours_salage_par_kg : true,
  };
  const box = h("div", { style: "display:flex;flex-direction:column;gap:8px" });
  const alertBox = h("div");
  const salageField = h("div", { class: "fields", style: "grid-column:1/-1" },
    h("label", {}, "Salage sous vide (jours/kg)",
      h("input", { name: "jours", type: "text", inputmode: "decimal", value: rec?.jours_salage_par_kg ?? "", placeholder: "ex. 4" })),
    h("label", {}, "Durée minimale de salage (jours)",
      h("input", { name: "minj", type: "text", inputmode: "numeric", value: rec?.salage_min_jours ?? "", placeholder: "facultatif" })));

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
      jours_salage_par_kg: st.salage ? num(f.jours.value) : null,
      salage_min_jours: st.salage && num(f.minj.value) ? Math.round(num(f.minj.value)) : null,
      seche_temp_c: num(f.temp.value), seche_hr_pct: num(f.hr.value), notes: f.notes.value || null,
      ingredients: lignes.map(l => ({ ingredient_id: +l.ingredient_id, g_par_kg: num(l.g_par_kg) })),
    };
    if (st.salage && !body.jours_salage_par_kg) return toast("Indique la durée de salage en jours/kg", true);
    try {
      const r = await api(rec ? `recettes/${rec.id}` : "recettes", { method: rec ? "PUT" : "POST", body });
      toast(rec && r.id !== rec.id ? `Version ${r.version} créée` : "Recette enregistrée");
      location.hash = "#/recettes";
    } catch (err) { toast(err.message, true); }
  }

  async function remove() {
    if (!confirm(`Supprimer la recette « ${rec.nom} » ?`)) return;
    try { await api(`recettes/${rec.id}`, { method: "DELETE" }); toast("Recette supprimée"); location.hash = "#/recettes"; }
    catch (err) { toast(err.message, true); }
  }

  draw();
  salageField.style.display = st.salage ? "" : "none";
  return [
    h("div", { class: "head" },
      h("div", {}, h("h1", {}, rec ? rec.nom : "Nouvelle recette"),
        rec ? h("div", { class: "sub" }, `v${rec.version} · ${rec.nb_lots} lot${rec.nb_lots > 1 ? "s" : ""}`, rec.nb_lots ? " — enregistrer créera la version " + (rec.version + 1) : "") : null)),
    h("form", { class: "panel", onsubmit: submit },
      h("div", { class: "fields" },
        h("label", {}, "Nom", h("input", { name: "nom", required: true, value: rec?.nom ?? "", readonly: rec ? true : null, placeholder: "ex. Nature" })),
        h("label", {}, "Produit", h("select", { name: "type" }, types.map(t => h("option", { value: t.id, selected: rec?.produit_type_id === t.id }, t.libelle)))),
        h("label", {}, "Objectif de perte (%)", h("input", { name: "objectif", required: true, inputmode: "decimal", value: rec?.objectif_perte_pct ?? "35" }))),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: st.salage, onchange: e => { st.salage = e.target.checked; salageField.style.display = st.salage ? "" : "none"; } }), "Salage sous vide avant la sèche"),
      h("div", { class: "fields" }, salageField,
        h("label", {}, "Sèche — température (°C)", h("input", { name: "temp", inputmode: "decimal", value: rec?.seche_temp_c ?? "", placeholder: "ex. 13" })),
        h("label", {}, "Sèche — hygrométrie (%)", h("input", { name: "hr", inputmode: "decimal", value: rec?.seche_hr_pct ?? "", placeholder: "ex. 75" }))),
      h("div", {}, h("h2", {}, "Ingrédients"), box,
        h("div", { class: "row", style: "margin-top:10px" },
          h("button", { type: "button", class: "btn sm", onclick: () => { st.lignes.push({ ingredient_id: "", g_par_kg: "" }); draw(); } }, "+ Ajouter un ingrédient"),
          h("a", { href: "#/ingredients", class: "sub" }, "Gérer le catalogue"))),
      alertBox,
      h("label", {}, "Notes", h("textarea", { name: "notes", value: rec?.notes ?? "" })),
      h("div", { class: "row" },
        h("button", { class: "btn pri", type: "submit" }, "Enregistrer"),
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

// ---------- routeur ----------
const ROUTES = [
  [/^#?\/?$/, viewLots, "lots"],
  [/^#\/lots\/nouveau$/, viewLotNew, "lots"],
  [/^#\/lots\/(\d+)$/, viewLot, "lots"],
  [/^#\/recettes$/, viewRecettes, "recettes"],
  [/^#\/recettes\/nouveau$/, () => viewRecetteForm(null), "recettes"],
  [/^#\/recettes\/(\d+)$/, viewRecetteForm, "recettes"],
  [/^#\/ingredients$/, viewIngredients, "ingredients"],
  [/^#\/cave$/, viewCave, "cave"],
  [/^#\/produits$/, viewProduits, "produits"],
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
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);
route();
