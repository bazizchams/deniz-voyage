import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Filet de sécurité : si un écran plante, on affiche un message au lieu d'une page blanche.
class ErrorBoundary extends Component {
  constructor(p) { super(p); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('Erreur dans l\'écran :', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page"><div className="empty">
        <h3>Cet écran a rencontré un problème</h3>
        <div>Vos données ne sont pas perdues. Détail : {String(this.state.error.message || this.state.error)}</div>
        <button className="btn btn-primary" onClick={() => { this.setState({ error: null }); window.location.hash = '#/accueil'; }}>Revenir au tableau de bord</button>
      </div></div>
    );
  }
}
import { LayoutDashboard, Users, Tags, FileText, History, Settings as Cog, Moon, Sun, LogOut, Search, Plus, ChevronRight, HandCoins, Banknote, Keyboard, UserPlus } from 'lucide-react';
import { DataProvider, ToastProvider, useData, useView, useHashRoute, go } from './lib/store.jsx';
import { get, post, getToken, setToken, setUnauthorizedHandler } from './lib/api.js';
import { fullName, normalize, money } from './lib/format.js';
import { relances, isAdmin, supplierAlerts, phoneMatches, clientTotals } from './lib/calc.js';
import { useChangeFlash } from './lib/motion.jsx';
import { useCancellationNotifications, useCancellationCount, ScopeSwitch } from './components/Alerts.jsx';
import { Avatar, ICON, Modal } from './components/ui.jsx';
import { ClientForm } from './components/forms.jsx';
import { Login, Setup } from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Clients from './pages/Clients.jsx';
import ClientDetail from './pages/ClientDetail.jsx';
import Services from './pages/Services.jsx';
import Devis from './pages/Devis.jsx';
import Fournisseurs from './pages/Fournisseurs.jsx';
import Caisse from './pages/Caisse.jsx';
import Journal from './pages/Journal.jsx';
import Settings from './pages/Settings.jsx';

