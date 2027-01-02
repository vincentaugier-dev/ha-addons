"use strict";
/* Lecture de QR codes dans le navigateur (jsQR, Apache-2.0). Autonome : aucune dépendance au reste du front.
   La caméra en direct demande une page en https ; sinon, lireImage() décode une photo prise avec le téléphone. */
const Scan = (() => {
  let lib = null;
  function charger() {
    return lib ||= new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = "static/jsqr.js";
      s.onload = ok;
      s.onerror = () => { lib = null; s.remove(); ko(new Error("Lecteur de QR code indisponible")); };
      document.head.append(s);
    });
  }
  const toile = document.createElement("canvas");
  function decoder(source, l, h, max) {
    const k = Math.min(1, max / Math.max(l, h));
    toile.width = Math.round(l * k); toile.height = Math.round(h * k);
    const ctx = toile.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, toile.width, toile.height);
    const r = jsQR(ctx.getImageData(0, 0, toile.width, toile.height).data, toile.width, toile.height, { inversionAttempts: "dontInvert" });
    return r && r.data ? r.data : null;
  }
  const cameraPossible = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  /* Lance la caméra dans <video> et appelle surCode(texte). Un code resté devant la caméra n'est signalé qu'une fois :
     il faut le retirer 2 s, ou en montrer un autre. Renvoie la fonction d'arrêt. */
  async function camera(video, surCode) {
    await charger();
    const flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
    let actif = true, minuteur, dernier = null, vu = 0;
    const stop = () => { actif = false; clearTimeout(minuteur); flux.getTracks().forEach(t => t.stop()); video.srcObject = null; };
    try { video.srcObject = flux; await video.play(); } catch (e) { stop(); throw e; }
    (function boucle() {
      if (!actif) return;
      if (video.videoWidth) {
        const c = decoder(video, video.videoWidth, video.videoHeight, 900), t = Date.now();
        if (c) {
          const nouveau = c !== dernier || t - vu > 2000;
          dernier = c; vu = t;
          if (nouveau) surCode(c);
        }
      }
      minuteur = setTimeout(boucle, 150);
    })();
    return stop;
  }

  async function lireImage(fichier) {
    await charger();
    const url = URL.createObjectURL(fichier);
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      for (const max of [1000, 1800, 600]) {
        const c = decoder(im, im.naturalWidth, im.naturalHeight, max);
        if (c) return c;
      }
      return null;
    } finally { URL.revokeObjectURL(url); }
  }
  return { cameraPossible, camera, lireImage };
})();
