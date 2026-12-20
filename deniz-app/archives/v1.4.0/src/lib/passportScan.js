// Lecture d'un scan de passeport, entièrement sur le PC (aucun envoi sur internet).
// On lit la bande MRZ (les 2 lignes en bas de la page photo, avec des « < »), qui contient
// nom, prénoms, numéro, nationalité, naissance, sexe et date d'expiration.
// La date de délivrance n'est pas dans la MRZ : elle est estimée (10 ans avant l'expiration) et signalée à vérifier.
import { createWorker } from 'tesseract.js';
import { parse } from 'mrz';

const OCR = { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', gzip: true, cacheMethod: 'none' };

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Ce fichier n\'est pas une image lisible. Utilisez une photo ou un scan en JPG ou PNG.')); };
    img.src = url;
  });
}

// Image allégée gardée avec le client (JPEG, 2000 px maximum).
export async function compressScan(file) {
  const { img, url } = await loadImage(file);
  const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg', 0.85);
}

// Découpe une bande de l'image, l'agrandit et la passe en noir et blanc pour l'OCR.
function crop(img, fromY, toY, rotate = 0) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  if (rotate) {
    c.width = h; c.height = w;
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2);
    const rotated = new Image();
    return new Promise((res) => { rotated.onload = () => res(crop(rotated, fromY, toY)); rotated.src = c.toDataURL('image/png'); });
  }
  const sy = Math.round(h * fromY);
  const sh = Math.round(h * (toY - fromY));
  const scale = Math.max(1, 2200 / w);
  c.width = Math.round(w * scale);
  c.height = Math.round(sh * scale);
  ctx.drawImage(img, 0, sy, w, sh, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const g = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
    const v = g > 140 ? 255 : 0;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
  }
  ctx.putImageData(d, 0, 0);
  return Promise.resolve(c);
}

const DIGIT = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6', T: '7' };
const toDigits = (s) => s.replace(/[A-Z]/g, (ch) => DIGIT[ch] || ch);

// Corrige les confusions classiques de l'OCR aux positions qui ne peuvent être que des chiffres (ligne 2, passeport TD3).
function fixLine2(l) {
  const a = l.split('');
  const numeric = [9, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 42, 43];
  for (const i of numeric) if (a[i]) a[i] = toDigits(a[i]);
  if (a[20]) a[20] = a[20] === '0' ? '<' : a[20].replace(/[^MF<]/, (x) => (x === 'H' || x === 'N' ? 'M' : '<'));
  return a.join('');
}

function findMrz(text) {
  const lines = text
    .split('\n')
    .map((l) => l.toUpperCase().replace(/\s+/g, '').replace(/[«‹]/g, '<').replace(/[^A-Z0-9<]/g, ''))
    .filter((l) => l.length >= 30);
  const pad = (s) => (s + '<'.repeat(44)).slice(0, 44);
  for (let i = 0; i < lines.length - 1; i++) {
    let l1 = lines[i];
    if (!/^P[A-Z<]/.test(l1)) continue;
    // Les « < » de remplissage sont souvent lus K, L ou C : après « <<< », tout est du remplissage.
    l1 = l1.replace(/<<<.*$/, (m) => '<'.repeat(m.length));
    // Ligne 2 : 28 caractères utiles, puis le n° personnel (14, souvent vide) et 2 chiffres de contrôle.
    const raw = lines[i + 1];
    const head = raw.slice(0, 28);
    const end = raw.length >= 44 ? raw.slice(-2) : '';
    const mid = (raw.slice(28, raw.length - end.length).replace(/[KLC](?=<|$)|(?<=<)[KLC]/g, '<').replace(/<+/g, (m) => m) + '<'.repeat(14)).slice(0, 14);
    const midClean = /^[<KLC]*$/.test(raw.slice(28, raw.length - end.length)) ? '<'.repeat(14) : mid;
    return [pad(l1), fixLine2(pad(head + midClean + end))];
  }
  return null;
}

const yymmdd = (s, kind) => {
  if (!/^\d{6}$/.test(s || '')) return '';
  const yy = Number(s.slice(0, 2));
  const now = new Date().getFullYear() % 100;
  const century = kind === 'birth' ? (yy > now ? 1900 : 2000) : 2000;
  return `${century + yy}-${s.slice(2, 4)}-${s.slice(4, 6)}`;
};
const cap = (s) => (s || '').toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

export async function scanPassport(file, onProgress = () => {}) {
  const { img, url } = await loadImage(file);
  onProgress('Préparation de la lecture…');
  const worker = await createWorker('eng', 1, OCR);
  try {
    await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<', tessedit_pageseg_mode: '6' });
    // Essais successifs : bas de la page, bande plus large, page entière, puis image tournée.
    const tries = [[0.62, 1, 0], [0.45, 1, 0], [0, 1, 0], [0.62, 1, 180], [0, 1, 90], [0, 1, 270]];
    let best = null;
    for (let k = 0; k < tries.length; k++) {
      onProgress(`Lecture du passeport (${k + 1}/${tries.length})…`);
      const canvas = await crop(img, ...tries[k]);
      const { data } = await worker.recognize(canvas);
      const mrz = findMrz(data.text);
      if (!mrz) continue;
      const r = parse(mrz, { autocorrect: true });
      const f = r.fields || {};
      const score = ['documentNumber', 'birthDate', 'expirationDate', 'lastName'].filter((x) => f[x]).length + (r.valid ? 5 : 0);
      if (!best || score > best.score) best = { r, f, score, mrz };
      if (r.valid) break;
    }
    if (!best || best.score < 3) {
      throw new Error('La bande en bas du passeport (lignes avec des « < ») n\'a pas pu être lue. Prenez une photo nette, bien droite et sans reflet de la page photo.');
    }
    const f = best.f;
    const expiration = yymmdd(f.expirationDate, 'exp');
    let delivrance = '';
    if (expiration) {
      const d = new Date(`${expiration}T12:00`);
      d.setFullYear(d.getFullYear() - 10);
      d.setDate(d.getDate() + 1);
      delivrance = d.toISOString().slice(0, 10);
    }
    return {
      valid: !!best.r.valid,
      mrz: best.mrz,
      data: {
        nom: (f.lastName || '').replace(/</g, ' ').trim().toUpperCase(),
        prenom: cap((f.firstName || '').replace(/</g, ' ').trim()),
        passeport: (f.documentNumber || '').replace(/</g, ''),
        dateNaissance: yymmdd(f.birthDate, 'birth'),
        passeportExpiration: expiration,
        passeportDelivrance: delivrance,
        nationalite: f.nationality || '',
        sexe: f.sex === 'male' ? 'M' : f.sex === 'female' ? 'F' : '',
      },
    };
  } finally {
    await worker.terminate().catch(() => {});
    URL.revokeObjectURL(url);
  }
}
