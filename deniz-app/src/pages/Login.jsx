// Connexion : choix de la personne, puis code PIN. Chaque chiffre met une couronne du médaillon en place ;
// au dernier chiffre, le volet s'ouvre. L'entrée ne dépend jamais de la fin d'une animation.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Rosace } from '../components/visa.jsx';
import { medaillon, lobesDe } from '../lib/guilloche.js';
import { reducedMotion } from '../lib/motion.jsx';
import { post, setToken } from '../lib/api.js';
import { dateLongue, heure, majuscule, todayISO } from '../lib/format.js';

const ECARTS = [9, -13, 17, -22]; // degrés : couronnes désaxées tant que le code n'est pas tapé
// Longueur du code de chaque personne, retenue sur ce poste après une connexion réussie (4 par défaut).
const longueurDe = (id) => Math.min(8, Math.max(4, Number(localStorage.getItem(`deniz.pinLen.${id}`)) || 4));

const Medaillon = memo(function Medaillon({ lobes, n }) {
  const anneaux = useMemo(() => medaillon(lobes), [lobes]);
  return (
    <svg className="medaillon" viewBox="-1050 -1050 2100 2100" aria-hidden="true">
      <defs><linearGradient id="gmed" gradientUnits="userSpaceOnUse" x1="-900" y1="-900" x2="900" y2="600"><stop offset="0" stopColor="#ffd257" /><stop offset=".35" stopColor="#8fb8ff" /><stop offset=".7" stopColor="#4fc3ff" /><stop offset="1" stopColor="#f3d27a" /></linearGradient></defs>
      {anneaux.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="url(#gmed)" strokeWidth="1.5"
          style={{ transform: `rotate(${i < n ? 0 : ECARTS[i]}deg)`, opacity: i < n ? 1 : 0.55, transition: reducedMotion() ? 'none' : 'transform .18s cubic-bezier(.2,.75,.25,1), opacity .18s' }} />
      ))}
    </svg>
  );
});

function Couverture({ lobes, n, children, theme, changerTheme, pied }) {
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setMaintenant(new Date()), 30000); return () => clearInterval(t); }, []);
  return (
    <div className="connexion">
      <div className="sceau"><Medaillon lobes={lobes} n={n} /><img src="/logo.png" alt="Deniz Voyages" /></div>
      <div className="volet">
        {children(`${majuscule(dateLongue(todayISO()))}, ${heure(maintenant.toTimeString())}`)}
        <p className="pied"><span>{pied}</span><button type="button" className="lien" onClick={changerTheme}>{theme === 'dark' ? 'Mode clair' : 'Mode sombre'}</button></p>
      </div>
    </div>
  );
}

// Cases du code. `longueur` cases ; le champ invisible au-dessus reçoit la saisie (clavier ou pavé numérique).
function CasesPin({ id, valeur, longueur, onChange, onEntree, disabled, label }) {
  const ref = useRef(null);
  useEffect(() => { if (!disabled) ref.current?.focus(); }, [disabled, label]);
  return (
    <div className="pin">
      <label htmlFor={id}>{label}</label>
      <div className="pin-cases" style={{ gridTemplateColumns: `repeat(${longueur}, 1fr)` }}>
        <input ref={ref} id={id} type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={valeur} disabled={disabled}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
          onKeyDown={(e) => { if (e.key === 'Enter') onEntree(); }} />
        {Array.from({ length: longueur }, (_, i) => <i key={i} className={i < valeur.length ? 'ok' : i === valeur.length ? 'la' : ''} />)}
      </div>
    </div>
  );
}

