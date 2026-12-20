// Fenêtres de la liste d'attente : une offre (service pas encore disponible), une inscription, la transformation en procédure.
import { useMemo, useState } from 'react';
import { Modal, Field, Choix } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { post } from '../lib/api.js';
import { isAdmin, phoneMatches } from '../lib/calc.js';
import { todayISO, num, fullName, normalize, money } from '../lib/format.js';

const DEVISES = [['DA', 'Dinars (DA)'], ['€', 'Euros (€)']];
const servicesActifs = (data, garder) => data.services.filter((s) => s.actif !== false || s.id === garder).sort((a, b) => `${a.categorie}${a.nom}`.localeCompare(`${b.categorie}${b.nom}`));

export function OffreForm({ offre, onClose }) {
  const { data, create, update } = useData();
  const run = useAction();
  const [avant] = useState(offre);
  const [f, setF] = useState(() => ({ nom: '', description: '', periode: '', dateEstimee: '', serviceId: '', prix: '', devise: 'DA', places: '', ...offre }));
  const [occupe, setOccupe] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const choisirService = (id) => setF((x) => {
    const s = data.services.find((y) => y.id === id);
    return { ...x, serviceId: id, nom: x.nom || s?.nom || '', prix: x.prix || (s && !s.prixLibre ? s.prix : '') || '', devise: x.prix ? x.devise : s?.devise || x.devise };
  });
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!String(f.nom).trim()) return run(async () => { throw new Error('Donnez un nom à l\'offre, par exemple « Omra après le Ramadan ».'); });
    setOccupe(true);
    const corps = { nom: f.nom, description: f.description, periode: f.periode, dateEstimee: f.dateEstimee, serviceId: f.serviceId, prix: f.prix === '' ? '' : num(f.prix), devise: f.devise, places: f.places === '' ? '' : num(f.places) };
    const r = await run(() => (offre ? update('offres', offre.id, corps, avant) : create('offres', corps)), offre ? 'Offre modifiée' : 'Offre ajoutée : inscrivez les personnes intéressées');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal title={offre ? 'Modifier l\'offre' : 'Nouvelle offre en attente'} subtitle="Un voyage ou un service pas encore disponible : on inscrit les intéressés, on les rappelle à l'ouverture." onClose={() => onClose()}
      footer={<>
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{offre ? 'Enregistrer' : 'Ajouter l\'offre'}</button>
      </>}>
      <form onSubmit={enregistrer}>
        <Field label="Service du catalogue" hint="Facultatif. Il donne le nom et le prix de départ.">
          <select value={f.serviceId} onChange={(e) => choisirService(e.target.value)}>
            <option value="">Aucun</option>
            {servicesActifs(data, f.serviceId).map((s) => <option key={s.id} value={s.id}>{s.categorie ? `${s.categorie} : ` : ''}{s.nom}</option>)}
          </select>
        </Field>
        <Field label="Nom de l'offre"><input value={f.nom} onChange={set('nom')} placeholder="Omra après le Ramadan" maxLength={160} data-autofocus /></Field>
        <div className="grille-2">
          <Field label="Quand" hint="En mots, par exemple « après le Ramadan »."><input value={f.periode} onChange={set('periode')} maxLength={120} /></Field>
          <Field label="Date estimée" hint="Facultatif. Ce jour-là, on vous rappelle de vérifier."><input type="date" value={f.dateEstimee} onChange={set('dateEstimee')} /></Field>
          <Field label={`Prix par personne (${f.devise})`} hint="Facultatif."><input inputMode="decimal" value={f.prix} onChange={set('prix')} /></Field>
          <Field label="Places" hint="Facultatif. Au-delà, les inscrits passent en liste de réserve."><input inputMode="numeric" value={f.places} onChange={set('places')} /></Field>
        </div>
        <Choix label="Devise" value={f.devise} onChange={(v) => setF((x) => ({ ...x, devise: v }))} options={DEVISES} />
        <Field label="Description" hint="Facultatif."><textarea value={f.description} onChange={set('description')} maxLength={2000} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

