import { useEffect, useState } from 'react';
import { Plus, Trash2, KeyRound, Download, HardDriveDownload, Wifi, ArrowUp, ArrowDown, FolderOpen, MonitorCog } from 'lucide-react';
import { useData, useAction } from '../lib/store.jsx';
import { useEnter } from '../lib/motion.jsx';
import { get, post, exportUrl } from '../lib/api.js';
import { fmtDate } from '../lib/format.js';
import { Modal, Field, Confirm, Avatar, ICON } from '../components/ui.jsx';

function Agence() {
  const { data, saveSettings } = useData();
  const run = useAction();
  const [f, setF] = useState(data.settings.agence);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <section className="panel" data-enter>
      <div className="panel-head"><h2>Informations de l'agence</h2><span className="muted small">Elles apparaissent sur les reçus et les devis.</span></div>
      <div className="panel-body grid-2">
        <Field label="Nom de l'agence"><input className="input" value={f.nom} onChange={set('nom')} /></Field>
        <Field label="Téléphone"><input className="input" value={f.telephone} onChange={set('telephone')} placeholder="034 xx xx xx" /></Field>
        <Field label="Adresse" className="span-2"><input className="input" value={f.adresse} onChange={set('adresse')} placeholder="Rue, quartier, Béjaïa" /></Field>
        <Field label="Email"><input className="input" value={f.email} onChange={set('email')} placeholder="contact@agence.dz" /></Field>
        <div className="grid-2" style={{ gap: 14 }}>
          <Field label="RC" hint="Registre du commerce"><input className="input" value={f.rc} onChange={set('rc')} placeholder="06/00-…" /></Field>
          <Field label="NIF" hint="Numéro d'identification fiscale"><input className="input" value={f.nif} onChange={set('nif')} placeholder="15 chiffres" /></Field>
        </div>
        <div className="span-2"><button className="btn btn-primary" onClick={() => run(() => saveSettings({ agence: f }), 'Informations enregistrées')}>Enregistrer</button></div>
      </div>
    </section>
  );
}

const VARIABLES = [['{prenom}', 'prénom du client'], ['{nom}', 'nom'], ['{reste}', 'reste à payer'], ['{service}', 'procédure en cours'], ['{date_rdv}', 'prochain rendez-vous'], ['{documents}', 'documents manquants'], ['{expiration_passeport}', 'expiration du passeport'], ['{agence}', 'nom de l\'agence'], ['{telephone_agence}', 'téléphone de l\'agence']];

