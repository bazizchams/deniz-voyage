// Palette Ctrl K : elle monte du bas. On tape une action et un nom (« encaisser ham »), un téléphone, un PNR ou un numéro DV.
// La ligne « ce que j'ai compris » dit comment la saisie a été lue. Entrée lance le résultat choisi.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Plus, ArrowRight, UserPlus } from 'lucide-react';
import { useData, useView, go } from '../lib/store.jsx';
import { RosaceClient } from './visa.jsx';
import { ICON } from './ui.jsx';
import { clientTotals, phoneMatches } from '../lib/calc.js';
import { fullName, money, normalize } from '../lib/format.js';
import { reducedMotion } from '../lib/motion.jsx';

const VERBES = [
  ['encaisser', 'Encaisser', /^(encaiss|versem|paie|pay)/],
  ['procedure', 'Nouvelle procédure', /^(nouvelle procedure|procedure|ajout)/],
  ['whatsapp', 'WhatsApp', /^(whats|wa\b|messag|relanc)/],
  ['modifier', 'Modifier la fiche', /^(modif)/],
  ['ouvrir', 'Ouvrir la fiche', /^(ouvr|fiche|dossier)/],
];
const ONGLET = { encaisser: 'argent', procedure: 'voyage', whatsapp: 'voyage', modifier: 'voyage', ouvrir: '' };

function lire(q, clients, data) {
  let reste = normalize(q).trim();
  let verbe = null;
  // L'action peut être au début ou à la fin : « encaisser hamdi » comme « hamdi encaisser ».
  const ms = reste.split(/\s+/);
  for (const v of VERBES) {
    if (v[2].exec(reste)) { verbe = v; reste = reste.replace(/^\S+(\s+procedure)?\s*/, ''); break; }
    const k = ms.findIndex((m, i) => i > 0 && v[2].exec(m));
    if (k > 0) { verbe = v; reste = ms.filter((_, i) => i !== k).join(' '); break; }
  }
  if (/^nouveau client/.test(reste) || /^nouveau\b/.test(normalize(q).trim())) return { nouveau: q.replace(/^\s*nouveau( client)?\s*/i, ''), verbe: null, cherche: '', trouves: [] };
  const mots = reste.split(/\s+/).filter(Boolean);
  const trouves = !reste ? [] : clients.filter((c) => {
    const texte = normalize([c.nom, c.prenom, c.numero, c.passeport].join(' '));
    if (mots.every((m) => texte.includes(m))) return true;
    if (/\d{3,}/.test(reste) && phoneMatches(c, reste)) return true;
    const pnr = reste.toUpperCase().replace(/\s/g, '');
    return pnr.length >= 5 && data.procedures.some((p) => p.clientId === c.id && (p.pnr || '').toUpperCase() === pnr);
  });
  return { verbe, cherche: reste, trouves };
}

