import { useMemo, useState } from 'react';
import { Plus, Trash2, ScanLine, Image as ImageIcon, HandCoins, Plane, Eye, EyeOff, Ticket } from 'lucide-react';
import { Modal, Field, ICON } from './ui.jsx';
import { useData, useAction, useToast } from '../lib/store.jsx';
import { money, todayISO, num, fullName } from '../lib/format.js';
import { procTotals, isAdmin, statutsForClient, catalogGroups, passportInfo, hasSupplier, serviceHasSupplier, supplierNames, isTicket } from '../lib/calc.js';
import { scanPassport, compressScan } from '../lib/passportScan.js';
import { post as apiPost, get as apiGet } from '../lib/api.js';
import { receiptHtml, savePdf } from '../lib/pdf.js';

const PLATFORMES = ['Campus France', 'Études en France', 'TLScontact', 'VFS Global', 'Capago', 'BLS', 'France Éducation', 'TCF / France Éducation', 'IRCC (Canada)', 'Arrima (Québec)', 'Uni-assist', 'Universitaly'];

export function ClientForm({ client, initial, onClose, onSaved }) {
  const { data, user, scope, create, update } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [f, setF] = useState(() => ({
    nom: '', prenom: '', dateNaissance: '', telephone: '', whatsapp: '', email: '', mdpEmail: '', passeport: '', ville: '',
    niveauEtudes: '', paysVise: '', remarques: '', dateInscription: todayISO(), comptes: [],
    ownerId: admin && scope && scope !== 'all' ? scope : user.id, ...initial, ...client,
  }));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [dups, setDups] = useState([]);
  const [showPwd, setShowPwd] = useState(false);
  const [scan, setScan] = useState(null); // { image, status, error, estimated }
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); if (errors[k]) setErrors((er) => ({ ...er, [k]: '' })); };
  const setAcc = (i, k, v) => setF((x) => ({ ...x, comptes: x.comptes.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));
  const pass = passportInfo(f);

  // Même téléphone ou même passeport déjà enregistré dans l'agence : on prévient (sans bloquer).
  const checkDups = async (x = f) => {
    const tel = x.telephone || x.whatsapp;
    if (String(tel || '').replace(/\D/g, '').length < 8 && String(x.passeport || '').length < 5) { setDups([]); return []; }
    try {
      const q = new URLSearchParams({ tel: tel || '', passeport: x.passeport || '', exclude: client?.id || '' });
      const r = await apiGet(`doublons?${q}`);
      setDups(r);
      return r;
    } catch { return []; }
  };

  const onScan = async (file) => {
    if (!file) return;
    setScan({ status: 'Préparation…' });
    try {
      const image = await compressScan(file);
      setScan({ image, status: 'Lecture du passeport…' });
      const r = await scanPassport(file, (s) => setScan((x) => ({ ...x, status: s })));
      setF((x) => {
        const n = { ...x };
        for (const [k, v] of Object.entries(r.data)) if (v) n[k] = v;
        return n;
      });
      setScan({ image, status: '', estimated: true, valid: r.valid });
    } catch (err) {
      setScan((x) => ({ ...x, status: '', error: err.message }));
    }
  };

  const submit = async (e) => {
    e?.preventDefault();
    const er = {};
    if (!f.nom.trim() && !f.prenom.trim()) er.nom = 'Indiquez le nom du client.';
    if (!client && String(f.telephone || f.whatsapp || '').replace(/\D/g, '').length < 9) er.telephone = 'Indiquez un numéro de téléphone (au moins 9 chiffres).';
    setErrors(er);
    if (Object.keys(er).length) {
      setTimeout(() => document.querySelector('.modal .field.has-error input')?.focus(), 0);
      return;
    }
    setBusy(true);
    const r = await run(async () => {
      const saved = client ? await update('clients', client.id, f) : await create('clients', f);
      if (scan?.image && saved?.id) await apiPost(`clients/${saved.id}/scan`, { image: scan.image });
      return saved;
    }, client ? 'Client modifié' : 'Client ajouté');
    setBusy(false);
    if (r) { onSaved?.(r); onClose(); }
  };

  const err = (k) => (errors[k] ? <em className="field-error" role="alert">{errors[k]}</em> : null);

  return (
    <Modal
      wide
      title={client ? `Modifier ${fullName(client)}` : 'Nouveau client'}
      subtitle={client ? client.numero : 'Le numéro client est attribué automatiquement. Nom et téléphone obligatoires.'}
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" disabled={busy} onClick={submit} title="Ctrl+Entrée">{client ? 'Enregistrer' : 'Ajouter le client'}</button>
      </>}
    >
      <form onSubmit={submit} className="form-sections">
        <section className="form-card">
          <h4>Identité</h4>
          <div className="grid-3">
            {admin && (
              <Field label="Client de" className="span-3" hint="L'agent qui suit ce client. Lui seul (et l'administrateur) le voit.">
                <select className="select" value={f.ownerId} onChange={set('ownerId')}>
                  {data.users.filter((u) => u.actif !== false || u.id === f.ownerId).map((u) => <option key={u.id} value={u.id}>{u.id === user.id ? `${u.nom} (moi)` : u.nom}</option>)}
                </select>
              </Field>
            )}
            <Field label="Nom" className={errors.nom ? 'has-error' : ''}><input className="input" value={f.nom} onChange={set('nom')} autoComplete="off" aria-invalid={!!errors.nom} />{err('nom')}</Field>
            <Field label="Prénom"><input className="input" value={f.prenom} onChange={set('prenom')} autoComplete="off" /></Field>
            <Field label="Date de naissance"><input className="input" type="date" value={f.dateNaissance} onChange={set('dateNaissance')} /></Field>
            <Field label="Ville / wilaya"><input className="input" value={f.ville} onChange={set('ville')} placeholder="Exemple : Béjaïa" /></Field>
            <Field label="Date d'inscription"><input className="input" type="date" value={f.dateInscription} onChange={set('dateInscription')} /></Field>
          </div>
        </section>

        <section className="form-card">
          <h4>Contact</h4>
          <div className="grid-3">
            <Field label="Téléphone" className={errors.telephone ? 'has-error' : ''}>
              <input className="input" value={f.telephone} onChange={set('telephone')} onBlur={() => checkDups()} inputMode="tel" placeholder="0555 12 34 56" aria-invalid={!!errors.telephone} />{err('telephone')}
            </Field>
            <Field label="WhatsApp" hint="Laissez vide s'il est identique au téléphone."><input className="input" value={f.whatsapp} onChange={set('whatsapp')} inputMode="tel" /></Field>
            <div />
            <Field label="Email" className="span-2"><input className="input" type="email" value={f.email} onChange={set('email')} autoComplete="off" /></Field>
            <Field label="Mot de passe de l'email">
              <div className="pwd">
                <input className="input" type={showPwd ? 'text' : 'password'} value={f.mdpEmail} onChange={set('mdpEmail')} autoComplete="off" />
                <button type="button" className="icon-btn" onClick={() => setShowPwd((s) => !s)} aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>{showPwd ? <EyeOff {...ICON} size={16} /> : <Eye {...ICON} size={16} />}</button>
              </div>
            </Field>
          </div>
          {dups.length > 0 && (
            <div className="form-alert warn dup-alert">
              {dups.map((d, i) => (
                <div key={i}>
                  Même {d.par} que {d.nom ? <b>{d.nom}</b> : 'un client'} ({d.numero}{d.agent ? `, client de ${d.agent}` : ''}).
                  {d.id && <> <a href={`#/clients/${d.id}`} onClick={() => onClose()}>Ouvrir sa fiche</a></>}
                </div>
              ))}
              <div className="small">Vous pouvez quand même enregistrer s'il s'agit d'une autre personne (par exemple un membre de la famille).</div>
            </div>
          )}
        </section>

        <section className="form-card passport-block">
          <div className="passport-head">
            <h4>Passeport et études</h4>
            <label className="btn btn-sm">
              <ScanLine {...ICON} size={16} />{scan?.status ? scan.status : 'Scanner le passeport'}
              <input type="file" accept="image/*" hidden disabled={!!scan?.status} onChange={(e) => { onScan(e.target.files[0]); e.target.value = ''; }} />
            </label>
            {(scan?.image || client?.scanPasseport) && <span className="muted small"><ImageIcon {...ICON} size={14} style={{ verticalAlign: -2 }} /> {scan?.image ? 'Nouveau scan prêt, enregistré avec le client' : 'Scan déjà enregistré'}</span>}
          </div>
          {scan?.error && <div className="form-alert danger">{scan.error}</div>}
          {scan?.estimated && !scan.error && (
            <div className={`form-alert ${scan.valid ? 'info' : 'warn'}`}>
              {scan.valid ? 'Passeport lu : nom, prénom, naissance, numéro et expiration remplis.' : 'Passeport lu en partie : vérifiez bien chaque champ.'} La date de délivrance n'est pas écrite dans la bande lisible : elle est estimée à 10 ans avant l'expiration, vérifiez-la sur le passeport.
            </div>
          )}
          <div className="grid-3">
            <Field label="N° de passeport"><input className="input" value={f.passeport} onChange={set('passeport')} onBlur={() => checkDups()} /></Field>
            <Field label="Délivré le"><input className="input" type="date" value={f.passeportDelivrance || ''} onChange={set('passeportDelivrance')} /></Field>
            <Field label="Expire le"><input className="input" type="date" value={f.passeportExpiration || ''} onChange={set('passeportExpiration')} /></Field>
          </div>
          {pass && pass.state !== 'ok' && <div className={`form-alert ${pass.state === 'bientot' ? 'warn' : 'danger'}`}>{pass.label}</div>}
          {pass && pass.state === 'ok' && <div className="muted small">{pass.label}. Il ne sera plus accepté à partir du {pass.limite.toLocaleDateString('fr-FR')} (6 mois avant l'expiration).</div>}
          <div className="grid-3">
            <Field label="Pays visé"><input className="input" value={f.paysVise} onChange={set('paysVise')} list="pays" /></Field>
            <Field label="Niveau d'études" className="span-2"><input className="input" value={f.niveauEtudes} onChange={set('niveauEtudes')} placeholder="Exemple : Licence 3 informatique" /></Field>
          </div>
          <datalist id="pays">{['France', 'Belgique', 'Allemagne', 'Italie', 'Canada', 'Espagne', 'Suisse', 'Turquie'].map((p) => <option key={p} value={p} />)}</datalist>
        </section>

        <section className="form-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h4>Comptes sur les plateformes</h4>
            <span className="muted small">Campus France, TLScontact, VFS…</span>
            <button type="button" className="btn btn-sm" style={{ marginLeft: 'auto' }} data-dirties
              onClick={() => setF((x) => ({ ...x, comptes: [...x.comptes, { plateforme: '', identifiant: '', motDePasse: '' }] }))}>
              <Plus {...ICON} size={16} />Ajouter un compte
            </button>
          </div>
          {f.comptes.length === 0 && <div className="muted small">Aucun compte enregistré.</div>}
          {f.comptes.map((c, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 10, alignItems: 'end' }}>
              <Field label="Plateforme"><input className="input" list="plateformes" value={c.plateforme} onChange={(e) => setAcc(i, 'plateforme', e.target.value)} /></Field>
              <Field label="Identifiant"><input className="input" value={c.identifiant} onChange={(e) => setAcc(i, 'identifiant', e.target.value)} autoComplete="off" /></Field>
              <Field label="Mot de passe"><input className="input" value={c.motDePasse} onChange={(e) => setAcc(i, 'motDePasse', e.target.value)} autoComplete="off" /></Field>
              <button type="button" className="icon-btn danger" style={{ marginBottom: 4 }} aria-label="Retirer ce compte" data-dirties
                onClick={() => setF((x) => ({ ...x, comptes: x.comptes.filter((_, j) => j !== i) }))}><Trash2 {...ICON} /></button>
            </div>
          ))}
          <datalist id="plateformes">{PLATFORMES.map((p) => <option key={p} value={p} />)}</datalist>
          <Field label="Remarques"><textarea className="textarea" value={f.remarques} onChange={set('remarques')} /></Field>
        </section>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function ProcedureForm({ client, procedure, onClose }) {
  const { data, create, update } = useData();
  const run = useAction();
  const statuts = statutsForClient(data, client);
  // Ses propres services d'abord, puis ceux des autres comptes.
  const groups = useMemo(() => catalogGroups(data, client.ownerId).map((g) => ({
    ...g,
    services: g.services.filter((s) => s.actif !== false || s.id === procedure?.serviceId),
  })).filter((g) => g.services.length), [data, client, procedure]);
  const [f, setF] = useState(() => procedure
    ? { ...procedure }
    : { serviceId: '', nom: '', categorie: '', prix: '', devise: 'DA', remise: 0, statut: statuts[0], dateAjout: todayISO(), dateRdv: '', notes: '',
        coutFournisseur: '', fournisseur: '', fournisseurAvant: '', dateDepart: '', dateRetour: '', nbVoyageurs: '', annulerAvant: '', annulerNote: '',
        pnr: '', compagnie: '', vol: '', numeroBillet: '', limiteEmission: '', emisLe: '' });
  const [tick, setTick] = useState(() => !!(procedure && (procedure.pnr || procedure.limiteEmission || procedure.numeroBillet || isTicket(procedure))));
  const [more, setMore] = useState(() => !!(procedure && (procedure.dateDepart || procedure.dateRetour || procedure.nbVoyageurs || procedure.annulerAvant)));
  const [sup, setSup] = useState(() => !!(procedure && (hasSupplier(procedure) || serviceHasSupplier(data.services.find((s) => s.id === procedure.serviceId)))));
  const [qte, setQte] = useState(1);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const pickService = (id) => {
    const s = data.services.find((x) => x.id === id);
    setF((x) => ({ ...x, serviceId: id, nom: s?.nom || '', categorie: s?.categorie || '', prix: s?.prixLibre ? '' : s?.prix ?? '', devise: s?.devise || 'DA',
      fournisseur: x.fournisseur || s?.fournisseurDefaut || '' }));
    if (serviceHasSupplier(s)) setSup(true);
    if (isTicket(s)) setTick(true);
  };
  const selected = data.services.find((s) => s.id === f.serviceId);
  const net = Math.max(0, num(f.prix) - num(f.remise));

  const submit = async (e) => {
    e?.preventDefault();
    if (!f.nom) return run(async () => { throw new Error('Choisissez un service dans la liste.'); });
    if (selected?.prixLibre && !(num(f.prix) > 0)) return run(async () => { throw new Error('Ce service est à prix libre : indiquez le prix de la vente.'); });
    setBusy(true);
    const body = { ...f, clientId: client.id };
    // Checklist et règlements fournisseur ont leur propre fenêtre : on ne renvoie pas une copie peut-être périmée.
    delete body.checklist; delete body.reglementsFournisseur;
    if (procedure && procedure.annulerAvant !== f.annulerAvant && f.annulerAvant) body.annulationEtat = '';
    const r = await run(async () => {
      if (procedure) return update('procedures', procedure.id, body);
      let last;
      for (let i = 0; i < Math.max(1, Math.min(10, num(qte))); i++) last = await create('procedures', body);
      return last;
    }, procedure ? 'Procédure modifiée' : qte > 1 ? `${qte} procédures ajoutées` : 'Procédure ajoutée');
    setBusy(false);
    if (r) onClose();
  };

  return (
    <Modal
      title={procedure ? 'Modifier la procédure' : 'Ajouter une procédure'}
      subtitle={`Pour ${fullName(client)}`}
      onClose={onClose}
      footer={<>
        <span className="left muted small">Prix net : <b className="num" style={{ color: 'var(--ink)' }}>{money(net * (procedure ? 1 : Math.max(1, num(qte))), f.devise)}</b></span>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" disabled={busy} onClick={submit}>{procedure ? 'Enregistrer' : 'Ajouter'}</button>
      </>}
    >
      <form onSubmit={submit} className="grid-2">
        <Field label="Service" className="span-2" hint={selected?.details}>
          <select className="select" value={f.serviceId || ''} onChange={(e) => pickService(e.target.value)} disabled={!!procedure}>
            <option value="">Choisir un service…</option>
            {groups.flatMap((g) => [...new Set(g.services.map((s) => s.categorie || 'Autres'))].map((c) => (
              <optgroup key={`${g.ownerId}-${c}`} label={`${g.label} · ${c}`}>
                {g.services.filter((s) => (s.categorie || 'Autres') === c).map((s) => (
                  <option key={s.id} value={s.id}>{s.nom} · {s.prixLibre ? `prix libre (${s.devise})` : money(s.prix, s.devise)}</option>
                ))}
              </optgroup>
            )))}
          </select>
        </Field>
        <Field label={selected?.prixLibre ? 'Prix de la vente' : 'Prix'} hint={selected?.prixLibre ? 'Prix libre : tapez le montant de cette vente.' : 'Modifiable pour un cas particulier.'}>
          <input className="input num" inputMode="decimal" value={f.prix} onChange={set('prix')} autoFocus={!!selected?.prixLibre} />
        </Field>
        <Field label="Devise" hint={procedure && data.paiements.some((v) => v.procedureId === procedure.id) ? 'Les versements déjà faits changeront aussi de devise.' : undefined}>
          <div className="seg" role="group" aria-label="Devise">
            {['DA', '€'].map((d) => <button type="button" key={d} aria-pressed={f.devise === d} onClick={() => setF((x) => ({ ...x, devise: d }))}>{d === 'DA' ? 'Dinars (DA)' : 'Euros (€)'}</button>)}
          </div>
        </Field>
        <Field label={`Remise (${f.devise})`}><input className="input num" inputMode="decimal" value={f.remise} onChange={set('remise')} /></Field>
        {!procedure ? (
          <Field label="Nombre" hint="Pour ajouter le même service plusieurs fois.">
            <input className="input num" type="number" min="1" max="10" value={qte} onChange={(e) => setQte(e.target.value)} />
          </Field>
        ) : <div />}
        <Field label="Statut">
          <select className="select" value={f.statut} onChange={set('statut')}>
            {[...new Set([...statuts, f.statut].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Date du rendez-vous" hint="Facultatif : apparaît dans « À relancer » 7 jours avant.">
          <input className="input" type="date" value={f.dateRdv || ''} onChange={set('dateRdv')} />
        </Field>
        <div className="span-2 more-toggles">
          <button type="button" className={`btn btn-sm ${sup ? 'btn-ghost' : ''}`} aria-expanded={sup} onClick={() => setSup((m) => !m)}>
            <HandCoins {...ICON} size={16} />{sup ? 'Fournisseur à payer' : 'Ajouter un fournisseur à payer (billet, hôtel…)'}
          </button>
          <button type="button" className={`btn btn-sm ${tick ? 'btn-ghost' : ''}`} aria-expanded={tick} onClick={() => setTick((m) => !m)}>
            <Ticket {...ICON} size={16} />{tick ? 'Billet d\'avion' : 'Billet : PNR et émission'}
          </button>
          <button type="button" className={`btn btn-sm ${more ? 'btn-ghost' : ''}`} aria-expanded={more} onClick={() => setMore((m) => !m)}>
            <Plane {...ICON} size={16} />{more ? 'Voyage et date limite d\'annulation' : 'Dates de voyage ou d\'annulation'}
          </button>
        </div>
        {tick && (
          <div className="span-2 grid-3 sub-block">
            <Field label="PNR (référence)"><input className="input pnr" value={f.pnr || ''} onChange={(e) => setF((x) => ({ ...x, pnr: e.target.value.toUpperCase() }))} placeholder="X7K2LM" maxLength={12} /></Field>
            <Field label="Compagnie">
              <input className="input" list="proc-compagnies" value={f.compagnie || ''} onChange={set('compagnie')} placeholder="Air Algérie" />
              <datalist id="proc-compagnies">{[...new Set(['Air Algérie', 'Turkish Airlines', 'Air France', 'Transavia', 'Vueling', 'Tassili Airlines', 'Saudia', 'Qatar Airways', 'Emirates', ...data.procedures.map((p) => p.compagnie).filter(Boolean)])].map((n) => <option key={n} value={n} />)}</datalist>
            </Field>
            <Field label="Vol"><input className="input" value={f.vol || ''} onChange={set('vol')} placeholder="AH 1006 Alger → Paris" /></Field>
            <Field label="À émettre avant le" hint="Sinon la réservation saute. Notification Windows avant la limite." className="span-2">
              <input className="input" type="datetime-local" value={f.limiteEmission || ''} onChange={set('limiteEmission')} />
            </Field>
            <Field label="Émis le"><input className="input" type="date" value={f.emisLe || ''} onChange={set('emisLe')} /></Field>
            <Field label="N° de billet" className="span-3"><input className="input" value={f.numeroBillet || ''} onChange={set('numeroBillet')} placeholder="124 2345678901" /></Field>
          </div>
        )}
        {sup && (
          <div className="span-2 grid-2 sub-block">
            <Field label="Fournisseur" hint="Compagnie aérienne, hôtel, assureur, agence partenaire…">
              <input className="input" list="proc-fournisseurs" value={f.fournisseur || ''} onChange={set('fournisseur')} placeholder="Exemple : Air Algérie" />
              <datalist id="proc-fournisseurs">{supplierNames(data).map((n) => <option key={n} value={n} />)}</datalist>
            </Field>
            <Field label={`Coût fournisseur (${f.devise})`} hint={f.coutFournisseur !== '' && f.coutFournisseur != null ? `Marge : ${money(net - num(f.coutFournisseur), f.devise)}` : 'Ce que l\'agence paie pour ce dossier.'}>
              <input className="input num" inputMode="decimal" value={f.coutFournisseur ?? ''} onChange={set('coutFournisseur')} />
            </Field>
            <Field label="À payer au fournisseur avant le" hint="Facultatif : rappel dans « À relancer » 7 jours avant.">
              <input className="input" type="date" value={f.fournisseurAvant || ''} onChange={set('fournisseurAvant')} />
            </Field>
            <div className="muted small" style={{ alignSelf: 'center' }}>
              Les règlements au fournisseur s'enregistrent ensuite avec le bouton « Fournisseur » de la procédure, sur la fiche du client, ou depuis la page Fournisseurs.
            </div>
          </div>
        )}
        {more && (
          <div className="span-2 grid-2 sub-block">
            <Field label="Nombre de voyageurs"><input className="input num" type="number" min="1" value={f.nbVoyageurs ?? ''} onChange={set('nbVoyageurs')} /></Field>
            <Field label="Date de départ"><input className="input" type="date" value={f.dateDepart || ''} onChange={set('dateDepart')} /></Field>
            <Field label="Date de retour"><input className="input" type="date" value={f.dateRetour || ''} onChange={set('dateRetour')} /></Field>
            <Field label="À annuler avant le" hint="Date et heure limites. Une notification Windows prévient 48 h, 24 h et 3 h avant.">
              <input className="input" type="datetime-local" value={f.annulerAvant || ''} onChange={set('annulerAvant')} />
            </Field>
            <Field label="Note d'annulation" hint="Exemple : annulation gratuite sur Booking, option du billet.">
              <input className="input" value={f.annulerNote || ''} onChange={set('annulerNote')} />
            </Field>
            {procedure?.annulationEtat && (
              <div className="span-2 muted small">
                Rappel clos : {procedure.annulationEtat === 'annule' ? 'réservation annulée' : 'réservation gardée'}{procedure.annulationPar ? ` par ${procedure.annulationPar}` : ''}.{' '}
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setF((x) => ({ ...x, annulationEtat: '' }))}>Relancer le rappel</button>
              </div>
            )}
          </div>
        )}
        <Field label="Notes" className="span-2"><textarea className="textarea" value={f.notes || ''} onChange={set('notes')} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export const MODES = ['Espèces', 'BaridiMob / CCP', 'Virement bancaire', 'Chèque', 'Carte', 'Autre'];

export function PaymentForm({ client, procedureId, paiement, onClose }) {
  const { data, create, update, user } = useData();
  const run = useAction();
  const toastFn = useToast();
  const procs = data.procedures.filter((p) => p.clientId === client.id);
  const firstOpen = procs.find((p) => procTotals(p, data.paiements).reste > 0);
  const initialProc = paiement?.procedureId || procedureId || firstOpen?.id || procs[0]?.id || '';
  const resteOf = (id) => { const p = procs.find((x) => x.id === id); return p ? procTotals(p, data.paiements).reste : 0; };
  const [f, setF] = useState(() => paiement
    ? { ...paiement }
    : { procedureId: initialProc, montant: Math.max(0, resteOf(initialProc)) || '', date: todayISO(), mode: localStorage.getItem('deniz.lastMode') || 'Espèces', note: '' });
  const [print, setPrint] = useState(!paiement);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const proc = procs.find((p) => p.id === f.procedureId);
  const devise = proc?.devise || 'DA';

  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true);
    if (!(num(f.montant) > 0)) return run(async () => { throw new Error('Indiquez le montant versé.'); });
    localStorage.setItem('deniz.lastMode', f.mode);
    const r = await run(() => (paiement ? update('paiements', paiement.id, f) : create('paiements', f)), paiement ? 'Versement modifié' : 'Versement enregistré');
    setBusy(false);
    if (r) {
      onClose(r);
      if (print && !paiement) {
        try {
          const fresh = await (await fetch('/api/all', { headers: { Authorization: `Bearer ${localStorage.getItem('deniz.token')}` } })).json();
          const html = await receiptHtml({ paiement: r, data: fresh, user });
          await savePdf(html, `Recu-${r.recu}-${(client.nom || 'client').replace(/\s+/g, '-')}.pdf`);
        } catch (err) {
          toastFn(`Le versement est enregistré, mais le reçu PDF n'a pas pu être créé (${err.message}). Réessayez avec « Reçu PDF » dans la liste des versements.`, 'error');
        }
      }
    }
  };

  if (!procs.length) {
    return (
      <Modal title="Enregistrer un versement" onClose={onClose} footer={<button className="btn" onClick={onClose}>Fermer</button>}>
        <p style={{ margin: 0 }}>Ajoutez d'abord une procédure à ce client : chaque versement est rattaché à une procédure.</p>
      </Modal>
    );
  }

  return (
    <Modal
      title={paiement ? `Modifier le versement ${paiement.recu}` : 'Enregistrer un versement'}
      subtitle={`De ${fullName(client)}`}
      onClose={() => onClose()}
      footer={<>
        {!paiement && <label className="check left"><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} />Enregistrer le reçu en PDF</label>}
        <button className="btn" onClick={() => onClose()}>Annuler</button>
        <button className="btn btn-gold" disabled={busy} onClick={submit}>{paiement ? 'Enregistrer' : 'Enregistrer le versement'}</button>
      </>}
    >
      <form onSubmit={submit} className="grid-2">
        <Field label="Procédure concernée" className="span-2">
          <select className="select" value={f.procedureId} disabled={!!paiement}
            onChange={(e) => { const id = e.target.value; setF((x) => ({ ...x, procedureId: id, montant: Math.max(0, resteOf(id)) || '' })); }}>
            {procs.map((p) => {
              const t = procTotals(p, data.paiements);
              return <option key={p.id} value={p.id}>{p.nom} · reste {money(t.reste, p.devise)}</option>;
            })}
          </select>
        </Field>
        <Field label={`Montant (${devise})`}>
          <input className="input num amount-input" inputMode="decimal" value={f.montant} onChange={set('montant')} data-autofocus="select" />
        </Field>
        <Field label="Date"><input className="input" type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Mode de paiement">
          <select className="select" value={f.mode} onChange={set('mode')}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <Field label="Note"><input className="input" value={f.note} onChange={set('note')} placeholder="Facultatif" /></Field>
        {proc && !paiement && (num(f.montant) > resteOf(proc.id) && resteOf(proc.id) >= 0 ? (
          <div className="span-2 form-alert warn">
            Ce montant dépasse de {money(num(f.montant) - Math.max(0, resteOf(proc.id)), devise)} le reste à payer ({money(Math.max(0, resteOf(proc.id)), devise)}). Vérifiez la somme : un trop-perçu sera enregistré.
          </div>
        ) : (
          <div className="span-2 muted small">
            Après ce versement, il restera <b className="num" style={{ color: 'var(--ink)' }}>{money(Math.max(0, resteOf(proc.id) - num(f.montant)), devise)}</b> à payer sur cette procédure.
          </div>
        ))}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
