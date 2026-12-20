// Petits calculs partagés par les pages de la caisse.
import { num, todayISO } from '../../lib/format.js';

export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const moisLong = (ym) => `${MOIS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const decalerMois = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const decalerJour = (iso, n) => { const d = new Date(`${iso}T12:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const ddmmyy = (iso) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}`;
export const cleLigne = (l) => `${l.mode}|${l.devise}`;

// Le jour d'une dépense récurrente dans un mois donné (un 31 tombe le dernier jour des mois courts), jamais dans le futur.
export function jourDuMois(ym, jour) {
  const [y, m] = ym.split('-').map(Number);
  const dernier = new Date(y, m, 0).getDate();
  const iso = `${ym}-${String(Math.min(jour, dernier)).padStart(2, '0')}`;
  return iso > todayISO() ? todayISO() : iso;
}

// Ce qu'on attend d'une ligne : ses mouvements, plus le fond pour les espèces.
export const attenduAvecFond = (l, fond) => num(l.attendu) + (l.mode === 'Espèces' ? num(fond?.[l.devise]) : 0);

// Écarts d'une clôture enregistrée, en texte court : « écart −500 DA », « écart 0 ».
export function texteEcart(cloture, money) {
  const e = (cloture?.lignes || []).filter((l) => num(l.ecart));
  if (!e.length) return 'écart 0';
  const parDevise = {};
  for (const l of e) parDevise[l.devise] = (parDevise[l.devise] || 0) + num(l.ecart);
  return `écart ${Object.entries(parDevise).map(([d, v]) => `${v > 0 ? '+' : ''}${money(v, d)}`).join(' et ')}`;
}
