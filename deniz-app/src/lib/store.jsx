import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { get, post, put, del } from './api.js';
import { isAdmin, scopeData } from './calc.js';

const DataCtx = createContext(null);
const LigneCtx = createContext(null);
const ToastCtx = createContext(null);
const SUIVIES = ['clients', 'procedures', 'paiements', 'retraits', 'depenses', 'taches', 'candidatures', 'offres', 'inscriptions', 'pieces', 'clotures', 'services', 'devis'];

export function DataProvider({ user, children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [scope, setScopeState] = useState(() => localStorage.getItem('deniz.scope') || 'all');
  const setScope = (s) => { localStorage.setItem('deniz.scope', s); setScopeState(s); };
  const rev = useRef(0);

  const last = useRef(null);
  const reload = useCallback(async () => {
    try {
      const d = await get('all');
      rev.current = d.rev;
      // Lignes ajoutées ou modifiées (par moi ou un collègue) : elles clignotent brièvement à l'écran.
      if (last.current) {
        const seen = new Map();
        for (const col of SUIVIES) for (const x of last.current[col] || []) seen.set(x.id, x.updatedAt || x.createdAt);
        const changed = [];
        for (const col of SUIVIES) for (const x of d[col] || []) if (seen.get(x.id) !== (x.updatedAt || x.createdAt)) changed.push(x.id);
        if (changed.length && changed.length < 30) setTimeout(() => window.dispatchEvent(new CustomEvent('deniz:changed', { detail: changed })), 60);
      }
      last.current = d;
      setData(d);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { reload(); }, [reload, user?.id]);

  // Les collègues travaillent en même temps : on vérifie toutes les 4 s si les données ont changé.
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const r = await get('rev');
        setError('');
        if (r.rev !== rev.current) reload();
      } catch (e) {
        setError(e.message);
      }
    }, 4000);
    return () => clearInterval(t);
  }, [reload]);

  const mutate = useCallback(async (fn) => {
    const result = await fn();
    await reload();
    return result;
  }, [reload]);

  const actions = {
    create: (col, body) => mutate(() => post(col, body)),
    // avant : la fiche telle qu'elle était à l'ouverture de la fenêtre. Si un collègue a changé entre-temps un champ
    // que vous changez aussi, le serveur refuse (err.conflit) au lieu d'écraser son travail.
    update: (col, id, body, avant) => mutate(() => {
      if (!avant) return put(`${col}/${id}`, body);
      const _base = {};
      for (const k of Object.keys(body)) if (k in avant) _base[k] = avant[k];
      return put(`${col}/${id}`, { ...body, _base });
    }),
    // Toute autre route : envoyer(() => post('paiements/x/annuler', {…})) recharge les données ensuite.
    envoyer: mutate,
    remove: (col, id) => mutate(() => del(`${col}/${id}`)),
    saveSettings: (body) => mutate(() => put('settings', body)),
    reload,
  };

  const me = data?.users.find((u) => u.id === user?.id) || user;
  return <DataCtx.Provider value={{ data, error, user: me, scope: isAdmin(me) ? scope : me?.id, setScope, ...actions }}>{children}</DataCtx.Provider>;
}

export const useData = () => useContext(DataCtx);

// Données vues à l'écran : tout pour l'admin en vue « Toute l'agence », sinon celles d'un seul agent.
export function useView() {
  const { data, scope, user } = useContext(DataCtx);
  return useMemo(() => (data && isAdmin(user) ? scopeData(data, scope) : data), [data, scope, user]);
}

// Notification : elle s'imprime dans la zone de lecture du bas et ne recouvre jamais le document.
// toast('Versement enregistré') ; toast('Le fichier est trop gros', 'error') ; toast('Tâche faite', 'ok', { annuler: () => … })
// options : { annuler, libelle (« Annuler » par défaut) }.
export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const push = useCallback((text, kind = 'ok', options = {}) => setT({ id: Math.random(), text, kind, ...options }), []);
  useEffect(() => {
    if (!t) return;
    const m = setTimeout(() => setT(null), t.kind === 'error' ? 8000 : 5000);
    return () => clearTimeout(m);
  }, [t]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="notif-zone" role="status" aria-live="polite">
        {t && (
          <div className={`notif ${t.kind === 'error' ? 'erreur' : ''}`} key={t.id}>
            <span>{t.text}</span>
            {t.annuler && <button type="button" onClick={() => { const f = t.annuler; setT(null); f(); }}>{t.libelle || 'Annuler'}</button>}
            <button type="button" className="fermer" onClick={() => setT(null)} aria-label="Fermer la notification">Fermer</button>
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// Zone de lecture (bas de l'écran) : résumé de ce qui est ouvert. morceaux : ['DV0042', 'HAMDI', 'AMEL'].
export function LigneProvider({ children }) {
  const [ligne, setLigne] = useState({ morceaux: [], copie: '' });
  return <LigneCtx.Provider value={{ ligne, setLigne }}>{children}</LigneCtx.Provider>;
}
export const useLigneActuelle = () => useContext(LigneCtx).ligne;
export function useLigne(morceaux, copie) {
  const { setLigne } = useContext(LigneCtx);
  const cle = (morceaux || []).filter((x) => x != null && x !== '').join('\u0001');
  useEffect(() => { setLigne({ morceaux: cle ? cle.split('\u0001') : [], copie: copie || '' }); }, [cle, copie, setLigne]);
}

// Fenêtres ouvertes : une erreur s'affiche dans la fenêtre du dessus, près de ce qu'on est en train de saisir.
export const modalErrorSinks = [];

// Exécute une action et affiche le résultat ou l'erreur.
// run(fn, 'Client ajouté') ou run(fn, 'Tâche faite', { annuler: () => … }) : le texte peut être une fonction du résultat.
export function useAction() {
  const toast = useToast();
  return useCallback(async (fn, okText, options) => {
    try {
      const r = await fn();
      if (okText) toast(typeof okText === 'function' ? okText(r) : okText, 'ok', options);
      return r ?? true;
    } catch (e) {
      const sink = modalErrorSinks[modalErrorSinks.length - 1];
      if (sink) sink(e.message); else toast(e.message, 'error');
      return null;
    }
  }, [toast]);
}

export function useHashRoute() {
  const parse = () => (window.location.hash.replace(/^#\/?/, '') || 'journee').split('/');
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

// go('clients/ID/argent'), go('caisse/jour'), go('attente/ID')…
export const go = (path) => { window.location.hash = `#/${path}`; };
