// Morceaux partagés par les pages du dossier d'un client.
import { Jauge } from '../../components/visa.jsx';
import { passportInfo, CURRENCIES } from '../../lib/calc.js';
import { money, pluriel } from '../../lib/format.js';

export const FERMES = ['Annulé', 'Terminé', 'Refusé'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

// Âge en années à une date (aujourd'hui par défaut), '' si la naissance est inconnue.
export function ageDe(naissance, a = new Date()) {
  const [y, m, d] = String(naissance || '').split('-').map(Number);
  if (!y) return '';
  let n = a.getFullYear() - y;
  if (a.getMonth() + 1 < m || (a.getMonth() + 1 === m && a.getDate() < d)) n -= 1;
  return n >= 0 ? n : '';
}
// « du 14 au 28 février 2027 », « du 30 janvier au 4 février 2027 », « le 14 février 2027 ».
export function periode(depart, retour) {
  const p = (iso) => { const [y, m, d] = iso.split('-').map(Number); return { y, m, d }; };
  if (!depart) return '';
  const a = p(depart);
  if (!retour) return `le ${a.d} ${MOIS[a.m - 1]} ${a.y}`;
  const b = p(retour);
  if (a.y !== b.y) return `du ${a.d} ${MOIS[a.m - 1]} ${a.y} au ${b.d} ${MOIS[b.m - 1]} ${b.y}`;
  if (a.m !== b.m) return `du ${a.d} ${MOIS[a.m - 1]} au ${b.d} ${MOIS[b.m - 1]} ${b.y}`;
  return `du ${a.d} au ${b.d} ${MOIS[b.m - 1]} ${b.y}`;
}
// '2031-09-12' → '09/2031'
export const moisAn = (iso) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

// Passeport jugé à la date du départ s'il est à venir : un passeport valable aujourd'hui peut être refusé au départ.
export function passeportAuDepart(personne, proc) {
  const aujourdhui = new Date();
  const depart = proc?.dateDepart ? new Date(`${proc.dateDepart}T12:00`) : null;
  return passportInfo(personne, depart && depart > aujourdhui ? depart : aujourdhui);
}

// Tous les documents d'une procédure : ceux du client puis ceux de chaque accompagnant.
// Chaque ligne : { label, fait, le, qui, voyageurId (null pour le client), index }.
export function documentsDe(p) {
  const l = (p.checklist || []).map((x, index) => ({ ...x, qui: '', voyageurId: null, index }));
  for (const v of p.voyageurs || []) (v.documents || []).forEach((x, index) => l.push({ ...x, qui: v.prenom || v.nom, voyageurId: v.id, index }));
  return l;
}
// Cocher ou décocher un document : renvoie le corps à envoyer (checklist ou voyageurs).
export function corpsDocument(p, doc, fait, jour) {
  const marque = (x) => ({ ...x, fait, le: fait ? jour : '' });
  if (!doc.voyageurId) return { checklist: (p.checklist || []).map((x, i) => (i === doc.index ? marque(x) : x)) };
  return { voyageurs: (p.voyageurs || []).map((v) => (v.id !== doc.voyageurId ? v : { ...v, documents: (v.documents || []).map((x, i) => (i === doc.index ? marque(x) : x)) })) };
}

// Bloc « Reste à payer » : le montant en grand, l'action, la jauge et les bornes. Dinars et euros toujours séparés.
export function BlocArgent({ totals, action }) {
  const devises = CURRENCIES.filter((d) => totals[d].count);
  if (!devises.length) return <section className="argent"><div><p>Reste à payer</p><p className="cle second">Rien à payer</p></div>{action}<p className="second" style={{ gridColumn: '1 / -1' }}>Ajoutez une procédure : son prix apparaîtra ici.</p></section>;
  const [d, autre] = devises;
  const t = totals[d];
  const solde = devises.every((x) => totals[x].reste <= 0);
  return (
    <section className="argent">
      <div><p>Reste à payer</p><p className={`cle ${t.reste > 0 ? 'rouge' : 'vert'}`}>{money(Math.max(0, t.reste), d)}</p></div>
      {solde ? <span className="statut plein vert">Tout est payé</span> : action}
      <Jauge part={t.du ? t.paye / t.du : 1} label={`${money(t.paye, d)} payés sur ${money(t.du, d)}`} />
      <div className="bornes"><span><b>{money(t.paye, d)}</b> payés</span><span>sur <b>{money(t.du, d)}</b></span></div>
      {t.reste < 0 && <p className="ambre" style={{ gridColumn: '1 / -1' }}>Trop-perçu de {money(-t.reste, d)} : à rembourser ou à garder pour une prochaine procédure.</p>}
      {autre && <p style={{ gridColumn: '1 / -1' }}>En euros : <b className={totals[autre].reste > 0 ? 'rouge' : ''}>{totals[autre].reste > 0 ? `reste ${money(totals[autre].reste, autre)}` : 'tout est payé'}</b>, {money(totals[autre].paye, autre)} payés sur {money(totals[autre].du, autre)}</p>}
    </section>
  );
}

// Sous-titre d'onglet : « reste 84 k », « soldé ».
export function resteCourt(totals) {
  const d = CURRENCIES.find((x) => totals[x].reste > 0);
  if (!d) return CURRENCIES.some((x) => totals[x].count) ? 'soldé' : '';
  const n = totals[d].reste;
  return `reste ${n >= 10000 ? `${Math.round(n / 1000).toLocaleString('fr-FR')} k` : money(n, d).replace('\u00a0DA', '')}${d === '€' ? ' €' : ''}`;
}
export const nbVoyageurs = (p) => Math.max(Number(p.nbVoyageurs) || 0, 1 + (p.voyageurs || []).length);
export const texteVoyageurs = (n) => pluriel(n, 'voyageur');
