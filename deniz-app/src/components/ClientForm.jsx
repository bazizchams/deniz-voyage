// Fenêtre Nouveau client / Modifier le client. Reprend toute la 1.4 : scan du passeport, doublons, comptes sur les plateformes.
import { useState } from 'react';
import { Plus, Trash2, ScanLine, Eye, EyeOff } from 'lucide-react';
import { Modal, Field, ICON, Case } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { todayISO, fullName } from '../lib/format.js';
import { isAdmin, passportInfo } from '../lib/calc.js';
import { scanPassport, compressScan } from '../lib/passportScan.js';
import { post as apiPost, get as apiGet } from '../lib/api.js';

export const PLATFORMES = ['Campus France', 'Études en France', 'TLScontact', 'VFS Global', 'Capago', 'BLS', 'France Éducation', 'TCF / France Éducation', 'IRCC (Canada)', 'Arrima (Québec)', 'Uni-assist', 'Universitaly'];
export const PAYS = ['France', 'Belgique', 'Allemagne', 'Italie', 'Espagne', 'Suisse', 'Canada', 'Turquie', 'Arabie saoudite', 'Émirats'];

export function ClientForm({ client, initial, onClose, onSaved }) {
  const { data, user, scope, create, update } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [avant] = useState(client);
  const [f, setF] = useState(() => ({
    nom: '', prenom: '', dateNaissance: '', telephone: '', whatsapp: '', email: '', mdpEmail: '', passeport: '', passeportDelivrance: '', passeportExpiration: '',
    nationalite: '', ville: '', niveauEtudes: '', paysVise: '', remarques: '', dateInscription: todayISO(), comptes: [],
    ownerId: admin && scope && scope !== 'all' ? scope : user.id, ...initial, ...client,
  }));
  const [occupe, setOccupe] = useState(false);
  const [erreurs, setErreurs] = useState({});
  const [doublons, setDoublons] = useState([]);
  const [voirMdp, setVoirMdp] = useState(false);
  const [scan, setScan] = useState(null); // { image, etat, erreur, lu, valide }
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); if (erreurs[k]) setErreurs((er) => ({ ...er, [k]: '' })); };
  const setCompte = (i, k, v) => setF((x) => ({ ...x, comptes: x.comptes.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));
  const pass = passportInfo(f);

  // Même téléphone ou même passeport déjà dans l'agence : on prévient sans bloquer (frère, parent…).
  const verifierDoublons = async () => {
    const tel = f.telephone || f.whatsapp;
    if (String(tel || '').replace(/\D/g, '').length < 8 && String(f.passeport || '').length < 5) return setDoublons([]);
    try { setDoublons(await apiGet(`doublons?${new URLSearchParams({ tel: tel || '', passeport: f.passeport || '', exclude: client?.id || '' })}`)); } catch {}
  };

  const lireScan = async (fichier) => {
    if (!fichier) return;
    setScan({ etat: 'Préparation…' });
    try {
      const image = await compressScan(fichier);
      setScan({ image, etat: 'Lecture du passeport…' });
      const r = await scanPassport(fichier, (s) => setScan((x) => ({ ...x, etat: s })));
      setF((x) => { const n = { ...x }; for (const [k, v] of Object.entries(r.data)) if (v) n[k] = v; return n; });
      setScan({ image, etat: '', lu: true, valide: r.valid });
    } catch (e) { setScan((x) => ({ ...x, etat: '', erreur: e.message })); }
  };

  const enregistrer = async (e) => {
    e?.preventDefault();
    const er = {};
    if (!String(f.nom).trim() && !String(f.prenom).trim()) er.nom = 'Indiquez le nom du client.';
    if (!client && String(f.telephone || f.whatsapp || '').replace(/\D/g, '').length < 9) er.telephone = 'Indiquez un numéro de téléphone (au moins 9 chiffres).';
    setErreurs(er);
    if (Object.keys(er).length) { setTimeout(() => document.querySelector('.fenetre .champ.faux input')?.focus(), 0); return; }
    setOccupe(true);
    let corps = f;
    if (client) { corps = {}; for (const [k, v] of Object.entries(f)) if (JSON.stringify(v) !== JSON.stringify(avant[k])) corps[k] = v; }
    const r = await run(async () => {
      const fiche = client ? (Object.keys(corps).length ? await update('clients', client.id, corps, avant) : client) : await create('clients', corps);
      if (scan?.image && fiche?.id) await apiPost(`clients/${fiche.id}/scan`, { image: scan.image });
      return fiche;
    }, client ? 'Client modifié' : 'Client ajouté');
    setOccupe(false);
    if (r) { onSaved?.(r); onClose(); }
  };

  return (
    <Modal wide title={client ? `Modifier ${fullName(client)}` : 'Nouveau client'}
      subtitle={client ? client.numero : 'Nom et téléphone suffisent pour commencer. Le numéro DV est donné automatiquement.'}
      onClose={onClose}
      footer={<>
        <button type="button" className="bouton" onClick={onClose}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer} title="Ctrl+Entrée">{client ? 'Enregistrer' : 'Ajouter le client'}</button>
      </>}>
      <form onSubmit={enregistrer}>
        <div className="grille-3">
          {admin && (
            <Field label="Client de" className="sur-tout" hint="L'agent qui suit ce client. Lui seul et l'administrateur le voient.">
              <select value={f.ownerId} onChange={set('ownerId')}>
                {data.users.filter((u) => u.actif !== false || u.id === f.ownerId).map((u) => <option key={u.id} value={u.id}>{u.id === user.id ? `${u.nom} (moi)` : u.nom}</option>)}
              </select>
            </Field>
          )}
          <Field label="Nom" error={erreurs.nom}><input value={f.nom} onChange={set('nom')} onBlur={() => setF((x) => ({ ...x, nom: String(x.nom).toUpperCase() }))} autoComplete="off" /></Field>
          <Field label="Prénom"><input value={f.prenom} onChange={set('prenom')} autoComplete="off" /></Field>
          <Field label="Date de naissance"><input type="date" value={f.dateNaissance || ''} onChange={set('dateNaissance')} /></Field>
          <Field label="Téléphone" error={erreurs.telephone}><input value={f.telephone || ''} onChange={set('telephone')} onBlur={verifierDoublons} inputMode="tel" placeholder="0555 12 34 56" /></Field>
          <Field label="WhatsApp" hint="Vide s'il est le même que le téléphone."><input value={f.whatsapp || ''} onChange={set('whatsapp')} inputMode="tel" /></Field>
          <Field label="Ville ou wilaya"><input value={f.ville || ''} onChange={set('ville')} placeholder="Béjaïa" /></Field>
        </div>
        {doublons.length > 0 && (
          <div className="alerte ambre"><div>
            {doublons.map((d, i) => <p key={i}>Même {d.par} que {d.nom ? <b>{d.nom}</b> : 'un client'} ({d.numero}{d.agent ? `, client de ${d.agent}` : ''}).{d.id && <> <a href={`#/clients/${d.id}`} onClick={onClose}>Ouvrir sa fiche</a></>}</p>)}
            <p className="second">Vous pouvez enregistrer quand même s'il s'agit d'une autre personne, par exemple quelqu'un de la famille.</p>
          </div></div>
        )}

        <div className="bloc">
          <div className="section-titre">
            <h3>Passeport</h3>
            <label className="bouton petit">
              <ScanLine {...ICON} size={16} />{scan?.etat || 'Lire le passeport'}
              <input type="file" accept="image/*" hidden disabled={!!scan?.etat} onChange={(e) => { lireScan(e.target.files[0]); e.target.value = ''; }} />
            </label>
          </div>
          {scan?.erreur && <div className="alerte rouge"><div>{scan.erreur}</div></div>}
          {scan?.lu && !scan.erreur && (
            <div className={`alerte ${scan.valide ? 'vert' : 'ambre'}`}><div>
              {scan.valide ? 'Passeport lu : nom, prénom, naissance, numéro et expiration sont remplis.' : 'Passeport lu en partie : vérifiez chaque champ.'} La date de délivrance n'est pas dans la bande lisible : elle est estimée à 10 ans avant l'expiration, vérifiez-la.
            </div></div>
          )}
          <div className="grille-3">
            <Field label="Numéro de passeport"><input value={f.passeport || ''} onChange={set('passeport')} onBlur={verifierDoublons} autoComplete="off" /></Field>
            <Field label="Délivré le"><input type="date" value={f.passeportDelivrance || ''} onChange={set('passeportDelivrance')} /></Field>
            <Field label="Expire le" hint={pass?.state === 'ok' ? `Accepté jusqu'au ${pass.limite.toLocaleDateString('fr-FR')} (6 mois avant l'expiration).` : undefined}
              error={pass && pass.state !== 'ok' && pass.state !== 'bientot' ? pass.label : undefined}>
              <input type="date" value={f.passeportExpiration || ''} onChange={set('passeportExpiration')} />
            </Field>
          </div>
          {pass?.state === 'bientot' && <div className="alerte ambre"><div>{pass.label}.</div></div>}
          {(scan?.image || client?.scanPasseport) && <p className="second">{scan?.image ? 'Le scan sera enregistré avec le client.' : 'Un scan du passeport est déjà enregistré.'}</p>}
        </div>

        <div className="bloc">
          <h3>Études et projet</h3>
          <div className="grille-3">
            <Field label="Pays visé"><input value={f.paysVise || ''} onChange={set('paysVise')} list="liste-pays" /></Field>
            <Field label="Niveau d'études" className="sur-2"><input value={f.niveauEtudes || ''} onChange={set('niveauEtudes')} placeholder="Licence 3 informatique" /></Field>
            <Field label="Email" className="sur-2"><input type="email" value={f.email || ''} onChange={set('email')} autoComplete="off" /></Field>
            <Field label="Mot de passe de l'email">
              <span className="avec-bouton">
                <input type={voirMdp ? 'text' : 'password'} value={f.mdpEmail || ''} onChange={set('mdpEmail')} autoComplete="off" />
                <button type="button" className="bouton-icone" onClick={() => setVoirMdp((s) => !s)} aria-label={voirMdp ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>{voirMdp ? <EyeOff {...ICON} size={18} /> : <Eye {...ICON} size={18} />}</button>
              </span>
            </Field>
          </div>
          <datalist id="liste-pays">{PAYS.map((p) => <option key={p} value={p} />)}</datalist>
        </div>

        <div className="bloc">
          <div className="section-titre">
            <h3>Comptes sur les plateformes</h3>
            <button type="button" className="lien" data-dirties onClick={() => setF((x) => ({ ...x, comptes: [...(x.comptes || []), { plateforme: '', identifiant: '', motDePasse: '' }] }))}><Plus {...ICON} size={16} /> Ajouter un compte</button>
          </div>
          {!(f.comptes || []).length && <p className="second">Campus France, TLScontact, VFS… Aucun compte enregistré.</p>}
          {(f.comptes || []).map((c, i) => (
            <div key={i} className="grille-3" style={{ gridTemplateColumns: '1fr 1fr 1fr auto', alignItems: 'end' }}>
              <Field label="Plateforme"><input list="liste-plateformes" value={c.plateforme} onChange={(e) => setCompte(i, 'plateforme', e.target.value)} /></Field>
              <Field label="Identifiant"><input value={c.identifiant} onChange={(e) => setCompte(i, 'identifiant', e.target.value)} autoComplete="off" /></Field>
              <Field label="Mot de passe"><input value={c.motDePasse} onChange={(e) => setCompte(i, 'motDePasse', e.target.value)} autoComplete="off" /></Field>
              <button type="button" className="bouton-icone danger" aria-label="Retirer ce compte" data-dirties onClick={() => setF((x) => ({ ...x, comptes: x.comptes.filter((_, j) => j !== i) }))}><Trash2 {...ICON} /></button>
            </div>
          ))}
          <datalist id="liste-plateformes">{PLATFORMES.map((p) => <option key={p} value={p} />)}</datalist>
          <Field label="Remarques"><textarea value={f.remarques || ''} onChange={set('remarques')} /></Field>
          {client && <Case checked={f.archive} onChange={(v) => setF((x) => ({ ...x, archive: v }))}>Archiver ce client : il sort des listes de travail, ses chiffres restent comptés.</Case>}
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