// Inscrire un client existant, ou une personne qui n'est pas encore cliente (nom et téléphone suffisent).
export function InscriptionForm({ offre, inscription, onClose }) {
  const { data, user, create, update } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [avant] = useState(inscription);
  const [f, setF] = useState(() => ({ clientId: '', nom: '', prenom: '', telephone: '', personnes: 1, date: todayISO(), note: '', userId: user.id, ...inscription }));
  const [q, setQ] = useState('');
  const [occupe, setOccupe] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const client = data.clients.find((c) => c.id === f.clientId);
  const trouves = useMemo(() => {
    const t = normalize(q.trim());
    if (t.length < 2) return [];
    return data.clients.filter((c) => !c.archive && (normalize(fullName(c)).includes(t) || phoneMatches(c, q))).slice(0, 5);
  }, [q, data.clients]);
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!f.clientId && (!String(f.nom).trim() || !String(f.telephone).trim())) return run(async () => { throw new Error('Choisissez un client, ou écrivez le nom et le téléphone de la personne.'); });
    if (!(num(f.personnes) >= 1)) return run(async () => { throw new Error('Indiquez combien de personnes voyagent (1 au moins).'); });
    setOccupe(true);
    const corps = { personnes: num(f.personnes), date: f.date, note: f.note, ...(f.clientId ? { clientId: f.clientId, nom: '', prenom: '', telephone: '' } : { clientId: '', nom: String(f.nom).toUpperCase(), prenom: f.prenom, telephone: f.telephone }) };
    if (admin && !f.clientId) corps.userId = f.userId;
    const r = await run(() => (inscription ? update('inscriptions', inscription.id, corps, avant) : create('inscriptions', { ...corps, offreId: offre.id })), inscription ? 'Inscription modifiée' : 'Inscription ajoutée à la fin de la liste');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal title={inscription ? 'Modifier l\'inscription' : 'Inscrire sur la liste'} subtitle={offre.nom} onClose={() => onClose()}
      footer={<>
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{inscription ? 'Enregistrer' : 'Inscrire'}</button>
      </>}>
      <form onSubmit={enregistrer}>
        {client ? (
          <div className="at-choisi">
            <div><b>{fullName(client)}</b><span className="second">{[client.numero, client.telephone].filter(Boolean).join(', ')}</span></div>
            {!inscription?.procedureId && <button type="button" className="lien" onClick={() => setF((x) => ({ ...x, clientId: '' }))}>Changer</button>}
          </div>
        ) : (
          <>
            <Field label="Client déjà inscrit à l'agence" hint="Tapez un nom ou un numéro. Sinon, remplissez la personne ci-dessous.">
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou téléphone" data-autofocus />
            </Field>
            {trouves.length > 0 && (
              <ul className="at-trouves">
                {trouves.map((c) => <li key={c.id}><button type="button" onClick={() => { setF((x) => ({ ...x, clientId: c.id })); setQ(''); }}><b>{fullName(c)}</b><span>{c.telephone}</span></button></li>)}
              </ul>
            )}
            <p className="at-ou second">ou une personne qui n'est pas encore cliente</p>
            <div className="grille-2">
              <Field label="Nom"><input value={f.nom} onChange={set('nom')} maxLength={80} /></Field>
              <Field label="Prénom"><input value={f.prenom} onChange={set('prenom')} maxLength={80} /></Field>
              <Field label="Téléphone"><input type="tel" value={f.telephone} onChange={set('telephone')} maxLength={30} /></Field>
              {admin ? (
                <Field label="Suivi par">
                  <select value={f.userId} onChange={set('userId')}>{data.users.filter((u) => u.actif !== false || u.id === f.userId).map((u) => <option key={u.id} value={u.id}>{u.id === user.id ? `${u.nom} (moi)` : u.nom}</option>)}</select>
                </Field>
              ) : <div />}
            </div>
          </>
        )}
        <div className="grille-2">
          <Field label="Nombre de personnes"><input type="number" min="1" max="99" value={f.personnes} onChange={set('personnes')} /></Field>
          <Field label="Inscrit le" hint="L'ordre d'inscription fait foi."><input type="date" value={f.date} max={todayISO()} onChange={set('date')} /></Field>
        </div>
        <Field label="Note" hint="Facultatif : chambre, préférences, budget…"><textarea value={f.note} onChange={set('note')} maxLength={2000} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

// Créer le client (si besoin) et la procédure en une fois. Le serveur retrouve un client existant avec le même téléphone.
export function ConvertirForm({ inscription, offre, nom, onClose }) {
  const { data, user, envoyer } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const service0 = data.services.find((s) => s.id === offre.serviceId);
  const n = num(inscription.personnes) || 1;
  const unitaire = offre.prix !== '' && offre.prix != null ? num(offre.prix) : service0 && !service0.prixLibre ? num(service0.prix) : '';
  const [f, setF] = useState(() => ({ serviceId: offre.serviceId || '', prix: unitaire === '' ? '' : unitaire * n, devise: offre.prix ? offre.devise : service0?.devise || offre.devise || 'DA', ownerId: inscription.userId || user.id }));
  const [occupe, setOccupe] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const valider = async (e) => {
    e?.preventDefault();
    if (f.prix === '' || !(num(f.prix) >= 0)) return run(async () => { throw new Error(n > 1 ? `Indiquez le prix total pour les ${n} personnes.` : 'Indiquez le prix de la procédure.'); });
    setOccupe(true);
    const r = await run(() => envoyer(() => post(`inscriptions/${inscription.id}/convertir`, { serviceId: f.serviceId, prix: num(f.prix), devise: f.devise, ownerId: f.ownerId })), 'Procédure créée');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal title="Créer la procédure" subtitle={`${nom}, ${n > 1 ? `${n} personnes` : '1 personne'}, ${offre.nom}`} onClose={() => onClose()}
      footer={<>
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={valider}>Créer la procédure</button>
      </>}>
      <form onSubmit={valider}>
        <Field label="Service">
          <select value={f.serviceId} onChange={set('serviceId')}>
            <option value="">Sans service ({offre.nom})</option>
            {servicesActifs(data, f.serviceId).map((s) => <option key={s.id} value={s.id}>{s.categorie ? `${s.categorie} : ` : ''}{s.nom}</option>)}
          </select>
        </Field>
        <Field label={`Prix total (${f.devise})`} className="montant" hint={unitaire !== '' && n > 1 ? `${money(unitaire, f.devise)} par personne, multiplié par ${n}.` : undefined}>
          <input inputMode="decimal" value={f.prix} onChange={set('prix')} data-autofocus="select" />
        </Field>
        <Choix label="Devise" value={f.devise} onChange={(v) => setF((x) => ({ ...x, devise: v }))} options={DEVISES} />
        {admin && !inscription.clientId && (
          <Field label="Dossier suivi par">
            <select value={f.ownerId} onChange={set('ownerId')}>{data.users.filter((u) => u.actif !== false || u.id === f.ownerId).map((u) => <option key={u.id} value={u.id}>{u.id === user.id ? `${u.nom} (moi)` : u.nom}</option>)}</select>
          </Field>
        )}
        <p className="second">{inscription.clientId ? 'La procédure est ajoutée au dossier du client.' : 'Le client est créé avec ce nom et ce téléphone, sauf s\'il existe déjà avec le même numéro.'}</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
