/* Guilloches de « Visa ».
   Tout est calculé, rien n'est dessiné à la main ni importé.
   Règle de lecture :
     nombre de lobes  = l'agent qui tient le dossier
     couleur          = la destination
     tissage intérieur = le numéro du dossier (unique)                      */
(function () {
  const TAU = Math.PI * 2;

  /* Une bande tissée entre deux rayons : plusieurs sinusoïdes déphasées qui
     se croisent, dont le milieu ondule avec le nombre de lobes. */
  function bande({ r1, r2, lobes = 0, creux = 0, freq, fils, phase = 0, pas }) {
    const milieu = (r1 + r2) / 2, amp = (r2 - r1) / 2;
    const n = pas || Math.max(160, freq * 14);
    const courbes = [];
    for (let k = 0; k < fils; k++) {
      const dec = (TAU * k) / fils;
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = (TAU * i) / n;
        const onde = lobes ? Math.cos(lobes * t) : 0;
        const r = milieu * (1 + creux * onde) + amp * (0.82 + 0.18 * onde) * Math.sin(freq * t + dec);
        pts.push([r * Math.cos(t + phase - Math.PI / 2), r * Math.sin(t + phase - Math.PI / 2)]);
      }
      courbes.push(pts);
    }
    return courbes;
  }

  const trace = (pts, ox = 0, oy = 0, s = 1) =>
    pts.map(([x, y], i) => (i ? 'L' : 'M') + (ox + x * s).toFixed(2) + ' ' + (oy + y * s).toFixed(2)).join('');

  function graine(texte) {
    let h = 2166136261;
    for (const c of String(texte)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /* Les bandes d'une rosace. finesse : 1 (pastille de liste) à 3 (grand format). */
  function bandesRosace(cle, lobes, finesse) {
    const g = graine(cle);
    const a = 5 + (g % 6), b = 4 + ((g >>> 4) % 5), p = ((g >>> 8) % 100) / 100;
    const f = finesse;
    return [
      { r1: 0.70, r2: 0.97, lobes, creux: 0.085, freq: lobes * (f === 1 ? 3 : 5), fils: [3, 6, 10][f - 1] },
      { r1: 0.36, r2: 0.74, lobes, creux: 0.10, freq: a * (f === 1 ? 1 : 2), fils: [3, 6, 11][f - 1], phase: p },
      { r1: 0.10, r2: 0.40, lobes: 0, freq: b, fils: [2, 5, 9][f - 1], phase: p * 2 },
    ];
  }

  function rosace({ cle, lobes = 6, taille = 44, finesse = 1, classe = '', trait }) {
    const id = 'r' + graine(cle + lobes + taille + finesse).toString(36);
    const d = bandesRosace(cle, lobes, finesse).map((b) => bande(b).map((c) => trace(c)).join('')).join('');
    const w = trait || [0.045, 0.013, 0.0052][finesse - 1];
    return `<svg class="rosace ${classe}" width="${taille}" height="${taille}" viewBox="-1.02 -1.02 2.04 2.04" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--pays-a)"/><stop offset="1" stop-color="var(--pays-b)"/></linearGradient></defs>
      <path d="${d}" fill="none" stroke="url(#${id})" stroke-width="${w}"/></svg>`;
  }

  /* Ruban : amplitude(x) en pixels, x de 0 à 1. Sert de jauge et de graphique. */
  function ruban({ l, h, amplitude, fils = 9, tours = 14, de = 0, a = 1, decalage = 0 }) {
    let d = '';
    const n = Math.round(l / 1.6);
    for (let k = 0; k < fils; k++) {
      let p = '';
      const dec = (TAU * k) / fils;
      for (let i = 0; i <= n; i++) {
        const u = de + ((a - de) * i) / n;
        const y = h / 2 + decalage + amplitude(u) * Math.sin(TAU * tours * u + dec);
        p += (i ? 'L' : 'M') + (u * l).toFixed(1) + ' ' + y.toFixed(1);
      }
      d += p;
    }
    return d;
  }

  /* Fond de page : lignes ondulées serrées, fréquence propre à la destination.
     En SVG : net à 125 % de zoom, et calculé une seule fois par taille. */
  const cache = new Map();
  function fond(svg, { motif = 5 }) {
    const l = svg.clientWidth, h = svg.clientHeight;
    if (!l || !h) return;
    const cle = [motif, l, h].join();
    if (!cache.has(cle)) {
      const pas = 9, A = 26, familles = ['', ''];
      for (let fam = 0; fam < 2; fam++) {
        for (let y0 = -A * 2; y0 < h + A * 2; y0 += pas) {
          for (let x = 0; x <= l + 8; x += 8) {
            const u = x / l;
            const y = y0 + A * Math.sin(TAU * motif * u + y0 * 0.012 + fam * Math.PI) + A * 0.45 * Math.sin(TAU * (motif * 0.5 + 1) * u - y0 * 0.02);
            familles[fam] += (x ? 'L' : 'M') + x + ' ' + y.toFixed(1);
          }
        }
      }
      cache.set(cle, `<defs><linearGradient id="gf" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${l}" y2="${h / 2}"><stop offset="0" stop-color="var(--iris-a)"/><stop offset=".5" stop-color="var(--iris-b)"/><stop offset="1" stop-color="var(--iris-c)"/></linearGradient></defs>
        <g fill="none" stroke="url(#gf)" stroke-width=".6"><path opacity=".36" d="${familles[0]}"/><path opacity=".3" d="${familles[1]}"/></g>`);
    }
    svg.innerHTML = cache.get(cle);
  }
  /* Numéro perforé : chiffres percés dans le papier, trame 5 × 7. */
  const TRAME = {
    D: '11110 10001 10001 10001 10001 10001 11110', V: '10001 10001 10001 10001 01010 01010 00100',
    '-': '00000 00000 00000 01110 00000 00000 00000',
    0: '01110 10001 10001 10001 10001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
    2: '01110 10001 00001 00110 01000 10000 11111', 3: '11110 00001 00001 01110 00001 00001 11110',
    4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
    6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 00100 01000 01000',
    8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  };
  function perfore(texte, pas = 4.2) {
    let x = 0, pts = '';
    for (const ch of texte) {
      (TRAME[ch] || '').split(' ').forEach((ligne, j) => [...ligne].forEach((v, i) => {
        if (v === '1') pts += `<circle cx="${(x + i * pas + pas / 2).toFixed(1)}" cy="${(j * pas + pas / 2).toFixed(1)}" r="${(pas * 0.39).toFixed(2)}"/>`;
      }));
      x += pas * 6.3;
    }
    const l = x - pas * 1.3, h = pas * 7;
    return `<svg class="perfore" width="${l}" height="${h}" viewBox="0 0 ${l} ${h}" role="img" aria-label="${texte}">${pts}</svg>`;
  }

  /* Médaillon de connexion : quatre couronnes, une par chiffre du code. */
  const COURONNES = [
    { r1: 0.86, r2: 1.00, fils: 16, f: 12, creux: 0.030 },
    { r1: 0.68, r2: 0.88, fils: 18, f: 9, creux: 0.050 },
    { r1: 0.53, r2: 0.70, fils: 15, f: 7, creux: 0.055 },
    { r1: 0.43, r2: 0.55, fils: 12, f: 10, creux: 0.030 },
  ];
  function couronne(b, lobes) {
    const entier = Math.floor(lobes), reste = lobes - entier;
    const n = 640, milieu = (b.r1 + b.r2) / 2, amp = (b.r2 - b.r1) / 2;
    let d = '';
    for (let k = 0; k < b.fils; k++) {
      const dec = (TAU * k) / b.fils;
      for (let j = 0; j < n; j++) {
        const t = (TAU * j) / n;
        const onde = Math.cos(entier * t) * (1 - reste) + (reste ? Math.cos((entier + 1) * t) * reste : 0);
        const r = 1000 * (milieu * (1 + b.creux * onde) + amp * (0.8 + 0.2 * onde) * Math.sin(b.f * 4 * t + dec));
        d += (j ? 'L' : 'M') + (r * Math.sin(t)).toFixed(1) + ' ' + (-r * Math.cos(t)).toFixed(1);
      }
      d += 'Z';
    }
    return d;
  }
  const medaillon = (lobes) => COURONNES.map((b) => couronne(b, lobes));
  window.Guilloche = { bande, rosace, ruban, fond, perfore, medaillon, graine, trace };
})();
