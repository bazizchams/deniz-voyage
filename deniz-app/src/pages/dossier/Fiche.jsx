// Page « Fiche » : identité, comptes et mots de passe, tâches et historique du client.
import { useData, useAction } from '../../lib/store.jsx';
import { userName, passportInfo, deviseDe } from '../../lib/calc.js';
import { fullName, fmtDate, money, heure } from '../../lib/format.js';
import { TitrePage, Section, Fiche } from '../../components/visa.jsx';
import { CopyButton, Secret, Case } from '../../components/ui.jsx';

export function Gauche({ client, ouvrir }) {
  const { data } = useData();
  const pass = passportInfo(client);
  const comptes = [
    ...(client.email || client.mdpEmail ? [{ plateforme: 'Email', identifiant: client.email, motDePasse: client.mdpEmail }] : []),
    ...(client.comptes || []),
  ];
  return (
    <>
      <TitrePage sous={[client.numero, client.dateInscription && `inscrit le ${fmtDate(client.dateInscription)}`, `client de ${userName(data, client.ownerId) || 'compte supprimé'}`].filter(Boolean).join(', ')}
        action={<button type="button" className="lien" onClick={() => ouvrir('client')}>Modifier</button>}>{fullName(client)}</TitrePage>
      <Fiche lignes={[
        ['Téléphone', client.telephone && <span className="do-copie" key="t">{client.telephone}<CopyButton value={client.telephone} label="Copier le téléphone" /></span>],
        ['WhatsApp', client.whatsapp || (client.telephone ? 'Même numéro' : '')],
        ['Email', client.email && <span className="do-copie" key="e"><span>{client.email}</span><CopyButton value={client.email} label="Copier l'email" /></span>],
        ['Naissance', fmtDate(client.dateNaissance)],
        ['Passeport', client.passeport && <span className="do-copie" key="p">{client.passeport}<CopyButton value={client.passeport} label="Copier le numéro de passeport" /></span>],
        ['Délivré le', fmtDate(client.passeportDelivrance)],
        ['Expire le', client.passeportExpiration && <span key="x" className={pass?.state === 'ok' ? '' : pass?.state === 'bientot' ? 'ambre' : 'rouge'}>{fmtDate(client.passeportExpiration)}{pass && pass.state !== 'ok' ? `, ${pass.state === 'bientot' ? 'bientôt moins de 6 mois' : pass.state === 'refuse' ? 'non accepté' : 'expiré'}` : ''}</span>],
        ['Nationalité', client.nationalite],
        ['Ville', client.ville],
        ['Études', client.niveauEtudes],
        ['Pays visé', client.paysVise],
      ]} />
      {client.scanPasseport && <div><button type="button" className="bouton" onClick={() => ouvrir('scan')}>Voir le scan du passeport</button></div>}
      {client.remarques && <Section titre="Remarques"><p style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{client.remarques}</p></Section>}
      <Section titre="Comptes et mots de passe">
        {!comptes.length ? <p className="second" style={{ marginTop: 6 }}>Aucun compte. Ajoutez l'email et les comptes Campus France, TLS ou VFS avec « Modifier ».</p> : (
          <ul className="do-comptes">
            {comptes.map((a, i) => (
              <li key={i}>
                <b>{a.plateforme || 'Compte'}</b>
                <span className="do-copie"><span>{a.identifiant || 'identifiant à saisir'}</span><CopyButton value={a.identifiant} label={`Copier l'identifiant ${a.plateforme || ''}`} /></span>
                {a.motDePasse ? <Secret value={a.motDePasse} /> : <span className="second">sans mot de passe</span>}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

export function Droite({ client, ouvrir }) {
  const { data, update } = useData();
  const run = useAction();
  const taches = (data.taches || []).filter((t) => t.clientId === client.id).sort((a, b) => Number(a.fait) - Number(b.fait) || (a.date || '9999').localeCompare(b.date || '9999'));
  const procs = data.procedures.filter((p) => p.clientId === client.id);
  const nomProc = (id) => procs.find((p) => p.id === id)?.nom || '';
  const histoire = [
    { date: client.dateInscription, at: client.createdAt, texte: 'Inscription à l\'agence', par: client.createdBy },
    ...procs.map((p) => ({ date: p.dateAjout, at: p.createdAt, texte: `${p.nom} ajoutée`, par: p.createdBy })),
    ...data.paiements.filter((v) => v.clientId === client.id).flatMap((v) => [
      { date: v.date, at: v.createdAt, texte: `${v.type === 'remboursement' ? 'Remboursement' : 'Versement'} de ${money(v.montant, deviseDe(v))}`, sous: [v.recu, nomProc(v.procedureId)].filter(Boolean).join(', '), par: v.createdBy },
      v.annule && { date: v.annule.le?.slice(0, 10), at: v.annule.le, texte: `Reçu ${v.recu} annulé`, sous: v.annule.motif, par: v.annule.par, ton: 'rouge' },
    ]),
    ...taches.filter((t) => t.fait && t.faitLe).map((t) => ({ date: t.faitLe.slice(0, 10), at: t.faitLe, texte: t.titre, sous: 'tâche faite', par: t.faitPar })),
  ].filter((h) => h && h.date).sort((a, b) => (b.date + (b.at || '')).localeCompare(a.date + (a.at || '')));
  return (
    <>
      <Section titre="Tâches" action={<button type="button" className="lien" onClick={() => ouvrir('tache')}>Ajouter une tâche</button>}>
        {!taches.length ? <p className="second" style={{ marginTop: 6 }}>Aucune tâche pour ce client.</p> : (
          <ul className="do-taches">
            {taches.slice(0, 12).map((t) => (
              <li key={t.id} data-id={t.id} className={t.fait ? 'fait' : ''}>
                <Case checked={t.fait} onChange={(v) => run(() => update('taches', t.id, { fait: v }, { fait: t.fait }), v ? 'Tâche faite' : 'Tâche à refaire')}>{t.titre}</Case>
                <button type="button" className="lien second" onClick={() => ouvrir('tache', { tache: t })}>{[t.date && fmtDate(t.date), t.heure && heure(t.heure), t.userId !== data.moi && userName(data, t.userId)].filter(Boolean).join(', ') || 'Modifier'}</button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section titre="Historique">
        <ul className="mvt">
          {histoire.slice(0, 30).map((h, i) => (
            <li key={i}><span><span className={h.ton || ''}>{h.texte}</span><small>{[fmtDate(h.date), h.sous, h.par && `par ${h.par}`].filter(Boolean).join(', ')}</small></span><span /></li>
          ))}
        </ul>
      </Section>
    </>
  );
}
