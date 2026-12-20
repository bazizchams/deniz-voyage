import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Eye, EyeOff, Copy, Check, AlertCircle } from 'lucide-react';
import { money, initials } from '../lib/format.js';
import { useToast, modalErrorSinks } from '../lib/store.jsx';
import { gsap, reducedMotion as reduced } from '../lib/motion.jsx';

export const ICON = { size: 18, strokeWidth: 1.6 };

// La fenêtre est rendue directement dans <body> : aucun élément de la page ne peut passer par-dessus,
// quel que soit l'endroit d'où elle est ouverte (barre du haut, tableau…).
// Échap, clic à côté ou la croix : si on a commencé à saisir, on demande avant de tout perdre.
// Ctrl+Entrée enregistre (bouton principal). Les erreurs s'affichent en haut de la fenêtre.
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
    const first = box.current?.querySelector('[data-autofocus]') || box.current?.querySelector('input:not([readonly]):not([disabled]):not([type=checkbox]), select:not([disabled]), textarea, button:not(.modal-close)');
    first?.focus();
    if (first?.dataset?.autofocus === 'select' && first.select) first.select();
    const onKey = (e) => {
      if (openModals[openModals.length - 1] !== me) return;
      if (e.key === 'Escape') { e.preventDefault(); reqRef.current(); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        const btns = [...(box.current?.querySelectorAll('.modal-foot .btn-primary, .modal-foot .btn-gold, .modal-foot .btn-danger') || [])].filter((x) => !x.disabled);
        if (btns.length) { e.preventDefault(); btns[btns.length - 1].click(); }
      }
      if (e.key === 'Tab' && box.current) {
        const f = [...box.current.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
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
    <div className={`overlay${closing ? ' closing' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={box}
        onInputCapture={(e) => { if (!e.target.closest('.modal-head')) { dirty.current = true; if (error) setError(''); } }}
        onClickCapture={(e) => { if (e.target.closest('[data-dirties]')) dirty.current = true; }}>
        <div className="modal-head">
          <div style={{ flex: 1 }}>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn modal-close" onClick={requestClose} aria-label="Fermer" title="Fermer (Échap)"><X {...ICON} /></button>
        </div>
        <div className="modal-body">
          {error && <div className="modal-error" role="alert" ref={errRef}><AlertCircle {...ICON} size={17} />{error}</div>}
          {children}
        </div>
        {ask ? (
          <div className="modal-foot ask" role="alertdialog" aria-label="Fermer sans enregistrer ?">
            <span className="left strong">Fermer sans enregistrer ? Ce que vous avez saisi sera perdu.</span>
            <button className="btn" autoFocus onClick={() => setAsk(false)}>Continuer la saisie</button>
            <button className="btn btn-danger" onClick={close}>Fermer sans enregistrer</button>
          </div>
        ) : footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <em className="hint" style={{ fontStyle: 'normal' }}>{hint}</em>}
    </label>
  );
}

export function Confirm({ title, text, confirmLabel = 'Supprimer', onConfirm, onClose, danger = true }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Annuler</button>
          <button
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={async () => { setBusy(true); const ok = await onConfirm(); setBusy(false); if (ok !== false && ok !== null) onClose(); }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{text}</p>
    </Modal>
  );
}

const TONES = {
  Nouveau: '',
  'Documents manquants': 'b-warn',
  'En cours': 'b-sea',
  Déposé: 'b-violet',
  'Rendez-vous fixé': 'b-sea',
  Accepté: 'b-ok',
  Refusé: 'b-danger',
  Terminé: 'b-gold',
  Annulé: '',
  Réservé: 'b-sea',
  Émis: 'b-violet',
  'Payé au fournisseur': 'b-ok',
};
export const statusTone = (s) => TONES[s] ?? '';
export const STATUS_COLORS = {
  Nouveau: '#a3afba',
  'Documents manquants': 'var(--warn)',
  'En cours': 'var(--sea)',
  Déposé: 'var(--violet)',
  'Rendez-vous fixé': '#13847e',
  Accepté: 'var(--ok)',
  Refusé: 'var(--danger)',
  Terminé: 'var(--gold)',
  Annulé: '#b7c3cd',
  Réservé: '#3d8fc2',
  Émis: 'var(--violet)',
  'Payé au fournisseur': '#2f9e6a',
};

export function StatusBadge({ statut }) {
  return <span className={`badge ${statusTone(statut)}`}>{statut}</span>;
}

export function PayBadge({ state }) {
  const tone = { Soldé: 'b-ok', Partiel: 'b-warn', 'Non payé': 'b-danger' }[state] || '';
  return <span className={`badge ${tone}`}>{state}</span>;
}

export function Totals({ totals, field, tone }) {
  const lines = [];
  if (totals.DA.count || !totals['€'].count) lines.push(['DA', totals.DA[field]]);
  if (totals['€'].count) lines.push(['€', totals['€'][field]]);
  return (
    <div className="totals-line num">
      {lines.map(([d, v]) => <span key={d} style={tone && v > 0 ? { color: tone, fontWeight: 750 } : undefined}>{money(v, d)}</span>)}
    </div>
  );
}

export function Avatar({ name, size }) {
  return <div className="avatar" style={size ? { width: size, height: size, fontSize: size * 0.36 } : undefined} aria-hidden="true">{initials(name)}</div>;
}

export function CopyButton({ value, label = 'Copier' }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <button
      className="icon-btn"
      aria-label={label}
      title={label}
      onClick={async (e) => {
        e.stopPropagation();
        try { await navigator.clipboard.writeText(value); } catch {
          const t = document.createElement('textarea'); t.value = value; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
        }
        setDone(true); toast('Copié dans le presse-papiers'); setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? <Check {...ICON} /> : <Copy {...ICON} />}
    </button>
  );
}

export function Secret({ value }) {
  const [show, setShow] = useState(false);
  if (!value) return <span className="muted">—</span>;
  return (
    <span className="secret">
      <code>{show ? value : '•'.repeat(Math.min(12, Math.max(8, value.length)))}</code>
      <button className="icon-btn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} title={show ? 'Masquer' : 'Afficher'}>
        {show ? <EyeOff {...ICON} /> : <Eye {...ICON} />}
      </button>
      <CopyButton value={value} label="Copier le mot de passe" />
    </span>
  );
}

export function Empty({ title, text, action }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {text && <div>{text}</div>}
      {action}
    </div>
  );
}

export function Currency({ devise }) {
  return <span className={`currency${devise === '€' ? ' eur' : ''}`}>{devise}</span>;
}
