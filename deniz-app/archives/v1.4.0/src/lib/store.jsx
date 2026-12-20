import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { get, post, put, del } from './api.js';
import { isAdmin, scopeData } from './calc.js';

const DataCtx = createContext(null);
const ToastCtx = createContext(null);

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
        for (const col of ['clients', 'procedures', 'paiements', 'retraits']) for (const x of last.current[col] || []) seen.set(x.id, x.updatedAt || x.createdAt);
        const changed = [];
        for (const col of ['clients', 'procedures', 'paiements', 'retraits']) for (const x of d[col] || []) if (seen.get(x.id) !== (x.updatedAt || x.createdAt)) changed.push(x.id);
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
    update: (col, id, body) => mutate(() => put(`${col}/${id}`, body)),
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

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    // Sortie : la notification glisse vers la droite avant de disparaître.
    setTimeout(() => setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x))), kind === 'error' ? 6000 : 3200);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), (kind === 'error' ? 6000 : 3200) + 180);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}${t.leaving ? ' leaving' : ''}`}>
            <span className="toast-icon" aria-hidden="true">
              {t.kind === 'error'
                ? <svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M10 5.8v5M10 13.6v.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                : <svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" /><path className="draw" d="M6.2 10.3l2.6 2.6 5-5.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </span>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// Fenêtres ouvertes : une erreur s'affiche dans la fenêtre du dessus, près de ce qu'on est en train de saisir.
export const modalErrorSinks = [];

// Exécute une action et affiche le résultat ou l'erreur.
export function useAction() {
  const toast = useToast();
  return useCallback(async (fn, okText) => {
    try {
      const r = await fn();
      if (okText) toast(okText);
      return r ?? true;
    } catch (e) {
      const sink = modalErrorSinks[modalErrorSinks.length - 1];
      if (sink) sink(e.message); else toast(e.message, 'error');
      return null;
    }
  }, [toast]);
}

export function useHashRoute() {
  const parse = () => (window.location.hash.replace(/^#\/?/, '') || 'accueil').split('/');
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (path) => { window.location.hash = `#/${path}`; };