// Messages WhatsApp prêts à envoyer depuis « À relancer » et la fiche client.
function Messages() {
  const { data, saveSettings } = useData();
  const run = useAction();
  const [list, setList] = useState(() => (data.settings.modeles || []).map((m) => ({ ...m })));
  const setItem = (i, k, v) => setList((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <section className="panel" data-enter>
      <div className="panel-head"><h2>Messages WhatsApp</h2><span className="muted small">Proposés en un clic dans « À relancer » et sur la fiche client.</span></div>
      <div className="panel-body" style={{ display: 'grid', gap: 14 }}>
        <div className="var-list">Variables remplacées automatiquement : {VARIABLES.map(([v, l]) => <span key={v} className="chip" title={l}>{v}</span>)}</div>
        {list.map((m, i) => (
          <div className="message-edit" key={m.id || i}>
            <div className="message-edit-head">
              <input className="input" value={m.titre} onChange={(e) => setItem(i, 'titre', e.target.value)} aria-label={`Titre du message ${i + 1}`} placeholder="Titre" />
              <button className="icon-btn danger" onClick={() => setList((l) => l.filter((_, j) => j !== i))} aria-label={`Retirer le message ${m.titre}`}><Trash2 {...ICON} /></button>
            </div>
            <textarea className="textarea" rows={3} value={m.texte} onChange={(e) => setItem(i, 'texte', e.target.value)} aria-label={`Texte du message ${m.titre}`} />
          </div>
        ))}
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-sm" onClick={() => setList((l) => [...l, { id: '', titre: 'Nouveau message', texte: 'Bonjour {prenom}, ici {agence}. ' }])}><Plus {...ICON} size={16} />Ajouter un message</button>
          <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={() => run(() => saveSettings({ modeles: list }), 'Messages enregistrés')}>Enregistrer</button>
        </div>
      </div>
    </section>
  );
}

function UserForm({ user, onClose }) {
  const { data, create, update, user: me } = useData();
  const run = useAction();
  const [nom, setNom] = useState(user?.nom || '');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState(user?.role || 'agent');
  const [catalogue, setCatalogue] = useState(user ? user.catalogue || user.id : 'self');
  const owners = data.users.filter((u) => (u.catalogue || u.id) === u.id && u.id !== user?.id);
  const submit = async (e) => {
    e?.preventDefault();
    const cat = catalogue === 'self' || catalogue === user?.id ? (user?.id || '') : catalogue;
    const body = user ? { nom, role, catalogue: cat || user.id, ...(pin ? { pin } : {}) } : { nom, pin, role, catalogue: cat };
    const r = await run(() => (user ? update('users', user.id, body) : create('users', body)), user ? 'Utilisateur modifié' : 'Utilisateur ajouté');
    if (r) onClose();
  };
  return (
    <Modal title={user ? `Modifier ${user.nom}` : 'Ajouter un collègue'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" onClick={submit}>{user ? 'Enregistrer' : 'Ajouter'}</button></>}>
      <form onSubmit={submit} className="grid-2">
        <Field label="Prénom"><input className="input" value={nom} onChange={(e) => setNom(e.target.value)} /></Field>
        <Field label={user ? 'Nouveau code PIN' : 'Code PIN'} hint={user ? 'Laissez vide pour garder le code actuel.' : '4 à 8 chiffres. Communiquez-le à votre collègue.'}>
          <input className="input num" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Rôle" hint={role === 'admin' ? 'Voit tous les clients, tous les chiffres et les réglages.' : 'Ne voit que ses propres clients et ses chiffres.'}>
          <select className="select" value={role} onChange={(e) => setRole(e.target.value)} disabled={user?.id === me.id}>
            <option value="agent">Agent</option>
            <option value="admin">Administrateur</option>
          </select>
        </Field>
        <Field label="Services vendus" hint="Son propre catalogue, ou celui d'un autre compte (par exemple vos services).">
          <select className="select" value={catalogue === user?.id ? 'self' : catalogue} onChange={(e) => setCatalogue(e.target.value)}>
            <option value="self">Son propre catalogue</option>
            {owners.map((u) => <option key={u.id} value={u.id}>{u.id === me.id ? 'Mes services' : `Services de ${u.nom}`}</option>)}
          </select>
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function Users() {
  const { data, user: me, remove, update } = useData();
  const run = useAction();
  const [modal, setModal] = useState(null);
  return (
    <section className="panel" data-enter>
      <div className="panel-head">
        <h2>Équipe</h2><span className="muted small">Chaque agent ne voit que ses clients. L'administrateur voit tout.</span>
        <div className="actions"><button className="btn btn-sm" onClick={() => setModal({ type: 'edit' })}><Plus {...ICON} size={16} />Ajouter un collègue</button></div>
      </div>
      <ul className="list-plain">
        {data.users.map((u) => (
          <li key={u.id} className="user-row" data-row>
            <Avatar name={u.nom} />
            <div>
              <div className="strong">{u.nom}{u.id === me.id && <span className="muted small"> (vous)</span>} <span className={`badge plain ${u.role === 'admin' ? 'b-gold' : 'b-sea'}`}>{u.role === 'admin' ? 'Administrateur' : 'Agent'}</span>{u.actif === false && <span className="badge plain"> Désactivé</span>}</div>
              <div className="muted small">{(u.catalogue || u.id) === u.id ? 'Son propre catalogue' : `Vend les services de ${data.users.find((x) => x.id === u.catalogue)?.nom || '?'}`} · {data.clients.filter((x) => x.ownerId === u.id).length} clients · ajouté le {fmtDate(u.createdAt)}</div>
            </div>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <button className="btn btn-sm btn-ghost" onClick={() => setModal({ type: 'edit', user: u })}><KeyRound {...ICON} size={16} />Modifier</button>
              {u.id !== me.id && <button className="btn btn-sm btn-ghost" onClick={() => run(() => update('users', u.id, { actif: u.actif === false }), u.actif === false ? 'Compte réactivé' : 'Compte désactivé')}>{u.actif === false ? 'Réactiver' : 'Désactiver'}</button>}
              {u.id !== me.id && <button className="icon-btn danger" aria-label={`Supprimer ${u.nom}`} onClick={() => setModal({ type: 'delete', user: u })}><Trash2 {...ICON} /></button>}
            </div>
          </li>
        ))}
      </ul>
      {modal?.type === 'edit' && <UserForm user={modal.user} onClose={() => setModal(null)} />}
      {modal?.type === 'delete' && <Confirm title={`Supprimer le compte de ${modal.user.nom} ?`} text="Ses actions restent visibles dans le journal." onClose={() => setModal(null)} onConfirm={() => run(() => remove('users', modal.user.id), 'Utilisateur supprimé')} />}
    </section>
  );
}

const PROTECTED = ['Annulé', 'Documents manquants'];

function Statuts() {
  const { data, saveSettings, user } = useData();
  const run = useAction();
  const owners = data.users.filter((u) => (u.catalogue || u.id) === u.id);
  const [cat, setCat] = useState(user.catalogue || user.id);
  const listOf = (id) => data.settings.statutsParCatalogue?.[id] || data.settings.statuts;
  const [list, setListState] = useState(() => listOf(user.catalogue || user.id));
  const setList = setListState;
  const [delai, setDelai] = useState(data.settings.delaiRelance);
  const [alertes, setAlertes] = useState((data.settings.alertesHeures || [48, 24, 3]).join(', '));
  const move = (i, d) => setList((l) => { const c = [...l]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x); return c; });
  return (
    <section className="panel" data-enter>
      <div className="panel-head"><h2>Statuts, relances et alertes</h2></div>
      <div className="panel-body" style={{ display: 'grid', gap: 18 }}>
        <div>
          {owners.length > 1 && (
            <div className="seg" role="group" aria-label="Catalogue" style={{ marginBottom: 12 }}>
              {owners.map((u) => <button key={u.id} aria-pressed={cat === u.id} onClick={() => { setCat(u.id); setList(listOf(u.id)); }}>{u.id === user.id ? 'Mes statuts' : `Statuts de ${u.nom}`}</button>)}
            </div>
          )}
          <div className="muted small" style={{ marginBottom: 8 }}>Le premier statut est attribué aux nouvelles procédures. « Annulé » et « Documents manquants » servent aux calculs et ne peuvent pas être renommés.</div>
          {list.map((s, i) => (
            <div className="status-edit" key={i}>
              <input className="input" value={s} readOnly={PROTECTED.includes(s)} title={PROTECTED.includes(s) ? 'Ce statut sert aux calculs : il ne peut pas être renommé.' : undefined} onChange={(e) => setList((l) => l.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Statut ${i + 1}`} />
              <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter"><ArrowUp {...ICON} /></button>
              <button className="icon-btn" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Descendre"><ArrowDown {...ICON} /></button>
              <button className="icon-btn danger" disabled={PROTECTED.includes(s)} onClick={() => setList((l) => l.filter((_, j) => j !== i))} aria-label="Retirer ce statut"><Trash2 {...ICON} /></button>
            </div>
          ))}
          <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setList((l) => [...l, ''])}><Plus {...ICON} size={16} />Ajouter un statut</button>
        </div>
        <Field label="Notifications d'annulation" hint="Nombre d'heures avant la date limite, séparés par des virgules. Exemple : 48, 24, 3.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><input className="input num" style={{ width: 180 }} value={alertes} onChange={(e) => setAlertes(e.target.value)} /><span>heures avant</span></div>
        </Field>
        <Field label="Relancer un client sans versement depuis" hint="Nombre de jours sans versement avant qu'il apparaisse dans « À relancer ».">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><input className="input num" style={{ width: 110 }} type="number" min="1" value={delai} onChange={(e) => setDelai(e.target.value)} /><span>jours</span></div>
        </Field>
        <div><button className="btn btn-primary" onClick={() => run(() => saveSettings({ statutsParCatalogue: { [cat]: list }, delaiRelance: delai, alertesHeures: alertes.split(/[^0-9]+/).filter(Boolean).map(Number) }), 'Réglages enregistrés')}>Enregistrer</button></div>
      </div>
    </section>
  );
}

function Donnees() {
  const { data, saveSettings } = useData();
  const run = useAction();
  const [info, setInfo] = useState(null);
  const [dir, setDir] = useState(data.settings.backupDir || '');
  const [keep, setKeep] = useState(data.settings.backupKeep || 30);
  const [mode, setMode] = useState(null);
  const [reset, setReset] = useState(false);
  const load = () => get('server-info').then(setInfo).catch(() => {});
  useEffect(() => { load(); window.deniz?.mode?.().then(setMode); }, []);
  return (
    <>
      <section className="panel" data-enter>
        <div className="panel-head"><h2>Connexion des autres postes</h2><Wifi {...ICON} className="muted" /></div>
        <div className="panel-body" style={{ display: 'grid', gap: 12 }}>
          {mode === 'client' ? (
            <p style={{ margin: 0 }}>Ce poste est connecté au PC principal <b>{info?.hostname}</b>.</p>
          ) : (
            <>
              <p style={{ margin: 0 }}>Sur les autres PC, ouvrez l'application, choisissez « Se connecter au PC principal », puis saisissez cette adresse :</p>
              <div className="ip">{info?.addresses?.length ? info.addresses.join('  ou  ') : '…'}</div>
              <p className="muted small" style={{ margin: 0 }}>Nom de ce PC : {info?.hostname}. Il doit rester allumé avec l'application ouverte pendant que les autres travaillent.</p>
            </>
          )}
          {window.deniz?.resetConfig && (
            <div><button className="btn btn-sm" onClick={() => setReset(true)}><MonitorCog {...ICON} size={16} />Changer la configuration de ce poste</button></div>
          )}
        </div>
      </section>

      <section className="panel" data-enter>
        <div className="panel-head"><h2>Sauvegardes et export</h2></div>
        <div className="panel-body" style={{ display: 'grid', gap: 16 }}>
          <p style={{ margin: 0 }}>Le PC principal copie toutes les données une fois par jour. {info?.backups?.length ? <>Dernière sauvegarde : <b>{info.backups[0].replace('sauvegarde-', '').replace('.json', '').split('-').reverse().join('/')}</b>, {info.backups.length} gardée{info.backups.length > 1 ? 's' : ''}.</> : null}</p>
          <div className="grid-2">
            <Field label="Dossier des sauvegardes (sur le PC principal)" hint="Mettez par exemple une clé USB ou un dossier OneDrive / Google Drive. Laissez vide pour utiliser le dossier par défaut.">
              <input className="input" value={dir} onChange={(e) => setDir(e.target.value)} placeholder={info?.backupDir} />
            </Field>
            <Field label="Nombre de jours gardés"><input className="input num" type="number" min="1" value={keep} onChange={(e) => setKeep(e.target.value)} /></Field>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={async () => { const r = await run(() => saveSettings({ backupDir: dir, backupKeep: keep }), 'Réglages enregistrés'); if (r) load(); }}>Enregistrer</button>
            <button className="btn" onClick={async () => { const r = await run(() => post('backup'), 'Sauvegarde faite'); if (r) load(); }}><HardDriveDownload {...ICON} />Sauvegarder maintenant</button>
            {mode === 'server' && window.deniz?.openPath && info?.backupDir && <button className="btn" onClick={() => window.deniz.openPath(info.backupDir)}><FolderOpen {...ICON} />Ouvrir le dossier</button>}
            <a className="btn" href={exportUrl()} download><Download {...ICON} />Exporter tout en Excel</a>
          </div>
          {info && <p className="muted small" style={{ margin: 0 }}>Fichier de données : {info.dataFile}</p>}
        </div>
      </section>
      {reset && <Confirm title="Changer la configuration de ce poste ?" danger={false} confirmLabel="Continuer"
        text="L'application revient à l'écran de choix « PC principal » ou « Se connecter au PC principal ». Les données ne sont pas effacées."
        onClose={() => setReset(false)} onConfirm={() => window.deniz.resetConfig()} />}
    </>
  );
}

function MonCompte() {
  const { user, update } = useData();
  const run = useAction();
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const save = async () => {
    if (!/^\d{4,8}$/.test(pin)) return run(async () => { throw new Error('Le code PIN doit contenir de 4 à 8 chiffres.'); });
    if (pin !== pin2) return run(async () => { throw new Error('Les deux codes PIN ne sont pas identiques.'); });
    const r = await run(() => update('users', user.id, { pin }), 'Code PIN changé');
    if (r) { setPin(''); setPin2(''); }
  };
  return (
    <>
      <section className="panel" data-enter>
        <div className="panel-head"><h2>Mon code PIN</h2></div>
        <div className="panel-body grid-2">
          <Field label="Nouveau code PIN" hint="4 à 8 chiffres."><input className="input num" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Confirmez le code PIN"><input className="input num" type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} /></Field>
          <div className="span-2"><button className="btn btn-primary" onClick={save}>Changer mon code PIN</button></div>
        </div>
      </section>
      <section className="panel" data-enter>
        <div className="panel-head"><h2>Mes données</h2></div>
        <div className="panel-body" style={{ display: 'grid', gap: 12 }}>
          <p style={{ margin: 0 }}>Le fichier Excel contient seulement vos clients, vos procédures et vos versements.</p>
          <div><a className="btn" href={exportUrl()} download><Download {...ICON} />Exporter mes clients en Excel</a></div>
        </div>
      </section>
      {window.deniz?.resetConfig && (
        <section className="panel" data-enter>
          <div className="panel-head"><h2>Ce poste</h2></div>
          <div className="panel-body"><button className="btn btn-sm" onClick={() => window.deniz.resetConfig()}><MonitorCog {...ICON} size={16} />Changer la configuration de ce poste</button></div>
        </section>
      )}
    </>
  );
}

export default function Settings() {
  const { user } = useData();
  const [tab, setTab] = useState('agence');
  const ref = useEnter([tab]);
  if (user.role !== 'admin') {
    return (
      <div className="page narrow" ref={ref}>
        <div className="page-head" data-enter><div><h1>Mon compte</h1><div className="sub">{user.nom}, agent</div></div></div>
        <div style={{ display: 'grid', gap: 20 }}><MonCompte /></div>
      </div>
    );
  }
  const tabs = [['agence', 'Agence'], ['equipe', 'Équipe'], ['statuts', 'Statuts et alertes'], ['messages', 'Messages WhatsApp'], ['donnees', 'Réseau et sauvegardes']];
  return (
    <div className="page narrow" ref={ref}>
      <div className="page-head" data-enter><div><h1>Paramètres</h1></div></div>
      <div className="tabs" role="tablist" data-enter>
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div style={{ display: 'grid', gap: 20 }}>
        {tab === 'agence' && <Agence />}
        {tab === 'equipe' && <Users />}
        {tab === 'statuts' && <Statuts />}
        {tab === 'messages' && <Messages />}
        {tab === 'donnees' && <Donnees />}
      </div>
    </div>
  );
}
