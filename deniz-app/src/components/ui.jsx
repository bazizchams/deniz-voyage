import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Eye, EyeOff, Copy, Check } from 'lucide-react';
import { money } from '../lib/format.js';
import { useToast, modalErrorSinks } from '../lib/store.jsx';
import { gsap, reducedMotion as reduced } from '../lib/motion.jsx';

export const ICON = { size: 20, strokeWidth: 1.6, 'aria-hidden': true };

// La fenêtre est rendue directement dans <body> : aucun élément de la page ne peut passer par-dessus,
// quel que soit l'endroit d'où elle est ouverte (barre du haut, tableau…).
// Échap, clic à côté ou la croix : si on a commencé à saisir, on demande avant de tout perdre.
// Ctrl+Entrée enregistre (bouton plein du pied). Les erreurs s'affichent en haut de la fenêtre.
const openModals = [];
export function Modal({ title, subtitle, onClose, children, footer, wide }) {
  const box = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dirty = useRef(false);
  const [ask, setAsk] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState('');
  const errRef = useRef(null);
  const close = () => {
    if (reduced()) return closeRef.current();
    setClosing(true);
    setTimeout(() => closeRef.current(), 130);
  };
  const requestClose = () => (dirty.current ? setAsk(true) : close());
  const reqRef = useRef(requestClose);
  reqRef.current = requestClose;
  // Une seule fois à l'ouverture : sinon le curseur sautait au premier champ à chaque actualisation des données.
  useEffect(() => {
    const prev = document.activeElement;
    const me = {};
    openModals.push(me);
    const sink = (msg) => { setError(msg); setAsk(false); };
    modalErrorSinks.push(sink);
    const first = box.current?.querySelector('[data-autofocus]') || box.current?.querySelector('input:not([readonly]):not([disabled]):not([type=checkbox]):not([type=radio]):not([type=file]), select:not([disabled]), textarea, button:not(.fermer-fenetre)');
    first?.focus();
    if (first?.dataset?.autofocus === 'select' && first.select) first.select();
    const onKey = (e) => {
      if (openModals[openModals.length - 1] !== me) return;
      if (e.key === 'Escape') { e.preventDefault(); reqRef.current(); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        const btns = [...(box.current?.querySelectorAll('.fenetre-pied .bouton.plein') || [])].filter((x) => !x.disabled);
        if (btns.length) { e.preventDefault(); btns[btns.length - 1].click(); }
      }
      if (e.key === 'Tab' && box.current) {
        const f = [...box.current.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openModals.splice(openModals.indexOf(me), 1);
      modalErrorSinks.splice(modalErrorSinks.indexOf(sink), 1);
      prev?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (!error || !errRef.current) return;
    errRef.current.scrollIntoView({ block: 'nearest' });
    if (!reduced()) gsap.fromTo(errRef.current, { x: -4 }, { x: 0, duration: 0.24, ease: 'elastic.out(1, 0.35)' });
  }, [error]);
  return createPortal(
    <div className={`voile${closing ? ' part' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div className={`fenetre${wide ? ' large' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={box}
        onInputCapture={(e) => { if (!e.target.closest('.fenetre-tete')) { dirty.current = true; if (error) setError(''); } }}
        onClickCapture={(e) => { if (e.target.closest('[data-dirties]')) dirty.current = true; }}>
        <div className="fenetre-tete">
          <div><h2>{title}</h2>{subtitle && <p className="second">{subtitle}</p>}</div>
          <button type="button" className="bouton-icone fermer-fenetre" onClick={requestClose} aria-label="Fermer" title="Fermer (Échap)"><X {...ICON} /></button>
        </div>
        <div className="fenetre-corps">
          {error && <div className="alerte rouge" role="alert" ref={errRef}><div>{error}</div></div>}
          {children}
        </div>
        {ask ? (
          <div className="fenetre-pied demande" role="alertdialog" aria-label="Fermer sans enregistrer ?">
            <span className="a-gauche"><b>Fermer sans enregistrer ?</b> Ce que vous avez saisi sera perdu.</span>
            <button type="button" className="bouton" autoFocus onClick={() => setAsk(false)}>Continuer la saisie</button>
            <button type="button" className="bouton danger" onClick={close}>Fermer sans enregistrer</button>
          </div>
        ) : footer && <div className="fenetre-pied">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// Libellé au-dessus, champ, puis aide (hint) ou erreur (error) dessous.
export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`champ ${error ? 'faux' : ''} ${className}`}>
      <span>{label}</span>
      {children}
      {error ? <em className="erreur-champ" role="alert">{error}</em> : hint && <em className="aide">{hint}</em>}
    </label>
  );
}
// Choix visibles d'un coup (mode de paiement, devise). options : ['Espèces', …] ou [['DA', 'Dinars'], …].
export function Choix({ label, value, onChange, options, disabled }) {
  const nom = useRef(`choix${Math.random().toString(36).slice(2)}`).current;
  return (
    <fieldset className="modes" disabled={disabled}>
      {label && <legend>{label}</legend>}
      {options.map((o) => {
        const [v, t] = Array.isArray(o) ? o : [o, o];
        return <label key={v}><input type="radio" name={nom} checked={value === v} onChange={() => onChange(v)} /><span>{t}</span></label>;
      })}
    </fieldset>
  );
}
export const Case = ({ checked, onChange, children, ...reste }) => <label className="case"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} {...reste} /><span>{children}</span></label>;

export function Confirm({ title, text, confirmLabel = 'Supprimer', onConfirm, onClose, danger = true }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={<>
        <button type="button" className="bouton" onClick={onClose}>Annuler</button>
        <button type="button" className={`bouton plein ${danger ? 'danger' : ''}`} disabled={busy}
          onClick={async () => { setBusy(true); const ok = await onConfirm(); setBusy(false); if (ok !== false && ok !== null) onClose(); }}>{confirmLabel}</button>
      </>}
    >
      <div>{text}</div>
    </Modal>
  );
}

// Menu qui s'ouvre sous un bouton.
// items : { nom, icone, onClick, danger, actif }, { texte } (titre de groupe), null (filet) ; false et undefined sont ignorés.
export function Menu({ bouton, label, items, className = 'bouton', cote = 'gauche' }) {
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e) => { if (!ref.current?.contains(e.target)) setOuvert(false); };
    const touche = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOuvert(false); ref.current?.querySelector('button')?.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const l = [...ref.current.querySelectorAll('.menu button')];
        const i = l.indexOf(document.activeElement);
        l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus();
      }
    };
    document.addEventListener('mousedown', dehors);
    document.addEventListener('keydown', touche, true);
    ref.current?.querySelector('.menu button')?.focus();
    return () => { document.removeEventListener('mousedown', dehors); document.removeEventListener('keydown', touche, true); };
  }, [ouvert]);
  return (
    <div className="porte-menu" ref={ref}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={ouvert} aria-label={label} title={label} onClick={() => setOuvert((o) => !o)}>{bouton}</button>
      {ouvert && (
        <div className={`menu ${cote}`} role="menu">
          {items.filter((x) => x !== false && x !== undefined).map((x, i) => {
            if (x === null) return <hr key={i} className="filet" />;
            if (x.texte) return <p key={i} className="second">{x.texte}</p>;
            return <button type="button" role="menuitem" key={i} className={x.danger ? 'rouge' : ''} aria-current={x.actif || undefined} onClick={() => { setOuvert(false); x.onClick(); }}>{x.icone}{x.nom}</button>;
          })}
        </div>
      )}
    </div>
  );
}

