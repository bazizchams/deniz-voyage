import { useEffect, useState } from 'react';
import { Delete } from 'lucide-react';
import Globe from '../components/Globe.jsx';
import { Avatar, ICON } from '../components/ui.jsx';
import { get, post, setToken } from '../lib/api.js';

function Art() {
  return (
    <div className="login-art">
      <Globe />
      <div className="card-logo"><img src="/logo.png" alt="Deniz Voyages" /></div>
      <div className="login-copy">
        <h2>Du premier rendez-vous jusqu'au visa.</h2>
        <p>Les clients, les procédures et les paiements de l'agence, partagés entre les postes du bureau.</p>
      </div>
    </div>
  );
}

function Keypad({ pin, setPin, onEnter, busy }) {
  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 8 ? p + e.key : p));
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      else if (e.key === 'Enter') onEnter();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPin, onEnter]);
  return (
    <>
      <div className="pin" aria-label={`${pin.length} chiffres saisis`}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <span key={i} className={`pin-dot${i < pin.length ? ' on' : ''}`} />)}
      </div>
      <div className="keypad">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} onClick={() => setPin((p) => (p.length < 8 ? p + n : p))}>{n}</button>)}
        <button onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Effacer un chiffre"><Delete {...ICON} /></button>
        <button onClick={() => setPin((p) => (p.length < 8 ? p + '0' : p))}>0</button>
        <button className="enter" disabled={busy || pin.length < 4} onClick={onEnter}>Valider</button>
      </div>
    </>
  );
}

export function Login({ status, onLogin }) {
  const [userId, setUserId] = useState(status.users.length === 1 ? status.users[0].id : localStorage.getItem('deniz.lastUser') || '');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!userId) return setError('Choisissez votre nom.');
    if (pin.length < 4) return;
    setBusy(true);
    try {
      const r = await post('login', { userId, pin });
      setToken(r.token);
      localStorage.setItem('deniz.lastUser', userId);
      onLogin(r.user);
    } catch (e) {
      setError(e.message);
      setPin('');
    }
    setBusy(false);
  };

  return (
    <div className="login">
      <Art />
      <div className="login-form">
        <div className="login-box">
          <h1>Qui travaille&nbsp;?</h1>
          <div className="muted">Choisissez votre nom, puis tapez votre code PIN.</div>
          <div className="users" role="group" aria-label="Utilisateurs">
            {status.users.map((u) => (
              <button key={u.id} className="user-tile" aria-pressed={userId === u.id} onClick={() => { setUserId(u.id); setError(''); setPin(''); }}>
                <Avatar name={u.nom} />{u.nom}
              </button>
            ))}
          </div>
          <div className="form-error" role="alert">{error}</div>
          <Keypad pin={pin} setPin={setPin} onEnter={submit} busy={busy} />
        </div>
      </div>
    </div>
  );
}

export function Setup({ onLogin }) {
  const [nom, setNom] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!nom.trim()) return setError('Indiquez votre prénom.');
    if (!/^\d{4,8}$/.test(pin)) return setError('Le code PIN doit contenir de 4 à 8 chiffres.');
    if (pin !== pin2) return setError('Les deux codes PIN ne sont pas identiques.');
    setBusy(true);
    try {
      const r = await post('setup', { nom, pin });
      setToken(r.token);
      localStorage.setItem('deniz.lastUser', r.user.id);
      onLogin(r.user);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <div className="login">
      <Art />
      <div className="login-form">
        <form className="login-box" onSubmit={submit}>
          <h1>Bienvenue</h1>
          <p className="muted" style={{ marginTop: 6 }}>Créez le premier compte. Vous ajouterez vos 3 collègues ensuite dans les Paramètres.</p>
          <div style={{ display: 'grid', gap: 14, marginTop: 22 }}>
            <label className="field"><span>Votre prénom</span><input className="input" value={nom} onChange={(e) => setNom(e.target.value)} autoFocus /></label>
            <label className="field"><span>Code PIN (4 à 8 chiffres)</span><input className="input" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></label>
            <label className="field"><span>Confirmez le code PIN</span><input className="input" type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} /></label>
            <div className="form-error" role="alert" style={{ textAlign: 'left' }}>{error}</div>
            <button className="btn btn-primary" style={{ height: 44 }} disabled={busy}>Créer mon compte</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export async function fetchStatus() {
  return get('status');
}
