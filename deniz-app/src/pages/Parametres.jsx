// Paramètres : en talons les rubriques, chacune en double page.
// Administrateur : agence, équipe, statuts et alertes, messages WhatsApp, postes et mise à jour, sauvegardes (clé USB,
// restauration, export Excel), journal, mon compte. Agent : « Mon compte » et « Ce poste ».
// Adresse : #/parametres/RUBRIQUE[/COMPTE] (équipe : le compte ouvert à droite).
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, FolderOpen, HardDriveDownload, MoreHorizontal, Plus, Search, Trash2, Usb } from 'lucide-react';
import { useData, useAction, go } from '../lib/store.jsx';
import { get, post, del, exportUrl } from '../lib/api.js';
import { isAdmin, userName } from '../lib/calc.js';
import { fmtDate, fmtDateTime, normalize, pluriel } from '../lib/format.js';
import { Document, TalonsTete, Talons, TalonGroupe, Talon, TitrePage, Section, Fiche, Statut, Alerte, Sceau } from '../components/visa.jsx';
import { Modal, Field, Confirm, Menu, Case, Empty, ICON } from '../components/ui.jsx';
import '../css/parametres.css';

const plat = (s) => normalize(s).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');
const octets = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} Go` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1e3))} Ko`);
const PROTEGES = ['Annulé', 'Documents manquants'];

const RUBRIQUES_ADMIN = [
  ['L\'agence', [['agence', 'Agence', 'Reçus et devis'], ['equipe', 'Équipe', 'Comptes et codes PIN'], ['statuts', 'Statuts et alertes', 'Procédures, relances'], ['messages', 'Messages WhatsApp', 'Modèles prêts à envoyer']]],
  ['Les données', [['postes', 'Postes et mise à jour', 'Réseau, version'], ['sauvegardes', 'Sauvegardes', 'Clé USB, restauration, Excel'], ['journal', 'Journal', 'Qui a fait quoi']]],
  ['Moi', [['compte', 'Mon compte', 'Code PIN, mes données']]],
];
const RUBRIQUES_AGENT = [['Moi', [['compte', 'Mon compte', 'Code PIN, mes données'], ['poste', 'Ce poste', 'Version, mise à jour']]]];

export default function Parametres({ route }) {
  const { user } = useData();
  const admin = isAdmin(user);
  const groupes = admin ? RUBRIQUES_ADMIN : RUBRIQUES_AGENT;
  const ids = groupes.flatMap(([, l]) => l.map(([id]) => id));
  const [demande, detail] = route;
  const rubrique = ids.includes(demande) ? demande : admin ? 'agence' : 'compte';
  const nom = groupes.flatMap(([, l]) => l).find(([id]) => id === rubrique)[1];

  const talons = (
    <>
      <TalonsTete titre={admin ? 'Paramètres' : 'Mon compte'} sous={admin ? 'Réglages de l\'agence et de ce PC' : `${user.nom}, agent`} />
      <Talons label="Rubriques">
        {groupes.flatMap(([g, l]) => [
          groupes.length > 1 ? <TalonGroupe key={`g${g}`}>{g}</TalonGroupe> : null,
          ...l.map(([id, n, s]) => <Talon key={id} dataId={id} titre={n} sous={s} actif={id === rubrique} onClick={() => go(`parametres/${id}`)} />),
        ])}
      </Talons>
    </>
  );
  const cadre = { ecran: 'parametres', talons, cle: rubrique, ligne: ['PARAMETRES', plat(nom)] };

  if (rubrique === 'agence') return <Agence cadre={cadre} />;
  if (rubrique === 'equipe') return <Equipe cadre={cadre} compteId={detail} />;
  if (rubrique === 'statuts') return <Statuts cadre={cadre} />;
  if (rubrique === 'messages') return <Messages cadre={cadre} />;
  if (rubrique === 'postes') return <Postes cadre={cadre} admin />;
  if (rubrique === 'poste') return <Postes cadre={cadre} />;
  if (rubrique === 'sauvegardes') return <Sauvegardes cadre={cadre} />;
  if (rubrique === 'journal') return <Journal cadre={cadre} />;
  return <MonCompte cadre={cadre} />;
}

