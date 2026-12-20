import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Moon, Sun, LogOut, Search, Keyboard, UserPlus, Users, User, CircleUser } from 'lucide-react';
import { DataProvider, ToastProvider, LigneProvider, useData, useView, useHashRoute, useLigneActuelle, useToast, go } from './lib/store.jsx';
import { get, post, getToken, setToken, setUnauthorizedHandler } from './lib/api.js';
import { isAdmin, userName } from './lib/calc.js';
import { maJournee } from './lib/journee.js';
import { dateCourte, heure, normalize, todayISO } from './lib/format.js';
import { useChangeFlash } from './lib/motion.jsx';
import { useCancellationNotifications, useMinute } from './components/Alerts.jsx';
import { Sceau, Document } from './components/visa.jsx';
import { ICON, Modal, Menu, Empty, copier } from './components/ui.jsx';
import { ClientForm } from './components/ClientForm.jsx';
import Palette from './components/Palette.jsx';
import { Login, Setup } from './pages/Login.jsx';

// Un écran par fichier, chargé à la demande.
const Journee = lazy(() => import('./pages/Journee.jsx'));
const Dossiers = lazy(() => import('./pages/Dossiers.jsx'));
const Attente = lazy(() => import('./pages/Attente.jsx'));
const Caisse = lazy(() => import('./pages/Caisse.jsx'));
const Fournisseurs = lazy(() => import('./pages/Fournisseurs.jsx'));
const Devis = lazy(() => import('./pages/Devis.jsx'));
const Services = lazy(() => import('./pages/Services.jsx'));
const Chiffres = lazy(() => import('./pages/Chiffres.jsx'));
const Parametres = lazy(() => import('./pages/Parametres.jsx'));

// Si un écran plante, on affiche un message au lieu d'une page blanche.
class ErrorBoundary extends Component {
  constructor(p) { super(p); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('Erreur dans l\'écran :', error); }
  componentDidUpdate(p) { if (p.cle !== this.props.cle && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Document large={<Empty title="Cet écran a rencontré un problème"
        text={`Vos données ne sont pas perdues. Détail : ${this.state.error.message || this.state.error}`}
        action={<button type="button" className="bouton plein" onClick={() => { this.setState({ error: null }); go('journee'); }}>Revenir à ma journée</button>} />} />
    );
  }
}

// L'ordre suit la journée au comptoir. Le Journal est dans Paramètres.
export const SECTIONS = [
  ['journee', 'Ma journée', Journee],
  ['clients', 'Dossiers', Dossiers],
  ['attente', 'Liste d\'attente', Attente],
  ['caisse', 'Caisse', Caisse],
  ['fournisseurs', 'Fournisseurs', Fournisseurs],
  ['devis', 'Devis', Devis],
  ['services', 'Services', Services],
  ['chiffres', 'Chiffres', Chiffres],
  ['parametres', 'Paramètres', Parametres],
];
// Adresses de la 1.4, encore utilisées par d'anciennes notifications.
const ANCIENNES = { accueil: ['journee'], journal: ['parametres', 'journal'] };