export default function Palette({ sections, onClose, onNouveauClient }) {
  const { data } = useData();
  const vue = useView();
  const [q, setQ] = useState('');
  const [choix, setChoix] = useState(0);
  const boite = useRef(null);
  const saisie = useRef(null);
  const clients = useMemo(() => vue.clients.filter((c) => !c.archive).concat(vue.clients.filter((c) => c.archive)), [vue]);
  const restes = (c) => { const t = clientTotals(c.id, data); return t.DA.reste > 0 ? money(t.DA.reste, 'DA') : t['€'].reste > 0 ? money(t['€'].reste, '€') : ''; };

  const lu = useMemo(() => lire(q, clients, data), [q, clients, data]);
  const resultats = useMemo(() => {
    const r = [];
    if (lu.nouveau != null) return [{ cle: 'nouveau', icone: <UserPlus {...ICON} />, titre: `Nouveau client${lu.nouveau ? ` : ${lu.nouveau.toUpperCase()}` : ''}`, lancer: () => onNouveauClient({ nom: lu.nouveau.toUpperCase() }) }];
    if (lu.verbe) {
      const liste = lu.verbe[0] === 'encaisser' ? [...lu.trouves.filter(restes), ...lu.trouves.filter((c) => !restes(c))] : lu.trouves;
      for (const c of liste.slice(0, 5)) r.push({ cle: `${lu.verbe[0]}-${c.id}`, client: c, titre: `${lu.verbe[1]} ${fullName(c)}`, reste: lu.verbe[0] === 'encaisser' ? restes(c) : '', lancer: () => go(`clients/${c.id}/${ONGLET[lu.verbe[0]] || 'voyage'}${lu.verbe[0] === 'ouvrir' ? '' : `/${lu.verbe[0]}`}`) });
      if (lu.trouves[0]) for (const v of VERBES.filter((x) => x !== lu.verbe && x[0] !== 'modifier').slice(0, 2)) r.push({ cle: `${v[0]}-autre`, icone: v[0] === 'ouvrir' ? <FileText {...ICON} /> : <Plus {...ICON} />, titre: v[1], sous: fullName(lu.trouves[0]), lancer: () => go(`clients/${lu.trouves[0].id}/${ONGLET[v[0]] || 'voyage'}${v[0] === 'ouvrir' ? '' : `/${v[0]}`}`) });
    } else {
      for (const c of lu.trouves.slice(0, 6)) r.push({ cle: `o-${c.id}`, client: c, titre: fullName(c), sous: [c.numero, c.archive && 'archivé'].filter(Boolean).join(', '), reste: restes(c), lancer: () => go(`clients/${c.id}`) });
      const cherche = lu.cherche;
      for (const [id, nom] of sections) if (cherche && normalize(nom).split(/\s+/).some((m) => m.startsWith(cherche))) r.push({ cle: `s-${id}`, icone: <ArrowRight {...ICON} />, titre: nom, sous: 'Aller à la page', lancer: () => go(id) });
      if (cherche && !lu.trouves.length && /[a-z]/.test(cherche)) r.push({ cle: 'nouveau', icone: <UserPlus {...ICON} />, titre: `Nouveau client : ${q.trim().toUpperCase()}`, lancer: () => onNouveauClient({ nom: q.trim().toUpperCase() }) });
    }
    return r;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lu, sections]);
  const sel = Math.min(choix, Math.max(0, resultats.length - 1));

  useEffect(() => {
    const avant = document.activeElement;
    saisie.current?.focus();
    if (!reducedMotion()) boite.current?.animate([{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.2,.8,.3,1)' });
    return () => { if (avant?.isConnected) avant.focus(); };
  }, []);
  useEffect(() => { document.getElementById(`res${sel}`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const lancer = (r) => { if (!r) return; onClose(); r.lancer(); };
  const touche = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setChoix((c) => Math.min(resultats.length - 1, c + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setChoix((c) => Math.max(0, c - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); lancer(resultats[sel]); }
  };
  const n = lu.trouves.length;
  const surligner = (titre) => {
    const mot = (lu.cherche || '').split(/\s+/)[0];
    const i = mot ? normalize(titre).indexOf(mot) : -1;
    return i < 0 ? titre : <>{titre.slice(0, i)}<mark>{titre.slice(i, i + mot.length)}</mark>{titre.slice(i + mot.length)}</>;
  };

  return createPortal(
    <div className="voile" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Chercher ou commander" ref={boite}>
        <div className="palette-saisie">
          <input ref={saisie} role="combobox" aria-expanded="true" aria-controls="resultats" aria-activedescendant={resultats.length ? `res${sel}` : undefined} aria-label="Commande"
            placeholder="Une action, un nom, un téléphone, un PNR" autoComplete="off" spellCheck="false" value={q} onChange={(e) => { setQ(e.target.value); setChoix(0); }} onKeyDown={touche} />
          <kbd>Échap</kbd>
        </div>
        <div className="palette-lu" aria-live="polite">
          {!q.trim() ? <span>Tapez une action et un nom (« encaisser hamdi »), un téléphone, un PNR ou un numéro de dossier.</span> : lu.nouveau != null ? <p><span>Action</span> <b>Nouveau client</b></p> : <>
            {lu.verbe && <p><span>Action</span> <b>{lu.verbe[1]}</b></p>}
            {lu.cherche && <p><span>Recherche</span> <b>{lu.cherche.toUpperCase()}</b></p>}
            <p><span>{n === 0 ? 'Aucun client trouvé' : `${n} client${n > 1 ? 's' : ''} trouvé${n > 1 ? 's' : ''}`}</span></p>
          </>}
        </div>
        <ul id="resultats" role="listbox" aria-label="Résultats">
          {resultats.map((r, i) => (
            <li key={r.cle} id={`res${i}`} role="option" aria-selected={i === sel} className="resultat" onMouseMove={() => setChoix(i)} onClick={() => lancer(r)}>
              {r.client ? <RosaceClient client={r.client} taille={46} /> : <span className="icone">{r.icone}</span>}
              <span><strong>{r.client ? surligner(r.titre) : r.titre}</strong>{r.sous && <> <span className="second">{r.sous}</span></>}</span>
              {r.reste ? <span className="reste"><small className="second">reste</small>{r.reste}</span> : <span />}
            </li>
          ))}
          {q.trim() && !resultats.length && <li className="vide">Rien ne correspond. Vérifiez l'orthographe ou tapez moins de lettres.</li>}
          {!q.trim() && sections.map(([id, nom], i) => (
            <li key={id} id={`res${i}`} role="option" aria-selected={false} className="resultat" onClick={() => { onClose(); go(id); }}>
              <span className="icone"><ArrowRight {...ICON} /></span><span><strong>{nom}</strong></span><span />
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
