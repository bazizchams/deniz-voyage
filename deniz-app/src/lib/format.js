export const num = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace('−', '-').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
// Espaces insécables : un montant ne se coupe jamais en fin de ligne.
export const amount = (n) => nf.format(Math.round(num(n) * 100) / 100).replace(/\s/g, '\u00a0').replace('-', '−');
export const money = (n, devise = 'DA') => `${amount(n)}\u00a0${devise}`;

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const fmtDate = (iso) => {
  if (!iso) return '';
  const s = String(iso).slice(0, 10);
  const [y, m, d] = s.split('-');
  return y && m && d ? `${d}/${m}/${y}` : s;
};

// '2026-12-19' → 'samedi 19 décembre' ; avec annee : 'samedi 19 décembre 2026'.
const jourLocal = (iso) => { const [y, m, d] = String(iso || '').slice(0, 10).split('-').map(Number); return y ? new Date(y, m - 1, d) : null; };
export const dateLongue = (iso, annee) => jourLocal(iso)?.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(annee ? { year: 'numeric' } : {}) }) || '';
// '2026-12-19' → 'sam. 19 déc.'
export const dateCourte = (iso) => jourLocal(iso)?.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) || '';
// '2026-12-19T14:00' ou '14:00' → '14 h 00'
export const heure = (t) => { const m = /(\d{2}):(\d{2})/.exec(String(t || '')); return m ? `${Number(m[1])} h ${m[2]}` : ''; };
export const majuscule = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
export const pluriel = (n, mot, mots) => `${n} ${n > 1 ? mots || `${mot}s` : mot}`;
// Aujourd'hui, Demain, Hier, sinon 'mar. 22 déc.'
export const jourProche = (iso) => { const n = daysBetween(todayISO(), String(iso).slice(0, 10)); return n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain' : n === -1 ? 'Hier' : dateCourte(iso); };

export const fmtDateTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const fullName = (c) => [c?.nom, c?.prenom].filter(Boolean).join(' ') || 'Sans nom';

export const initials = (name) =>
  String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

export const daysBetween = (aIso, bIso) => Math.floor((new Date(bIso) - new Date(aIso)) / 86400000);

export const normalize = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const monthLabel = (ym) => {
  const [y, m] = ym.split('-');
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
};