const NAV = [
  ['accueil', 'Tableau de bord', LayoutDashboard],
  ['clients', 'Clients', Users],
  ['services', 'Services', Tags],
  ['fournisseurs', 'Fournisseurs', HandCoins],
  ['caisse', 'Caisse', Banknote],
  ['devis', 'Devis', FileText],
  ['journal', 'Journal', History],
  ['parametres', 'Paramètres', Cog],
];

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('deniz.theme') || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('deniz.theme', theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function Sidebar({ route, onLogout, theme, toggleTheme }) {
  const { user } = useData();
  const data = useView();
  const r = useMemo(() => (data ? relances(data) : null), [data]);
  const alerts = r ? r.impayes.length + r.rdv.length + r.bloques.length : 0;
  const fourn = useMemo(() => (data ? supplierAlerts(data) : []), [data]);
  const fournLate = fourn.filter((x) => x.jours <= 2).length;
  const cancel = useCancellationCount();
  const admin = isAdmin(user);
  const nav = NAV.filter(([k]) => admin || k !== 'journal').map(([k, l, I]) => (k === 'parametres' && !admin ? [k, 'Mon compte', I] : [k, l, I]));
  return (
    <aside className="sidebar">
      <a className="brand" href="#/accueil" aria-label="Tableau de bord"><img src="/logo.png" alt="Deniz Voyages" /></a>
      <nav className="nav" aria-label="Navigation principale">
        {nav.map(([key, label, Icon]) => (
          <a key={key} href={`#/${key}`} aria-current={route[0] === key ? 'page' : undefined}>
            <Icon {...ICON} />{label}
            {key === 'accueil' && cancel.urgent > 0 && <span className="count urgent" title="Annulations ou billets à émettre sous 48 h">{cancel.urgent}</span>}
            {key === 'accueil' && !cancel.urgent && alerts > 0 && <span className="count" title="Dossiers à relancer">{alerts}</span>}
            {key === 'clients' && data && <span className="count neutral">{data.clients.length}</span>}
            {key === 'fournisseurs' && fourn.length > 0 && <span className={`count${fournLate ? ' urgent' : ''}`} title="Fournisseurs à payer dans les 7 jours ou en retard">{fourn.length}</span>}
          </a>
        ))}
      </nav>
      <div className="side-foot">
        <div className="me">
          <Avatar name={user.nom} />
          <div style={{ minWidth: 0 }}>
            <div className="me-name">{user.nom}</div>
            <div className="muted small">{admin ? 'Administrateur' : 'Agent'}</div>
          </div>
        </div>
        <div className="side-actions">
          <button className="btn btn-sm btn-ghost" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun {...ICON} size={16} /> : <Moon {...ICON} size={16} />}{theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          </button>
          <button className="btn btn-sm btn-ghost" onClick={onLogout}><LogOut {...ICON} size={16} />Se déconnecter</button>
        </div>
      </div>
    </aside>
  );
}

function QuickSearch({ onCreate }) {
  const { data } = useData();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const input = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); setOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const results = useMemo(() => {
    if (!data) return [];
    const n = normalize(q.trim());
    if (!n) {
      // Recherche vide : les derniers clients consultés.
      let ids = [];
      try { ids = JSON.parse(localStorage.getItem('deniz.recent') || '[]'); } catch {}
      return ids.map((id) => data.clients.find((c) => c.id === id)).filter(Boolean).slice(0, 5);
    }
    const pnr = q.trim().toUpperCase();
    const byPnr = new Set(data.procedures.filter((p) => pnr.length >= 4 && (p.pnr === pnr || (p.numeroBillet || '').replace(/\s/g, '').includes(pnr.replace(/\s/g, '')))).map((p) => p.clientId));
    return data.clients.filter((c) => {
      const hay = normalize([c.nom, c.prenom, c.prenom + ' ' + c.nom, c.email, c.numero, c.passeport].join(' '));
      return hay.includes(n) || phoneMatches(c, q) || byPnr.has(c.id);
    }).slice(0, 7);
  }, [q, data, open]);
  const canCreate = q.trim().length >= 2;
  const total = results.length + (q.trim() && canCreate ? 1 : 0);
  const pick = (c) => { go(`clients/${c.id}`); setQ(''); setOpen(false); input.current?.blur(); };
  const create = () => {
    const s = q.trim();
    const digits = s.replace(/\D/g, '');
    let initial;
    if (digits.length >= 6 && digits.length >= s.replace(/\s/g, '').length - 1) initial = { telephone: s };
    else { const [first, ...rest] = s.split(/\s+/); initial = { nom: first.toUpperCase(), prenom: rest.join(' ') }; }
    setQ(''); setOpen(false); input.current?.blur();
    onCreate(initial);
  };
  const resteOf = (c) => {
    const t = clientTotals(c.id, data);
    return [t.DA.reste > 0 && money(t.DA.reste, 'DA'), t['€'].reste > 0 && money(t['€'].reste, '€')].filter(Boolean).join(' + ');
  };
  return (
    <div className="quick">
      <div className="search">
        <Search {...ICON} size={17} />
        <input
          ref={input}
          className="input"
          placeholder="Chercher un client : nom, téléphone, passeport, PNR…"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setIdx(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(total - 1, i + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
            if (e.key === 'Enter') { if (results[idx]) pick(results[idx]); else if (idx === results.length && canCreate && q.trim()) create(); }
            if (e.key === 'Escape') { setQ(''); input.current?.blur(); }
          }}
          aria-label="Chercher un client"
          role="combobox"
          aria-expanded={open && total > 0}
          aria-controls="quick-results"
          aria-activedescendant={open && total ? `qr-${idx}` : undefined}
        />
        <span className="kbd">Ctrl K</span>
      </div>
      {open && (q || results.length > 0) && (
        <ul className="quick-results" role="listbox" id="quick-results">
          {!q && <li className="quick-title" role="presentation">Consultés récemment</li>}
          {q && results.length === 0 && <li className="muted" role="presentation" style={{ padding: '10px 14px 4px' }}>Aucun client ne correspond à « {q} ».</li>}
          {results.map((c, i) => {
            const reste = resteOf(c);
            return (
              <li key={c.id} id={`qr-${i}`} role="option" aria-selected={i === idx} onMouseDown={() => pick(c)} onMouseEnter={() => setIdx(i)}>
                <Avatar name={fullName(c)} />
                <div style={{ minWidth: 0 }}>
                  <div className="strong">{fullName(c)}</div>
                  <div className="muted small">{[c.numero, c.telephone, c.email].filter(Boolean).join('  ·  ')}</div>
                </div>
                {reste ? <span className="num owe small">reste {reste}</span> : <span className="badge b-ok plain small">Soldé</span>}
                <ChevronRight {...ICON} size={16} className="muted" />
              </li>
            );
          })}
          {q && canCreate && (
            <li id={`qr-${results.length}`} role="option" className="quick-create" aria-selected={idx === results.length} onMouseDown={create} onMouseEnter={() => setIdx(results.length)}>
              <span className="quick-plus"><UserPlus {...ICON} size={17} /></span>
              <div><div className="strong">Créer le client « {q.trim()} »</div><div className="muted small">Ouvre la fiche « Nouveau client » déjà remplie</div></div>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
const SHORTCUTS = [
  ['Ctrl + K', 'Chercher un client (nom, téléphone, passeport, PNR)'],
  ['Ctrl + N', 'Nouveau client'],
  ['P', 'Sur une fiche client : ajouter une procédure'],
  ['V', 'Sur une fiche client : enregistrer un versement'],
  ['W', 'Sur une fiche client : message WhatsApp'],
  ['M', 'Sur une fiche client : modifier le client'],
  ['Ctrl + Entrée', 'Dans une fenêtre : enregistrer'],
  ['Échap', 'Fermer la fenêtre (avec confirmation si vous avez saisi quelque chose)'],
  ['?', 'Afficher cette aide'],
];

function Topbar({ route }) {
  const { data } = useData();
  const [adding, setAdding] = useState(null);
  const [help, setHelp] = useState(false);
  const { user } = useData();
  useEffect(() => {
    const on = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !document.querySelector('.overlay')) { e.preventDefault(); setAdding({}); }
      if (e.key === '?' && !typing && !document.querySelector('.overlay')) { e.preventDefault(); setHelp(true); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const crumbs = [route[0] === 'parametres' && !isAdmin(user) ? 'Mon compte' : NAV.find(([k]) => k === route[0])?.[1] || 'Tableau de bord'];
  if (route[0] === 'clients' && route[1] && data) {
    const c = data.clients.find((x) => x.id === route[1]);
    if (c) crumbs.push(fullName(c));
  }
  return (
    <header className="topbar">
      <nav className="crumbs" aria-label="Fil d'Ariane">
        {crumbs.map((c, i) => (
          <span key={i}>
            {i > 0 && <ChevronRight {...ICON} size={14} />}
            {i === 0 && crumbs.length > 1 ? <a href={`#/${route[0]}`}>{c}</a> : <b>{c}</b>}
          </span>
        ))}
      </nav>
      <QuickSearch onCreate={(initial) => setAdding(initial)} />
      <div className="top-actions">
        <ScopeSwitch />
        <button className="icon-btn" onClick={() => setHelp(true)} aria-label="Raccourcis clavier" title="Raccourcis clavier (?)"><Keyboard {...ICON} /></button>
        <button className="btn" onClick={() => setAdding({})} title="Ctrl+N"><Plus {...ICON} />Nouveau client</button>
      </div>
      {adding && <ClientForm initial={adding} onClose={() => setAdding(null)} onSaved={(c) => go(`clients/${c.id}`)} />}
      {help && (
        <Modal title="Raccourcis clavier" subtitle="Pour aller plus vite au comptoir." onClose={() => setHelp(false)} footer={<button className="btn btn-primary" onClick={() => setHelp(false)}>Fermer</button>}>
          <dl className="shortcuts">{SHORTCUTS.map(([k, l]) => <div key={k}><dt><span className="kbd">{k}</span></dt><dd>{l}</dd></div>)}</dl>
        </Modal>
      )}
    </header>
  );
}

function Shell({ onLogout, theme, toggleTheme }) {
  const route = useHashRoute();
  const { data, error, user } = useData();
  useCancellationNotifications();
  useChangeFlash();
  const main = useRef(null);
  // Listes (clients, fournisseurs…) : on retrouve la position quand on revient d'une fiche.
  const scrolls = useRef({});
  const key = route.join('/');
  useEffect(() => {
    const el = main.current;
    if (!el) return;
    const keep = ['clients', 'fournisseurs', 'services', 'caisse'].includes(key);
    requestAnimationFrame(() => el.scrollTo(0, keep ? scrolls.current[key] || 0 : 0));
    const on = () => { scrolls.current[key] = el.scrollTop; };
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
  }, [key]);
  let page;
  if (!data) page = <div className="page"><div className="loading">Chargement des données…</div></div>;
  else if (route[0] === 'clients' && route[1]) page = <ClientDetail id={route[1]} />;
  else page = {
    accueil: <Dashboard />, clients: <Clients />, services: <Services />, fournisseurs: <Fournisseurs />, caisse: <Caisse />, devis: <Devis />, journal: isAdmin(user) ? <Journal /> : <Dashboard />, parametres: <Settings />,
  }[route[0]] || <Dashboard />;
  return (
    <div className="app">
      <Sidebar route={route} onLogout={onLogout} theme={theme} toggleTheme={toggleTheme} />
      <div className="canvas">
        <Topbar route={route} />
        {error && <div className="offline" role="alert">{error}</div>}
        <main className="main" ref={main} key={route[0] + (route[1] || '')}><ErrorBoundary>{page}</ErrorBoundary></main>
      </div>
    </div>
  );
}

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [status, setStatus] = useState(null);
  const [user, setUser] = useState(null);
  const [fatal, setFatal] = useState('');

  const boot = useCallback(async () => {
    try {
      const s = await get('status');
      setStatus(s);
      if (getToken() && !s.needsSetup) {
        try { setUser(await get('me')); } catch { setToken(''); }
      }
      setFatal('');
    } catch (e) {
      setFatal(e.message);
    }
  }, []);

  useEffect(() => { boot(); }, [boot]);
  useEffect(() => { setUnauthorizedHandler(() => { setToken(''); setUser(null); boot(); }); }, [boot]);

  const logout = async () => {
    try { await post('logout'); } catch {}
    setToken('');
    setUser(null);
    boot();
  };

  if (fatal) {
    return (
      <div className="fatal">
        <img src="/logo.png" alt="Deniz Voyages" />
        <h1>Connexion impossible</h1>
        <p className="muted">{fatal}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={boot}>Réessayer</button>
          {window.deniz?.resetConfig && <button className="btn" onClick={() => window.deniz.resetConfig()}>Changer la configuration</button>}
        </div>
      </div>
    );
  }
  if (!status) return <div className="fatal"><img src="/logo.png" alt="Deniz Voyages" /></div>;

  return (
    <ToastProvider>
      {status.needsSetup ? (
        <Setup onLogin={(u) => { setUser(u); setStatus({ ...status, needsSetup: false }); }} />
      ) : !user ? (
        <Login status={status} onLogin={setUser} />
      ) : (
        <DataProvider user={user}>
          <Shell onLogout={logout} theme={theme} toggleTheme={toggleTheme} />
        </DataProvider>
      )}
    </ToastProvider>
  );
}