/* ---------------------------------------------------------------- Agence */
function Agence({ cadre }) {
  const { data, saveSettings } = useData();
  const run = useAction();
  const [f, setF] = useState(() => ({ ...data.settings.agence }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const change = Object.keys(f).some((k) => (f[k] || '') !== (data.settings.agence[k] || ''));
  const gauche = (
    <>
      <TitrePage sous="Elles apparaissent en tête des reçus, des devis et des clôtures de caisse.">Agence</TitrePage>
      <form className="grille-2 pa-form" onSubmit={(e) => { e.preventDefault(); run(() => saveSettings({ agence: f }), 'Informations enregistrées'); }}>
        <Field label="Nom de l'agence" className="sur-tout"><input value={f.nom || ''} onChange={set('nom')} /></Field>
        <Field label="Téléphone"><input value={f.telephone || ''} onChange={set('telephone')} placeholder="034 xx xx xx" /></Field>
        <Field label="Email"><input value={f.email || ''} onChange={set('email')} placeholder="contact@agence.dz" /></Field>
        <Field label="Adresse" className="sur-tout"><input value={f.adresse || ''} onChange={set('adresse')} placeholder="Rue, quartier, Béjaïa" /></Field>
        <Field label="RC" hint="Registre du commerce"><input value={f.rc || ''} onChange={set('rc')} placeholder="06/00-…" /></Field>
        <Field label="NIF" hint="Numéro d'identification fiscale"><input value={f.nif || ''} onChange={set('nif')} placeholder="15 chiffres" /></Field>
        <div className="actions sur-tout">
          <button type="submit" className="bouton plein" disabled={!change}>Enregistrer</button>
          {change && <button type="button" className="bouton" onClick={() => setF({ ...data.settings.agence })}>Annuler les changements</button>}
        </div>
      </form>
    </>
  );
  const droite = (
    <>
      <h2 className="titre-page">Aperçu</h2>
      <p className="second">L'en-tête d'un reçu, tel que le client le verra.</p>
      <div className="pa-entete">
        <p className="pa-entete-nom">{f.nom || 'Nom de l\'agence'}</p>
        {f.adresse && <p>{f.adresse}</p>}
        {(f.telephone || f.email) && <p>{[f.telephone && `Tél. ${f.telephone}`, f.email].filter(Boolean).join(' · ')}</p>}
        {(f.rc || f.nif) && <p className="second">{[f.rc && `RC ${f.rc}`, f.nif && `NIF ${f.nif}`].filter(Boolean).join(' · ')}</p>}
        <p className="pa-entete-titre">REÇU DE PAIEMENT</p>
      </div>
      {!f.telephone && <Alerte ton="ambre">Sans téléphone, le client ne sait pas comment rappeler l'agence. Ajoutez-le.</Alerte>}
    </>
  );
  return <Document {...cadre} gauche={gauche} droite={droite} />;
}

/* ---------------------------------------------------------------- Équipe */
function Equipe({ cadre, compteId }) {
  const { data, user: moi, update, remove } = useData();
  const run = useAction();
  const [fenetre, setFenetre] = useState(null);
  const compte = data.users.find((u) => u.id === compteId) || data.users.find((u) => u.id === moi.id) || data.users[0];
  const clientsDe = (id) => data.clients.filter((c) => c.ownerId === id).length;
  const catalogueDe = (u) => ((u.catalogue || u.id) === u.id ? 'Son propre catalogue' : `Services de ${userName(data, u.catalogue) || '?'}`);
  const fermer = () => setFenetre(null);

  const gauche = (
    <>
      <TitrePage sous="Chaque agent ne voit que ses clients. L'administrateur voit tout."
        action={<button type="button" className="lien" onClick={() => setFenetre({ type: 'compte' })}>Ajouter un collègue</button>}>Équipe</TitrePage>
      <table className="table lignes pa-equipe">
        <thead><tr><th>Compte</th><th>Rôle</th><th>Clients</th></tr></thead>
        <tbody>
          {data.users.map((u) => (
            <tr key={u.id} data-id={u.id} aria-current={u.id === compte?.id ? 'true' : undefined} onClick={() => go(`parametres/equipe/${u.id}`)}>
              <td><span className="pa-qui"><Sceau userId={u.id} taille={34} /><span><b>{u.nom}{u.id === moi.id && ' (moi)'}</b><small>{catalogueDe(u)}</small></span></span></td>
              <td>{u.actif === false ? <Statut ton="eteint" vide>Désactivé</Statut> : u.role === 'admin' ? 'Administrateur' : 'Agent'}</td>
              <td>{clientsDe(u.id)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );

  const soi = compte?.id === moi.id;
  const droite = compte && (
    <>
      <header className="pa-compte">
        <Sceau userId={compte.id} taille={64} />
        <div>
          <h2 className="titre-page">{compte.nom}</h2>
          <Statut ton={compte.actif === false ? '' : 'vert'} vide={compte.actif === false}>{compte.actif === false ? 'Désactivé' : compte.role === 'admin' ? 'Administrateur' : 'Agent'}</Statut>
        </div>
      </header>
      <Fiche lignes={[
        ['Voit', compte.role === 'admin' ? 'Tous les clients, tous les chiffres et les réglages' : 'Ses propres clients et ses chiffres'],
        ['Services vendus', catalogueDe(compte)],
        ['Clients', pluriel(clientsDe(compte.id), 'client')],
        ['Ajouté le', compte.createdAt ? fmtDate(compte.createdAt) : null],
      ]} />
      <div className="actions" style={{ marginTop: 18 }}>
        <button type="button" className="bouton plein" onClick={() => setFenetre({ type: 'compte', compte })}>Modifier ou changer le code PIN</button>
        {!soi && <button type="button" className="bouton" onClick={() => run(() => update('users', compte.id, { actif: compte.actif === false }), compte.actif === false ? 'Compte réactivé' : 'Compte désactivé')}>{compte.actif === false ? 'Réactiver' : 'Désactiver'}</button>}
        {!soi && <Menu className="bouton-icone" label={`Actions sur ${compte.nom}`} bouton={<MoreHorizontal {...ICON} />} items={[{ nom: 'Supprimer le compte', danger: true, onClick: () => setFenetre({ type: 'supprimer', compte }) }]} />}
      </div>
      <p className="second pa-note">{soi ? 'C\'est votre compte : vous ne pouvez ni le désactiver ni retirer vos droits d\'administrateur.' : 'Un compte désactivé ne peut plus se connecter. Ses clients et ses versements restent.'}</p>
    </>
  );
  return (
    <>
      <Document {...cadre} cle={`equipe${compte?.id || ''}`} gauche={gauche} droite={droite} ligne={['PARAMETRES', 'EQUIPE', plat(compte?.nom || '')]} />
      {fenetre?.type === 'compte' && <CompteForm compte={fenetre.compte} onClose={(r) => { fermer(); if (r?.id && !fenetre.compte) go(`parametres/equipe/${r.id}`); }} />}
      {fenetre?.type === 'supprimer' && <Confirm title={`Supprimer le compte de ${fenetre.compte.nom} ?`} text="Ses actions restent visibles dans le journal. Pour garder le compte sans qu'il puisse se connecter, désactivez-le plutôt."
        onClose={fermer} onConfirm={async () => { const r = await run(() => remove('users', fenetre.compte.id), 'Compte supprimé'); if (r) go('parametres/equipe'); return r; }} />}
    </>
  );
}

function CompteForm({ compte, onClose }) {
  const { data, create, update, user: moi } = useData();
  const run = useAction();
  const [nom, setNom] = useState(compte?.nom || '');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState(compte?.role || 'agent');
  const [catalogue, setCatalogue] = useState(compte ? ((compte.catalogue || compte.id) === compte.id ? 'self' : compte.catalogue) : 'self');
  const [occupe, setOccupe] = useState(false);
  const proprietaires = data.users.filter((u) => (u.catalogue || u.id) === u.id && u.id !== compte?.id);
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!nom.trim()) return run(async () => { throw new Error('Donnez le prénom du collègue.'); });
    if ((!compte || pin) && !/^\d{4,8}$/.test(pin)) return run(async () => { throw new Error('Le code PIN doit contenir de 4 à 8 chiffres.'); });
    const cat = catalogue === 'self' ? (compte?.id || '') : catalogue;
    const corps = compte ? { nom: nom.trim(), role, catalogue: cat || compte.id, ...(pin ? { pin } : {}) } : { nom: nom.trim(), pin, role, catalogue: cat };
    setOccupe(true);
    const r = await run(() => (compte ? update('users', compte.id, corps) : create('users', corps)), compte ? 'Compte modifié' : 'Collègue ajouté');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal title={compte ? `Modifier ${compte.nom}` : 'Ajouter un collègue'} subtitle={compte ? undefined : 'Communiquez-lui son code PIN : il pourra le changer dans « Mon compte ».'} onClose={() => onClose()}
      footer={<><button type="button" className="bouton" onClick={() => onClose()}>Annuler</button><button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{compte ? 'Enregistrer' : 'Ajouter'}</button></>}>
      <form className="grille-2" onSubmit={enregistrer}>
        <Field label="Prénom"><input data-autofocus value={nom} onChange={(e) => setNom(e.target.value)} /></Field>
        <Field label={compte ? 'Nouveau code PIN' : 'Code PIN'} hint={compte ? 'Laissez vide pour garder le code actuel.' : '4 à 8 chiffres.'}>
          <input className="nombre" type="password" autoComplete="new-password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />
        </Field>
        <Field label="Rôle" hint={role === 'admin' ? 'Voit tous les clients, tous les chiffres et les réglages.' : 'Ne voit que ses propres clients et ses chiffres.'}>
          <select value={role} onChange={(e) => setRole(e.target.value)} disabled={compte?.id === moi.id}>
            <option value="agent">Agent</option>
            <option value="admin">Administrateur</option>
          </select>
        </Field>
        <Field label="Services vendus" hint="Son propre catalogue, ou celui d'un autre compte.">
          <select value={catalogue} onChange={(e) => setCatalogue(e.target.value)}>
            <option value="self">Son propre catalogue</option>
            {proprietaires.map((u) => <option key={u.id} value={u.id}>{u.id === moi.id ? 'Mes services' : `Services de ${u.nom}`}</option>)}
          </select>
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------------- Statuts et alertes */
function Statuts({ cadre }) {
  const { data, user, saveSettings } = useData();
  const run = useAction();
  const proprietaires = data.users.filter((u) => (u.catalogue || u.id) === u.id);
  const listeDe = (id) => data.settings.statutsParCatalogue?.[id] || data.settings.statuts || [];
  const [cat, setCat] = useState(user.catalogue || user.id);
  const [liste, setListe] = useState(() => listeDe(user.catalogue || user.id));
  const [delai, setDelai] = useState(String(data.settings.delaiRelance ?? 15));
  const [alertes, setAlertes] = useState((data.settings.alertesHeures || [48, 24, 3]).join(', '));
  const changeListe = liste.join('\n') !== listeDe(cat).join('\n');
  const bouger = (i, d) => setListe((l) => { const c = l.slice(); [c[i], c[i + d]] = [c[i + d], c[i]]; return c; });
  const nomCat = (id) => (id === user.id ? 'Mes statuts' : `Statuts de ${userName(data, id)}`);
  const choisir = (id) => { setCat(id); setListe(listeDe(id)); };
  const utilises = useMemo(() => data.procedures.reduce((m, p) => { m[p.statut] = (m[p.statut] || 0) + 1; return m; }, {}), [data.procedures]);

  const gauche = (
    <>
      <TitrePage sous="Le premier statut est donné aux nouvelles procédures. « Annulé » et « Documents manquants » servent aux calculs : ils ne se renomment pas."
        action={proprietaires.length > 1 ? <Menu className="bouton" label="Choisir le catalogue" bouton={<>{nomCat(cat)}</>} items={proprietaires.map((u) => ({ nom: nomCat(u.id), actif: u.id === cat, onClick: () => choisir(u.id) }))} /> : null}>Statuts</TitrePage>
      <ol className="pa-statuts">
        {liste.map((s, i) => {
          const protege = PROTEGES.includes(s);
          return (
            <li key={i}>
              <span className="pa-num">{i + 1}</span>
              <input className="compte pa-statut" value={s} readOnly={protege} aria-label={`Statut ${i + 1}`} title={protege ? 'Ce statut sert aux calculs : il ne peut pas être renommé.' : undefined}
                onChange={(e) => setListe((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
              <span className="second pa-util">{utilises[s] ? pluriel(utilises[s], 'dossier') : ''}</span>
              <span className="pa-outils">
                <button type="button" className="bouton-icone" disabled={i === 0} aria-label={`Monter ${s}`} title="Monter" onClick={() => bouger(i, -1)}><ArrowUp {...ICON} /></button>
                <button type="button" className="bouton-icone" disabled={i === liste.length - 1} aria-label={`Descendre ${s}`} title="Descendre" onClick={() => bouger(i, 1)}><ArrowDown {...ICON} /></button>
                <button type="button" className="bouton-icone danger" disabled={protege} aria-label={`Retirer ${s}`} title={protege ? 'Ce statut sert aux calculs' : 'Retirer'} onClick={() => setListe((l) => l.filter((_, j) => j !== i))}><Trash2 {...ICON} /></button>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="actions" style={{ marginTop: 14 }}>
        <button type="button" className="bouton" onClick={() => setListe((l) => [...l, ''])}><Plus {...ICON} />Ajouter un statut</button>
        {changeListe && <button type="button" className="bouton plein" onClick={() => run(() => saveSettings({ statutsParCatalogue: { [cat]: liste } }), 'Statuts enregistrés')}>Enregistrer les statuts</button>}
        {changeListe && <button type="button" className="lien" onClick={() => setListe(listeDe(cat))}>Annuler</button>}
      </div>
      <p className="second pa-note">Un statut retiré reste sur les dossiers qui l'ont déjà.</p>
    </>
  );
  const droite = (
    <>
      <h2 className="titre-page">Relances et alertes</h2>
      <form className="pile pa-form" onSubmit={(e) => { e.preventDefault(); run(() => saveSettings({ delaiRelance: delai, alertesHeures: alertes.split(/[^0-9]+/).filter(Boolean).map(Number) }), 'Réglages enregistrés'); }}>
        <Field label="Relancer un client sans versement depuis" hint="Après ce nombre de jours, il apparaît dans « Ma journée » à relancer.">
          <span className="pa-unite"><input className="nombre" type="number" min="1" value={delai} onChange={(e) => setDelai(e.target.value)} /><span>jours</span></span>
        </Field>
        <Field label="Alertes avant une date limite d'annulation" hint="Nombre d'heures avant la limite, séparés par des virgules. Exemple : 48, 24, 3.">
          <span className="pa-unite"><input className="nombre" value={alertes} onChange={(e) => setAlertes(e.target.value)} /><span>heures avant</span></span>
        </Field>
        <div className="actions"><button type="submit" className="bouton plein">Enregistrer</button></div>
      </form>
    </>
  );
  return <Document {...cadre} cle={`statuts${cat}`} gauche={gauche} droite={droite} />;
}

/* ---------------------------------------------------------------- Messages WhatsApp */
// Exemple fictif pour l'aperçu.
const VARIABLES = [
  ['{prenom}', 'prénom du client', 'Amel'], ['{nom}', 'nom', 'HAMDI'], ['{reste}', 'reste à payer', '45 000 DA'], ['{service}', 'procédure en cours', 'Visa France'],
  ['{date_rdv}', 'prochain rendez-vous', '12/01/2027'], ['{documents}', 'documents manquants', 'Relevé bancaire, Photo'], ['{expiration_passeport}', 'expiration du passeport', '03/05/2027'],
  ['{offre}', 'offre (liste d\'attente)', 'Omra de printemps'], ['{periode}', 'période de l\'offre', 'avril'], ['{prix_offre}', 'prix de l\'offre', '320 000 DA'],
  ['{agence}', 'nom de l\'agence', null], ['{telephone_agence}', 'téléphone de l\'agence', null],
];
function Messages({ cadre }) {
  const { data, saveSettings } = useData();
  const run = useAction();
  const depart = (data.settings.modeles || []).map((m) => ({ ...m }));
  const [liste, setListe] = useState(depart);
  const [ouvert, setOuvert] = useState(0);
  const change = JSON.stringify(liste) !== JSON.stringify(depart);
  const setItem = (i, k, v) => setListe((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const bouger = (i, d) => { setListe((l) => { const c = l.slice(); [c[i], c[i + d]] = [c[i + d], c[i]]; return c; }); setOuvert(i + d); };
  const exemple = Object.fromEntries(VARIABLES.map(([v, , ex]) => [v.slice(1, -1), ex]));
  exemple.agence = data.settings.agence?.nom || 'Deniz Voyages';
  exemple.telephone_agence = data.settings.agence?.telephone || '';
  const m = liste[ouvert];
  const apercu = m ? String(m.texte || '').replace(/\{(\w+)\}/g, (x, k) => (k in exemple ? exemple[k] : x)) : '';

  const gauche = (
    <>
      <TitrePage sous="Proposés en un clic sur le dossier d'un client et dans la liste d'attente."
        action={<button type="button" className="lien" onClick={() => { setListe((l) => [...l, { id: '', titre: 'Nouveau message', texte: 'Bonjour {prenom}, ici {agence}. ' }]); setOuvert(liste.length); }}>Nouveau message</button>}>Messages WhatsApp</TitrePage>
      {!liste.length ? <p className="second pa-note">Aucun message. Ajoutez-en un.</p> : (
        <ol className="pa-messages">
          {liste.map((x, i) => (
            <li key={`${x.id}${i}`} aria-current={i === ouvert ? 'true' : undefined}>
              {i === ouvert ? (
                <div className="pile">
                  <Field label="Titre"><input value={x.titre} onChange={(e) => setItem(i, 'titre', e.target.value)} /></Field>
                  <Field label="Texte"><textarea rows={5} value={x.texte} onChange={(e) => setItem(i, 'texte', e.target.value)} /></Field>
                  <div className="actions">
                    <button type="button" className="bouton-icone" disabled={i === 0} aria-label="Monter ce message" title="Monter" onClick={() => bouger(i, -1)}><ArrowUp {...ICON} /></button>
                    <button type="button" className="bouton-icone" disabled={i === liste.length - 1} aria-label="Descendre ce message" title="Descendre" onClick={() => bouger(i, 1)}><ArrowDown {...ICON} /></button>
                    <button type="button" className="bouton petit danger" onClick={() => { setListe((l) => l.filter((_, j) => j !== i)); setOuvert(Math.max(0, i - 1)); }}><Trash2 {...ICON} size={16} />Retirer</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="pa-message" onClick={() => setOuvert(i)}><b>{x.titre || 'Sans titre'}</b><span className="second">{x.texte}</span></button>
              )}
            </li>
          ))}
        </ol>
      )}
      {change && (
        <div className="actions" style={{ marginTop: 16 }}>
          <button type="button" className="bouton plein" onClick={() => run(() => saveSettings({ modeles: liste }), 'Messages enregistrés')}>Enregistrer les messages</button>
          <button type="button" className="bouton" onClick={() => { setListe(depart); setOuvert(0); }}>Annuler les changements</button>
        </div>
      )}
    </>
  );
  const droite = (
    <>
      <h2 className="titre-page">Aperçu</h2>
      {m ? <div className="pa-bulle"><p>{apercu}</p><small>Avec un client d'exemple</small></div> : <p className="second">Choisissez un message pour le voir avec un client d'exemple.</p>}
      <Section titre="Mots remplacés" sous="Tapez-les tels quels">
        <dl className="pa-variables">{VARIABLES.map(([v, l]) => [<dt key={v}><code>{v}</code></dt>, <dd key={`${v}d`}>{l}</dd>])}</dl>
      </Section>
    </>
  );
  return <Document {...cadre} gauche={gauche} droite={droite} />;
}

/* ---------------------------------------------------------------- Postes et mise à jour */
function Postes({ cadre, admin }) {
  const [info, setInfo] = useState(null);
  const [mode, setMode] = useState(null);
  const [version, setVersion] = useState('');
  const [reset, setReset] = useState(false);
  useEffect(() => {
    if (admin) get('server-info').then(setInfo).catch(() => {});
    window.deniz?.mode?.().then(setMode).catch(() => {});
    window.deniz?.version?.().then(setVersion).catch(() => {});
  }, [admin]);
  const v = version || info?.version || '';
  const gauche = (
    <>
      <TitrePage sous={admin ? 'Les autres PC de l\'agence se relient à ce PC principal.' : 'Ce PC et la version de l\'application.'}>{admin ? 'Postes' : 'Ce poste'}</TitrePage>
      {admin && (mode === 'client' ? (
        <p className="pa-note">Ce poste est relié au PC principal <b>{info?.hostname}</b>.</p>
      ) : (
        <Section titre="Relier un autre PC">
          <p>Sur l'autre PC, ouvrez l'application, choisissez « Se connecter au PC principal », puis tapez cette adresse :</p>
          <p className="pa-ip">{info?.addresses?.length ? info.addresses.join('  ou  ') : '…'}</p>
          <p className="second">Nom de ce PC : {info?.hostname || '…'}. Il doit rester allumé, avec l'application ouverte, pendant que les autres travaillent.</p>
        </Section>
      ))}
      <Section titre="Ce PC">
        <Fiche lignes={[
          ['Rôle', mode === 'server' ? 'PC principal (garde les données)' : mode === 'client' ? 'Relié au PC principal' : window.deniz ? null : 'Navigateur'],
          ['Version', v || null],
        ]} />
        {window.deniz?.resetConfig && <div className="actions" style={{ marginTop: 14 }}><button type="button" className="bouton" onClick={() => setReset(true)}>Changer la configuration de ce poste</button></div>}
      </Section>
    </>
  );
  return (
    <>
      <Document {...cadre} gauche={gauche} droite={<MiseAJour mode={mode} admin={admin} />} />
      {reset && <Confirm title="Changer la configuration de ce poste ?" danger={false} confirmLabel="Continuer"
        text="L'application revient à l'écran de choix « PC principal » ou « Se connecter au PC principal ». Les données ne sont pas effacées."
        onClose={() => setReset(false)} onConfirm={() => window.deniz.resetConfig()} />}
    </>
  );
}

function MiseAJour({ mode, admin }) {
  const run = useAction();
  const [etat, setEtat] = useState(null);
  const [pourPostes, setPourPostes] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [progres, setProgres] = useState(null);
  const bureau = !!window.deniz?.majVerifier;
  const verifier = async () => {
    setOccupe(true);
    try { setEtat(await window.deniz.majVerifier()); } catch (e) { setEtat({ ok: false, error: e.message }); }
    setOccupe(false);
  };
  useEffect(() => { if (bureau) verifier(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (admin) get('mise-a-jour').then(setPourPostes).catch(() => setPourPostes(null)); }, [admin]);
  useEffect(() => window.deniz?.onMajProgres?.((p) => setProgres(p)), []);
  const installer = async () => {
    setOccupe(true);
    const r = await window.deniz.majInstaller();
    setOccupe(false);
    if (r && r.ok === false && !r.annule) run(async () => { throw new Error(r.error || 'La mise à jour n\'a pas pu se faire.'); });
    setProgres(null);
  };
  return (
    <>
      <h2 className="titre-page">Mise à jour</h2>
      {!bureau ? (
        <p className="second">La mise à jour se fait depuis l'application installée sur le PC, pas depuis un navigateur.</p>
      ) : !etat ? <p className="second">Vérification…</p> : etat.ok === false ? (
        <Alerte ton="ambre" action={<button type="button" className="bouton" disabled={occupe} onClick={verifier}>Réessayer</button>}>{etat.error}</Alerte>
      ) : etat.principal ? (
        <p>{etat.message || 'Ce PC est le PC principal : installez la nouvelle version directement ici, avec l\'installateur.'}</p>
      ) : (
        <>
          <Fiche lignes={[['Version de ce poste', etat.actuelle], ['Version du PC principal', etat.version]]} />
          {etat.disponible ? (
            <div className="pile" style={{ marginTop: 14 }}>
              <Alerte ton="info">La version {etat.version} est prête sur le PC principal{etat.taille ? ` (${octets(etat.taille)})` : ''}.</Alerte>
              {progres && <p className="second">{progres.etape || 'Téléchargement'}{progres.pourcent != null ? ` : ${Math.round(progres.pourcent)} %` : ''}</p>}
              <div className="actions"><button type="button" className="bouton plein" disabled={occupe} onClick={installer}>Installer la version {etat.version}</button></div>
              <p className="second">L'application se ferme, puis Windows demande l'autorisation d'installer. Les données ne bougent pas : elles sont sur le PC principal.</p>
            </div>
          ) : (
            <p style={{ marginTop: 14 }}>{etat.message || 'Ce poste est à jour.'}</p>
          )}
          <div className="actions" style={{ marginTop: 12 }}><button type="button" className="lien" disabled={occupe} onClick={verifier}>Vérifier de nouveau</button></div>
        </>
      )}
      {admin && mode !== 'client' && pourPostes && (
        <Section titre="Pour les autres postes">
          {pourPostes.disponible
            ? <p>L'installateur de la version {pourPostes.version} est sur ce PC ({octets(pourPostes.taille)}). Chaque poste peut l'installer depuis « Ce poste », sans clé USB.</p>
            : <p className="second">Aucun installateur n'est rangé sur ce PC pour l'instant : les postes ne peuvent pas se mettre à jour d'ici. Installez la nouvelle version sur ce PC avec l'installateur, il s'y range tout seul.</p>}
        </Section>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Sauvegardes */
function Sauvegardes({ cadre }) {
  const { data, saveSettings, reload } = useData();
  const run = useAction();
  const [info, setInfo] = useState(null);
  const [liste, setListe] = useState(null);
  const [mode, setMode] = useState(null);
  const [dir, setDir] = useState(data.settings.backupDir || '');
  const [garder, setGarder] = useState(String(data.settings.backupKeep || 30));
  const [fenetre, setFenetre] = useState(null);
  const [occupe, setOccupe] = useState('');
  const charger = () => {
    get('server-info').then(setInfo).catch(() => {});
    get('sauvegardes').then(setListe).catch(() => setListe([]));
  };
  useEffect(() => { charger(); window.deniz?.mode?.().then(setMode).catch(() => {}); }, []);
  const faire = async (cle, fn, ok) => { setOccupe(cle); const r = await run(fn, ok); setOccupe(''); if (r) charger(); return r; };
  const cle = info?.cleUsb;
  const derniere = info?.backups?.[0]?.replace('sauvegarde-', '').replace('.json', '').split('-').reverse().join('/');

  const gauche = (
    <>
      <TitrePage sous="Le PC principal copie toutes les données une fois par jour, scans et pièces compris.">Sauvegardes</TitrePage>
      <Fiche lignes={[
        ['Dernière sauvegarde', derniere ? `${derniere}, ${pluriel(info.backups.length, 'gardée', 'gardées')}` : info ? 'Aucune pour l\'instant' : '…'],
        ['Dossier', info?.backupDir],
      ]} />
      <div className="actions" style={{ marginTop: 14 }}>
        <button type="button" className="bouton plein" disabled={occupe === 'backup'} onClick={() => faire('backup', () => post('backup'), 'Sauvegarde faite')}><HardDriveDownload {...ICON} />Sauvegarder maintenant</button>
        {mode === 'server' && window.deniz?.openPath && info?.backupDir && <button type="button" className="bouton" onClick={() => window.deniz.openPath(info.backupDir)}><FolderOpen {...ICON} />Ouvrir le dossier</button>}
        <a className="bouton" href={exportUrl()} download><Download {...ICON} />Exporter tout en Excel</a>
      </div>

      <Section titre="Clé USB">
        {!cle?.configuree ? (
          <>
            <p>Une clé USB branchée sur le PC principal reçoit une copie chaque jour. Si le PC tombe en panne, les données sont sur la clé.</p>
            <div className="actions" style={{ marginTop: 12 }}><button type="button" className="bouton" onClick={() => setFenetre({ type: 'cle' })}><Usb {...ICON} />Choisir une clé USB</button></div>
          </>
        ) : (
          <>
            <Fiche lignes={[
              ['Clé', cle.branchee ? 'Branchée' : 'Pas branchée en ce moment'],
              ['Dernière copie', cle.derniere ? `${fmtDateTime(cle.derniere)}${cle.joursDepuis ? `, il y a ${pluriel(cle.joursDepuis, 'jour')}` : ''}` : 'Jamais'],
            ]} />
            {(cle.joursDepuis == null || cle.joursDepuis >= 7) && <Alerte ton="ambre">{cle.derniere ? `Pas de copie sur la clé depuis ${pluriel(cle.joursDepuis, 'jour')}.` : 'Rien n\'est encore copié sur la clé.'} Branchez-la sur le PC principal : la copie se fait toute seule.</Alerte>}
            <div className="actions" style={{ marginTop: 12 }}>
              <button type="button" className="bouton" disabled={!cle.branchee || occupe === 'copie'} onClick={() => faire('copie', () => post('cle-usb/copier'), 'Copie faite sur la clé USB')}>Copier maintenant</button>
              <Menu className="bouton-icone" label="Actions sur la clé USB" bouton={<MoreHorizontal {...ICON} />} items={[
                { nom: 'Choisir une autre clé', onClick: () => setFenetre({ type: 'cle' }) },
                { nom: 'Oublier cette clé', danger: true, onClick: () => setFenetre({ type: 'oublier' }) },
              ]} />
            </div>
          </>
        )}
      </Section>

      <Section titre="Réglages">
        <form className="grille-2 pa-form" onSubmit={(e) => { e.preventDefault(); faire('reglages', () => saveSettings({ backupDir: dir, backupKeep: garder }), 'Réglages enregistrés'); }}>
          <Field label="Dossier des sauvegardes (sur le PC principal)" hint="Laissez vide pour le dossier par défaut. Un dossier OneDrive ou Google Drive convient aussi." className="sur-tout">
            <input value={dir} onChange={(e) => setDir(e.target.value)} placeholder={info?.backupDir} />
          </Field>
          <Field label="Jours gardés"><input className="nombre" type="number" min="1" value={garder} onChange={(e) => setGarder(e.target.value)} /></Field>
          <div className="actions sur-tout"><button type="submit" className="bouton" disabled={occupe === 'reglages'}>Enregistrer les réglages</button></div>
        </form>
        {info?.dataFile && <p className="second pa-note">Fichier de données : {info.dataFile}</p>}
      </Section>
    </>
  );

  const droite = (
    <>
      <h2 className="titre-page">Revenir en arrière</h2>
      <p className="second">Remplace toutes les données par celles d'une sauvegarde. L'état actuel est d'abord copié à part : on peut annuler en restaurant cette copie.</p>
      {liste === null ? <p className="second" style={{ marginTop: 14 }}>Chargement…</p> : !liste.length ? <p className="pa-note">Aucune sauvegarde trouvée pour l'instant.</p> : (
        <table className="table pa-restaurer">
          <thead><tr><th>Sauvegarde</th><th>Clients</th><th>Versements</th><th><span className="pa-cache">Action</span></th></tr></thead>
          <tbody>
            {liste.slice(0, 40).map((s) => (
              <tr key={`${s.source}${s.fichier}`}>
                <td>{fmtDateTime(s.date)}<small>{s.source === 'cle' ? 'Sur la clé USB' : 'Sur ce PC'} · {octets(s.taille)}{s.lisible === false ? ' · illisible' : ''}</small></td>
                <td>{s.lisible === false ? '—' : s.clients}</td>
                <td>{s.lisible === false ? '—' : s.versements}</td>
                <td><button type="button" className="lien" disabled={s.lisible === false} onClick={() => setFenetre({ type: 'restaurer', s })}>Restaurer</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );

  const fermer = () => setFenetre(null);
  return (
    <>
      <Document {...cadre} gauche={gauche} droite={droite} />
      {fenetre?.type === 'cle' && <ChoixCle onClose={(r) => { fermer(); if (r) charger(); }} />}
      {fenetre?.type === 'oublier' && <Confirm title="Oublier cette clé USB ?" confirmLabel="Oublier la clé" text="Plus rien ne sera copié dessus. Les sauvegardes déjà copiées restent sur la clé."
        onClose={fermer} onConfirm={() => faire('oubli', () => del('cle-usb'), 'Clé USB oubliée')} />}
      {fenetre?.type === 'restaurer' && <Restaurer s={fenetre.s} onClose={fermer} onFait={() => { fermer(); reload(); charger(); }} />}
    </>
  );
}

function ChoixCle({ onClose }) {
  const run = useAction();
  const [disques, setDisques] = useState(null);
  const [choix, setChoix] = useState('');
  const [occupe, setOccupe] = useState(false);
  const charger = () => { setDisques(null); get('disques').then((d) => { setDisques(d); setChoix((c) => c || d.find((x) => x.configuree || x.sauvegardePresente)?.lecteur || d[0]?.lecteur || ''); }).catch(() => setDisques([])); };
  useEffect(charger, []);
  const valider = async () => {
    setOccupe(true);
    const r = await run(() => post('cle-usb', { lecteur: choix }), 'Clé USB choisie, première copie faite');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal title="Choisir la clé USB de sauvegarde" subtitle="Branchez la clé sur le PC principal, puis choisissez-la. Un dossier « Deniz Voyages Sauvegarde » y sera créé." onClose={() => onClose()}
      footer={<><button type="button" className="bouton a-gauche" onClick={charger}>Actualiser la liste</button><button type="button" className="bouton" onClick={() => onClose()}>Annuler</button><button type="button" className="bouton plein" disabled={!choix || occupe} onClick={valider}>Choisir et copier</button></>}>
      {disques === null ? <p className="second">Recherche des lecteurs…</p> : !disques.length ? <p>Aucune clé trouvée sur le PC principal. Branchez-la, puis actualisez la liste.</p> : (
        <fieldset className="pa-disques">
          <legend className="second">Lecteurs du PC principal</legend>
          {disques.map((d) => (
            <label key={d.lecteur} className="case"><input type="radio" name="lecteur" checked={choix === d.lecteur} onChange={() => setChoix(d.lecteur)} />
              <span><b>{d.lecteur}</b> {d.total ? `${octets(d.libre)} libres sur ${octets(d.total)}` : ''}{d.configuree ? ', clé actuelle' : d.sauvegardePresente ? ', contient déjà des sauvegardes' : ''}</span></label>
          ))}
        </fieldset>
      )}
    </Modal>
  );
}

function Restaurer({ s, onClose, onFait }) {
  const run = useAction();
  const [pin, setPin] = useState('');
  const [compris, setCompris] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const valider = async (e) => {
    e?.preventDefault();
    if (!compris || !/^\d{4,8}$/.test(pin)) return;
    setOccupe(true);
    const r = await run(() => post('restaurer', { source: s.source, fichier: s.fichier, pin }),
      (x) => `Sauvegarde restaurée. L'état d'avant est gardé dans ${x.copie}.${x.fichiersManquants ? ` ${pluriel(x.fichiersManquants, 'fichier')} de scans ou de pièces introuvable${x.fichiersManquants > 1 ? 's' : ''}.` : ''}`);
    setOccupe(false);
    if (r) onFait(r);
  };
  return (
    <Modal title="Restaurer cette sauvegarde ?" subtitle={`${fmtDateTime(s.date)}, ${s.source === 'cle' ? 'sur la clé USB' : 'sur ce PC'} : ${pluriel(s.clients, 'client')}, ${pluriel(s.versements, 'versement')}.`} onClose={onClose}
      footer={<><button type="button" className="bouton" onClick={onClose}>Annuler</button><button type="button" className="bouton plein danger" disabled={!compris || !/^\d{4,8}$/.test(pin) || occupe} onClick={valider}>Restaurer</button></>}>
      <form className="pile" onSubmit={valider}>
        <p>Tout ce qui a été saisi depuis cette date disparaît des écrans, sur tous les postes. Les numéros de client et de reçu ne reculent pas.</p>
        <Case checked={compris} onChange={setCompris}>J'ai compris : l'état actuel est copié à part avant la restauration.</Case>
        <Field label="Votre code PIN" hint="Celui de l'administrateur connecté. Après 5 erreurs, la restauration est bloquée un moment.">
          <input className="nombre" type="password" autoComplete="current-password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------------- Journal */
const tonAction = (a) => (/supprim|annul|restaur|oubli/i.test(a) ? 'rouge' : /Versement|Sauvegarde|Copie/i.test(a) ? 'vert' : '');
function Journal({ cadre }) {
  const { data } = useData();
  const [lignes, setLignes] = useState(null);
  const [qui, setQui] = useState('');
  const [q, setQ] = useState('');
  const [sansConnexions, setSansConnexions] = useState(true);
  useEffect(() => { get('journal?limit=2000').then(setLignes).catch(() => setLignes([])); }, [data.rev]);
  const n = normalize(q.trim());
  const liste = (lignes || []).filter((r) => (!qui || r.userNom === qui) && (!sansConnexions || r.action !== 'Connexion') && (!n || normalize(`${r.action} ${r.details} ${r.userNom}`).includes(n)));
  const noms = [...new Set([...data.users.map((u) => u.nom), ...(lignes || []).map((r) => r.userNom).filter(Boolean)])];
  const large = (
    <>
      <TitrePage sous="Qui a fait quoi, et quand. Les 5 000 dernières actions sont gardées.">Journal</TitrePage>
      <div className="pa-filtres">
        <label className="recherche"><Search {...ICON} /><input type="search" placeholder="Chercher un client, une action…" aria-label="Chercher dans le journal" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="champ"><span className="pa-cache">Filtrer par compte</span>
          <select value={qui} onChange={(e) => setQui(e.target.value)}><option value="">Toute l'équipe</option>{noms.map((x) => <option key={x}>{x}</option>)}</select>
        </label>
        <Case checked={sansConnexions} onChange={setSansConnexions}>Masquer les connexions</Case>
      </div>
      {lignes === null ? <p className="second">Chargement…</p> : !liste.length ? <Empty title="Aucune action trouvée" text={n || qui ? 'Essayez une autre recherche.' : undefined} /> : (
        <div className="table-defile">
          <table className="table pa-journal">
            <thead><tr><th>Date</th><th className="g">Compte</th><th className="g">Action</th><th className="g">Détails</th></tr></thead>
            <tbody>
              {liste.slice(0, 400).map((r) => (
                <tr key={r.id}>
                  <td className="pa-date">{fmtDateTime(r.date)}</td>
                  <td className="g">{r.userNom || 'Le PC principal'}</td>
                  <td className="g">{tonAction(r.action) ? <Statut ton={tonAction(r.action)}>{r.action}</Statut> : <span className="pa-action">{r.action}</span>}</td>
                  <td className="texte">{r.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {liste.length > 400 && <p className="second pa-note">Les 400 plus récentes sur {liste.length}. Affinez la recherche pour voir les autres.</p>}
        </div>
      )}
    </>
  );
  return <Document {...cadre} large={large} />;
}

/* ---------------------------------------------------------------- Mon compte */
function MonCompte({ cadre }) {
  const { data, user, update } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!/^\d{4,8}$/.test(pin)) return run(async () => { throw new Error('Le code PIN doit contenir de 4 à 8 chiffres.'); });
    if (pin !== pin2) return run(async () => { throw new Error('Les deux codes PIN ne sont pas identiques.'); });
    const r = await run(() => update('users', user.id, { pin }), 'Code PIN changé');
    if (r) { setPin(''); setPin2(''); }
  };
  const moi = data.users.find((u) => u.id === user.id) || user;
  const gauche = (
    <>
      <header className="pa-compte">
        <Sceau userId={user.id} taille={64} />
        <div><h1 className="titre-page">{user.nom}</h1><p className="second">{admin ? 'Administrateur' : 'Agent'}{moi.createdAt ? `, depuis le ${fmtDate(moi.createdAt)}` : ''}</p></div>
      </header>
      <Section titre="Mon code PIN">
        <form className="grille-2 pa-form" onSubmit={enregistrer}>
          <Field label="Nouveau code PIN" hint="4 à 8 chiffres."><input className="nombre" type="password" autoComplete="new-password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
          <Field label="Confirmez le code PIN"><input className="nombre" type="password" autoComplete="new-password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
          <div className="actions sur-tout"><button type="submit" className="bouton plein" disabled={!pin}>Changer mon code PIN</button></div>
        </form>
      </Section>
    </>
  );
  const droite = (
    <>
      <h2 className="titre-page">Mes données</h2>
      <p>{admin ? 'Le fichier Excel contient tous les clients, procédures, versements et dépenses de l\'agence.' : 'Le fichier Excel contient seulement vos clients, vos procédures et vos versements.'}</p>
      <div className="actions" style={{ marginTop: 14 }}><a className="bouton" href={exportUrl()} download><Download {...ICON} />{admin ? 'Exporter tout en Excel' : 'Exporter mes clients en Excel'}</a></div>
      {!admin && <p className="second pa-note">Version de l'application et mise à jour : rubrique « Ce poste ».</p>}
    </>
  );
  return <Document {...cadre} gauche={gauche} droite={droite} />;
}