export function Login({ status, theme, changerTheme, onLogin }) {
  const users = status.users;
  const [userId, setUserId] = useState(() => {
    const dernier = localStorage.getItem('deniz.lastUser');
    return users.some((u) => u.id === dernier) ? dernier : users[0]?.id || '';
  });
  const [pin, setPin] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  const volet = useRef(null);
  const qui = users.find((u) => u.id === userId);
  const longueur = Math.max(longueurDe(userId), pin.length);

  const entrer = async (code = pin) => {
    if (!userId || occupe) return;
    if (code.length < 4) { setErreur('Le code a au moins 4 chiffres.'); return; }
    setOccupe(true);
    setErreur('');
    try {
      const r = await post('login', { userId, pin: code });
      setToken(r.token);
      localStorage.setItem('deniz.lastUser', userId);
      localStorage.setItem(`deniz.pinLen.${userId}`, String(code.length));
      if (!reducedMotion()) volet.current?.closest('.volet')?.animate([{ transform: 'none' }, { transform: 'rotateY(-88deg)' }], { duration: 260, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'forwards' });
      setTimeout(() => onLogin(r.user), reducedMotion() ? 0 : 260);
    } catch (e) {
      setErreur(e.message);
      setPin('');
      setOccupe(false);
    }
  };
  const saisir = (v) => {
    setPin(v);
    setErreur('');
    if (v.length === longueurDe(userId) && v.length > pin.length) setTimeout(() => entrer(v), reducedMotion() ? 0 : 200);
  };
  const choisir = (id) => { setUserId(id); setPin(''); setErreur(''); };

  return (
    <Couverture lobes={lobesDe(users, userId)} n={Math.min(4, Math.round((pin.length / longueur) * 4))} theme={theme} changerTheme={changerTheme}
      pied={users.length > 1 ? 'Code oublié : demandez à l\'administrateur.' : ''}>
      {(date) => <>
        <div ref={volet}><h1>Qui prend le poste&nbsp;?</h1><p>{date}</p></div>
        <div className="personnes p-agence" role="group" aria-label="Personnes">
          {users.map((u) => (
            <button type="button" key={u.id} aria-pressed={u.id === userId} onClick={() => choisir(u.id)}>
              <Rosace cle={u.id} lobes={lobesDe(users, u.id)} taille={users.length > 4 ? 64 : 104} finesse={2} />{u.nom}
            </button>
          ))}
        </div>
        {qui && <CasesPin id="code" valeur={pin} longueur={longueur} onChange={saisir} onEntree={() => entrer()} disabled={occupe} label={<>Code de <b>{qui.nom}</b></>} />}
        {erreur && <p className="rouge" role="alert">{erreur}</p>}
      </>}
    </Couverture>
  );
}

// Premier démarrage : création du compte administrateur.
export function Setup({ theme, changerTheme, onLogin }) {
  const [nom, setNom] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  const envoyer = async (e) => {
    e.preventDefault();
    if (!nom.trim()) return setErreur('Indiquez votre prénom.');
    if (!/^\d{4,8}$/.test(pin)) return setErreur('Le code doit contenir de 4 à 8 chiffres.');
    if (pin !== pin2) return setErreur('Les deux codes ne sont pas identiques. Retapez-les.');
    setOccupe(true);
    try {
      const r = await post('setup', { nom: nom.trim(), pin });
      setToken(r.token);
      localStorage.setItem('deniz.lastUser', r.user.id);
      localStorage.setItem(`deniz.pinLen.${r.user.id}`, String(pin.length));
      onLogin(r.user);
    } catch (err) { setErreur(err.message); setOccupe(false); }
  };
  return (
    <Couverture lobes={8} n={pin.length >= 4 && pin === pin2 ? 4 : Math.min(3, pin.length)} theme={theme} changerTheme={changerTheme} pied="Vous ajouterez vos collègues ensuite, dans Paramètres.">
      {() => (
        <form onSubmit={envoyer} style={{ display: 'grid', gap: 22 }}>
          <div><h1>Bienvenue</h1><p>Créez le premier compte : le vôtre, administrateur.</p></div>
          <label className="champ"><span>Votre prénom</span><input value={nom} onChange={(e) => setNom(e.target.value)} autoFocus maxLength={40} /></label>
          <label className="champ"><span>Code (4 à 8 chiffres)</span><input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} /></label>
          <label className="champ"><span>Retapez le code</span><input type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 8))} /></label>
          {erreur && <p className="rouge" role="alert">{erreur}</p>}
          <button type="submit" className="bouton plein grand" disabled={occupe}>Créer mon compte</button>
        </form>
      )}
    </Couverture>
  );
}