const RACCOURCIS = [
  ['Ctrl K', 'Chercher un client ou lancer une action'],
  ['Ctrl N', 'Nouveau client'],
  ['P', 'Dans un dossier : ajouter une procédure'],
  ['V', 'Dans un dossier : encaisser un versement'],
  ['W', 'Dans un dossier : message WhatsApp'],
  ['M', 'Dans un dossier : modifier le client'],
  ['↑ ↓', 'Passer d\'une ligne à l\'autre dans la liste'],
  ['Ctrl Entrée', 'Dans une fenêtre : enregistrer'],
  ['Échap', 'Fermer la fenêtre'],
  ['?', 'Afficher cette aide'],
];

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('deniz.theme') || 'light');
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('deniz.theme', theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function Haut({ section, theme, changerTheme, sortir, aide }) {
  const { data, user, scope, setScope } = useData();
  const vue = useView();
  const maintenant = useMinute();
  const admin = isAdmin(user);
  const actifs = (data?.users || []).filter((u) => u.actif !== false);
  const perdue = data && admin && scope !== 'all' && !actifs.some((u) => u.id === scope);
  useEffect(() => { if (perdue) setScope('all'); }, [perdue, setScope]);
  const urgents = useMemo(() => (vue ? maJournee(vue, maintenant).filter((x) => x.urgence === 'retard').length : 0), [vue, maintenant]);
  return (
    <header className="haut">
      <button type="button" className="marque" onClick={() => go('journee')} aria-label="Ma journée"><img src="/logo.png" alt="Deniz Voyages" /></button>
      <nav className="sections" aria-label="Sections">
        {SECTIONS.map(([id, nom]) => (
          <button type="button" key={id} aria-current={id === section ? 'page' : undefined} onClick={() => go(id)}>
            {id === 'parametres' && !admin ? 'Mon compte' : nom}
            {id === 'journee' && urgents > 0 && <span className="compteur" title={`${urgents} en retard`}>{urgents}</span>}
          </button>
        ))}
      </nav>
      <div className="poste">
        <time>{dateCourte(todayISO())}, {heure(maintenant.toTimeString())}</time>
        {data && admin && scope !== 'all' && <button type="button" className="vue" title="Revenir à toute l'agence" onClick={() => setScope('all')}>Vue de {userName(data, scope)}</button>}
        <button type="button" onClick={changerTheme} title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'} aria-label={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}>{theme === 'dark' ? <Sun {...ICON} /> : <Moon {...ICON} />}</button>
        <Menu cote="droite" className="" label="Mon compte et vue" bouton={<><Sceau userId={user.id} taille={34} /><span className="nom-poste">{user.nom}</span></>} items={[
          admin && { texte: 'Voir les chiffres et les dossiers de' },
          admin && { nom: 'Toute l\'agence', icone: <Users {...ICON} />, actif: scope === 'all', onClick: () => setScope('all') },
          ...(admin ? actifs.map((u) => ({ nom: u.id === user.id ? `${u.nom} (moi)` : u.nom, icone: <User {...ICON} />, actif: scope === u.id, onClick: () => setScope(u.id) })) : []),
          admin && null,
          { nom: 'Mon compte', icone: <CircleUser {...ICON} />, onClick: () => go('parametres/compte') },
          { nom: 'Raccourcis clavier', icone: <Keyboard {...ICON} />, onClick: aide },
          { nom: 'Se déconnecter', icone: <LogOut {...ICON} />, onClick: sortir },
        ]} />
      </div>
    </header>
  );
}

// Zone de lecture : remplie au signe près, jamais coupée au milieu d'un mot. On retire un morceau entier s'il n'y a pas la place.
const enLigne = (morceaux) => morceaux.map((m) => normalize(m).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<+|<+$/g, '')).filter(Boolean);
function Zone({ chercher }) {
  const ligne = useLigneActuelle();
  const toast = useToast();
  const ref = useRef(null);
  const [n, setN] = useState(60);
  useLayoutEffect(() => {
    const el = ref.current;
    const mesurer = () => {
      const s = document.createElement('span');
      s.textContent = '<'.repeat(20);
      el.append(s);
      const large = s.getBoundingClientRect().width / 20;
      s.remove();
      if (large) setN(Math.max(0, Math.floor((el.clientWidth - 40) / large)));
    };
    mesurer();
    document.fonts?.ready.then(mesurer);
    const o = new ResizeObserver(mesurer);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const morceaux = enLigne(ligne.morceaux);
  let t = morceaux.join('<<');
  while (t.length > n && morceaux.length > 1) { morceaux.pop(); t = morceaux.join('<<'); }
  return (
    <footer className="zone">
      <button type="button" className="chercher" onClick={chercher}><Search {...ICON} />Chercher ou commander<kbd>Ctrl K</kbd></button>
      <button type="button" className="ligne" ref={ref} disabled={!ligne.copie} title={ligne.copie ? `Copier : ${ligne.copie}` : undefined} aria-label={ligne.copie ? `Copier : ${ligne.copie}` : 'Zone de lecture'}
        onClick={async () => { await copier(ligne.copie); toast(`Copié : ${ligne.copie}`); }}>{t.slice(0, n).padEnd(n, '<')}</button>
    </footer>
  );
}

function Atelier({ sortir, theme, changerTheme }) {
  const brute = useHashRoute();
  const route = ANCIENNES[brute[0]] || brute;
  const { data, error } = useData();
  const [palette, setPalette] = useState(false);
  const [aide, setAide] = useState(false);
  const [nouveau, setNouveau] = useState(null);
  useCancellationNotifications();
  useChangeFlash();
  useEffect(() => {
    const on = (e) => {
      const saisie = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
      const fenetre = document.querySelector('.voile');
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => (p ? false : !fenetre)); }
      if (ctrl && e.key.toLowerCase() === 'n' && !fenetre) { e.preventDefault(); setNouveau({}); }
      if (e.key === '?' && !saisie && !fenetre) { e.preventDefault(); setAide(true); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const [section, , Ecran] = SECTIONS.find(([id]) => id === route[0]) || SECTIONS[0];
  return (
    <div className="app">
      <Haut section={section} theme={theme} changerTheme={changerTheme} sortir={sortir} aide={() => setAide(true)} />
      {error && <div className="hors-ligne" role="alert">{error}</div>}
      {data ? <ErrorBoundary cle={section}><Suspense fallback={null}><Ecran key={section} route={route.slice(1)} nouveauClient={(initial) => setNouveau(initial || {})} /></Suspense></ErrorBoundary> : <div className="attente-donnees">Ouverture des dossiers…</div>}
      <Zone chercher={() => setPalette(true)} />
      {palette && data && <Palette sections={SECTIONS} onClose={() => setPalette(false)} onNouveauClient={(initial) => { setPalette(false); setNouveau(initial || {}); }} />}
      {nouveau && data && <ClientForm initial={nouveau} onClose={() => setNouveau(null)} onSaved={(c) => go(`clients/${c.id}`)} />}
      {aide && (
        <Modal title="Raccourcis clavier" onClose={() => setAide(false)} footer={<button type="button" className="bouton plein" onClick={() => setAide(false)}>Fermer</button>}>
          <dl className="raccourcis">{RACCOURCIS.map(([k, l]) => [<dt key={k}><kbd>{k}</kbd></dt>, <dd key={l}>{l}</dd>])}</dl>
        </Modal>
      )}
    </div>
  );
}

// Filtre d'encrage des tampons : bord un peu baveux et manques, comme un vrai tampon.
const Encrage = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><defs>
    <filter id="encrage" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="4" result="grain" />
      <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.5" result="bord" />
      <feTurbulence type="fractalNoise" baseFrequency=".045 .07" numOctaves="3" seed="11" result="nuage" />
      <feColorMatrix in="nuage" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.6 0 0 0 2.35" result="masque" />
      <feComposite in="bord" in2="masque" operator="in" />
    </filter>
  </defs></svg>
);

export default function App() {
  const [theme, changerTheme] = useTheme();
  const [status, setStatus] = useState(null);
  const [user, setUser] = useState(null);
  const [fatal, setFatal] = useState('');

  const boot = useCallback(async () => {
    try {
      const s = await get('status');
      if (getToken() && !s.needsSetup) {
        try { setUser(await get('me')); } catch { setToken(''); }
      }
      setStatus(s);
      setFatal('');
    } catch (e) {
      setFatal(e.message);
    }
  }, []);

  useEffect(() => { boot(); }, [boot]);
  useEffect(() => { setUnauthorizedHandler(() => { setToken(''); setUser(null); boot(); }); }, [boot]);

  const sortir = async () => {
    try { await post('logout'); } catch {}
    setToken('');
    setUser(null);
    go('journee');
    boot();
  };

  if (fatal) {
    return (
      <div className="connexion-impossible">
        <img src="/logo.png" alt="Deniz Voyages" width="260" />
        <h1>Connexion impossible</h1>
        <p>{fatal}</p>
        <div className="actions">
          <button type="button" className="bouton plein" onClick={boot}>Réessayer</button>
          {window.deniz?.resetConfig && <button type="button" className="bouton" onClick={() => window.deniz.resetConfig()}>Changer la configuration</button>}
        </div>
      </div>
    );
  }
  if (!status) return <div className="connexion-impossible"><img src="/logo.png" alt="Deniz Voyages" width="260" /></div>;

  return (
    <ToastProvider><LigneProvider>
      <Encrage />
      {status.needsSetup ? (
        <Setup theme={theme} changerTheme={changerTheme} onLogin={(u) => { setUser(u); setStatus({ ...status, needsSetup: false }); }} />
      ) : !user ? (
        <Login status={status} theme={theme} changerTheme={changerTheme} onLogin={setUser} />
      ) : (
        <DataProvider user={user}>
          <Atelier sortir={sortir} theme={theme} changerTheme={changerTheme} />
        </DataProvider>
      )}
    </LigneProvider></ToastProvider>
  );
}
