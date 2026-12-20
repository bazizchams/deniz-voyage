/* Guilloches : tout est calculé, rien n'est dessiné à la main ni importé. Fonctions pures qui renvoient des tracés SVG.
   Règle de lecture : nombre de lobes = l'agent ; couleur = la destination ; tissage intérieur = le dossier (unique). */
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

const TRAME = {
  D: '11110 10001 10001 10001 10001 10001 11110', V: '10001 10001 10001 10001 01010 01010 00100',
  '-': '00000 00000 00000 01110 00000 00000 00000',
  0: '01110 10001 10001 10001 10001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00110 01000 10000 11111', 3: '11110 00001 00001 01110 00001 00001 11110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 00100 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
};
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

// Tracé d'une rosace (viewBox -1.02 -1.02 2.04 2.04). finesse : 1 (liste) à 3 (grand format). Gardé en mémoire.
const gardes = new Map();
const garder = (cle, faire) => {
  if (!gardes.has(cle)) { if (gardes.size > 600) gardes.clear(); gardes.set(cle, faire()); }
  return gardes.get(cle);
};
export const traceRosace = (cle, lobes, finesse) => garder(`r|${cle}|${lobes}|${finesse}`, () => bandesRosace(cle, lobes, finesse).map((b) => bande(b).map((c) => trace(c)).join('')).join(''));

// Fond de page : lignes ondulées serrées, fréquence propre à la destination. Calculé une seule fois par motif et par taille.
export const traceFond = (motif, l, h) => garder(`f|${motif}|${l}|${h}`, () => {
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
  return familles;
});

// Numéro perforé : points d'une trame 5 × 7. Renvoie { points, l, h }.
export function pointsPerfores(texte, pas = 4.2) {
  let x = 0;
  const points = [];
  for (const ch of String(texte)) {
    (TRAME[ch] || '').split(' ').forEach((ligne, j) => [...ligne].forEach((v, i) => { if (v === '1') points.push([x + i * pas + pas / 2, j * pas + pas / 2]); }));
    x += pas * 6.3;
  }
  return { points, r: pas * 0.39, l: Math.max(1, x - pas * 1.3), h: pas * 7 };
}

// Jauge : part tissée = fait. part de 0 à 1.
export const traceJauge = (part, l, h) => garder(`j|${part}|${l}|${h}`, () => (part <= 0 ? '' : ruban({ l, h, fils: 8, tours: 18, de: 0, a: part, amplitude: (u) => (h / 2 - 2) * Math.max(0, Math.min(1, u * 16, (part - u) * 16 + 0.0001)) })));

// Suite de maillons : la hauteur au centre de chaque maillon est la valeur exacte, départ à zéro. Valeurs négatives comptées 0.
export const traceMaillons = (valeurs, l, h) => garder(`m|${valeurs.join()}|${l}|${h}`, () => {
  const v = valeurs.map((x) => Math.max(0, x)), max = Math.max(1, ...v), n = v.length;
  const amplitude = (u) => {
    const p = Math.max(0, Math.min(n - 1, u * n - 0.5)), i = Math.floor(p), f = p - i, s = f * f * (3 - 2 * f);
    const a = v[i], b = v[Math.min(n - 1, i + 1)];
    return ((a + (b - a) * s) / max) * (h / 2 - 1) * (0.56 + 0.44 * Math.cos(TAU * (u * n - 0.5)));
  };
  return ruban({ l, h, fils: 16, tours: n * 2.5, amplitude });
});

// Caisse : les deux moitiés « attendu » et « compté ». decalage en pixels, 0 quand la caisse est juste.
export const traceRaccord = (l, h, decalage) => {
  const amplitude = (u) => 38 * Math.min(1, u * 12, (1 - u) * 12);
  const moitie = (de, a, dec) => ruban({ l, h, fils: 16, tours: 10, de, a, decalage: dec, amplitude });
  return [moitie(0, 0.498, 0), moitie(0.502, 1, decalage)];
};

/* ---------- Codes : agent et destination ---------- */
// Lobes donnés dans l'ordre de création des comptes : la forme d'un agent ne change jamais.
const LOBES = [8, 6, 4, 3, 5, 7, 10, 9, 11, 12];
export function lobesDe(users, userId) {
  const i = (users || []).findIndex((u) => u.id === userId);
  return LOBES[(i < 0 ? 0 : i) % LOBES.length];
}
const DESTINATIONS = [
  ['france', 5, /france|paris|lyon|marseille|lille|toulouse|nantes|bordeaux|nice\b|strasbourg|montpellier|campus/],
  ['italie', 7, /ital|rome|milan|venise|naples|bologne|turin/],
  ['turquie', 4, /turqu|istanbul|antalya|ankara|izmir/],
  ['belgique', 6, /belg|bruxelles|allemagne|berlin|francfort|munich|espagne|madrid|barcelone|alicante|valence|portugal|lisbonne|suisse|geneve/],
  ['canada', 3, /canada|quebec|montreal|toronto|ottawa|etats-unis|usa|new york/],
  ['orient', 8, /omra|hadj|hajj|mecque|medine|arabie|saoud|djeddah|dubai|emirats|qatar|doha|egypte|caire|charm|jordanie|tunis|maroc/],
];
const plat = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// paysDe('Visa France', 'Paris') → 'france'. Premier texte reconnu, sinon 'agence'.
export function paysDe(...textes) {
  for (const t of textes) { const s = plat(t); if (!s) continue; const d = DESTINATIONS.find(([, , re]) => re.test(s)); if (d) return d[0]; }
  return 'agence';
}
export const motifDe = (pays) => DESTINATIONS.find(([p]) => p === pays)?.[1] || 2;

export { ruban, graine, medaillon };