// Statut d'une procédure : vert = fini et bon, rouge = refusé, ambre = il manque quelque chose. Toujours le mot avec la pastille.
const TONS = { 'Documents manquants': 'ambre', Accepté: 'vert', Refusé: 'rouge', Terminé: 'vert', Annulé: 'eteint', Émis: 'vert', 'Payé au fournisseur': 'vert' };
export const statusTone = (s) => TONS[s] ?? '';
export const StatusBadge = ({ statut }) => <span className={`statut ${TONS[statut] ? 'plein' : ''} ${statusTone(statut)}`}>{statut}</span>;
export const PayBadge = ({ state }) => <span className={`statut ${state === 'Partiel' ? '' : 'plein'} ${{ Soldé: 'vert', Partiel: 'ambre', 'Non payé': 'rouge' }[state] || ''}`}>{state}</span>;

// Montants en dinars puis en euros, l'un sous l'autre, jamais additionnés.
export function Totals({ totals, field, tone }) {
  const lines = [];
  if (totals.DA.count || !totals['€'].count) lines.push(['DA', totals.DA[field]]);
  if (totals['€'].count) lines.push(['€', totals['€'][field]]);
  return <span className="totaux">{lines.map(([d, v]) => <span key={d} className={tone && v > 0 ? tone : ''}>{money(v, d)}</span>)}</span>;
}

export async function copier(texte) {
  try { await navigator.clipboard.writeText(texte); } catch {
    const t = document.createElement('textarea'); t.value = texte; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
}
export function CopyButton({ value, label = 'Copier' }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <button type="button" className="bouton-icone" aria-label={label} title={label}
      onClick={async (e) => {
        e.stopPropagation();
        e.preventDefault();
        await copier(value);
        setDone(true); toast('Copié'); setTimeout(() => setDone(false), 1400);
      }}>{done ? <Check {...ICON} /> : <Copy {...ICON} />}</button>
  );
}

export function Secret({ value }) {
  const [show, setShow] = useState(false);
  if (!value) return null;
  return (
    <span className="secret">
      <code>{show ? value : '•'.repeat(8)}</code>
      <button type="button" className="bouton-icone" onClick={() => setShow((s) => !s)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} title={show ? 'Masquer' : 'Afficher'}>{show ? <EyeOff {...ICON} /> : <Eye {...ICON} />}</button>
      <CopyButton value={value} label="Copier le mot de passe" />
    </span>
  );
}

// Écran ou liste vide : dire quoi faire, avec le bouton pour le faire.
export const Empty = ({ title, text, action }) => <div className="vide-page"><h3>{title}</h3>{text && <p>{text}</p>}{action}</div>;
