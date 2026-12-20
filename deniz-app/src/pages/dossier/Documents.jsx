// Page « Documents » : la liste à cocher de la procédure (client et accompagnants), puis les pièces jointes.
import { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Trash2, Printer } from 'lucide-react';
import { useData, useAction, useToast } from '../../lib/store.jsx';
import { envoyerPiece, urlPiece } from '../../lib/api.js';
import { checklistHtml, rangerPdf } from '../../lib/pdf.js';
import { fullName, todayISO, fmtDate } from '../../lib/format.js';
import { TitrePage, Section, Jauge } from '../../components/visa.jsx';
import { ICON, Confirm } from '../../components/ui.jsx';
import { documentsDe, corpsDocument } from './commun.jsx';

const taille = (o) => (o >= 1048576 ? `${(o / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);

export function Gauche({ client, procs, proc, choisirProc }) {
  const { data, user, update } = useData();
  const run = useAction();
  const toast = useToast();
  const [nouveau, setNouveau] = useState('');
  const [pour, setPour] = useState('');
  if (!proc) return <TitrePage sous="Ajoutez d'abord une procédure : sa liste de documents viendra du service choisi.">Documents</TitrePage>;
  const docs = documentsDe(proc);
  const faits = docs.filter((x) => x.fait).length;
  const voyageurs = proc.voyageurs || [];
  const avant = { checklist: proc.checklist, voyageurs: proc.voyageurs };
  const cocher = (x, fait) => run(() => update('procedures', proc.id, corpsDocument(proc, x, fait, todayISO()), x.voyageurId ? { voyageurs: proc.voyageurs } : { checklist: proc.checklist }), fait ? `${x.label} reçu` : `${x.label} à recevoir`);
  const retirer = (x) => {
    const corps = x.voyageurId
      ? { voyageurs: voyageurs.map((v) => (v.id !== x.voyageurId ? v : { ...v, documents: (v.documents || []).filter((_, i) => i !== x.index) })) }
      : { checklist: (proc.checklist || []).filter((_, i) => i !== x.index) };
    return run(() => update('procedures', proc.id, corps, avant), `${x.label} retiré de la liste`);
  };
  const ajouter = async (e) => {
    e.preventDefault();
    const label = nouveau.trim();
    if (!label) return;
    const doc = { label, fait: false, le: '' };
    const corps = pour ? { voyageurs: voyageurs.map((v) => (v.id === pour ? { ...v, documents: [...(v.documents || []), doc] } : v)) } : { checklist: [...(proc.checklist || []), doc] };
    if (await run(() => update('procedures', proc.id, corps, avant), `${label} ajouté`)) setNouveau('');
  };
  const imprimerListe = (mode) => run(async () => {
    const liste = docs.map((x) => ({ label: x.qui ? `${x.label} (${x.qui})` : x.label, fait: x.fait, le: x.le }));
    const html = await checklistHtml({ client, procedure: { ...proc, checklist: liste }, mode, data, user });
    const r = await rangerPdf({ html, nom: `Documents-${mode}-${String(client.nom).replace(/\s+/g, '-')}-${proc.nom.replace(/[^\p{L}\p{N}]+/gu, '-')}.pdf`, dossier: 'Checklists' });
    if (typeof r === 'string') toast(`Liste rangée dans Documents, Deniz Voyages, Checklists`);
    return r?.canceled ? null : r || true;
  });
  const groupes = [{ id: '', nom: fullName(client), liste: docs.filter((x) => !x.voyageurId) }, ...voyageurs.map((v) => ({ id: v.id, nom: fullName(v), liste: docs.filter((x) => x.voyageurId === v.id) }))];
  return (
    <>
      <TitrePage sous={`${fullName(client)}, ${proc.nom}. Cochez chaque pièce à la réception.`}>{docs.length ? `${faits} document${faits > 1 ? 's' : ''} sur ${docs.length}` : 'Aucun document'}</TitrePage>
      {procs.length > 1 && <div className="filtres" role="group" aria-label="Procédure">{procs.map((p) => <button type="button" key={p.id} aria-pressed={p.id === proc.id} onClick={() => choisirProc(p)}>{p.nom}</button>)}</div>}
      {docs.length > 0 && <Jauge part={faits / docs.length} label={`${faits} documents reçus sur ${docs.length}`} />}
      {groupes.filter((g) => g.liste.length || !g.id).map((g) => (
        <section className="manque" key={g.id || 'client'}>
          {groupes.length > 1 && <h2 style={{ fontSize: 19 }}>{g.nom}</h2>}
          {!g.liste.length && <p className="second">Pas encore de liste. Ajoutez les pièces à demander ci-dessous, ou une fois pour toutes dans Services.</p>}
          <ul>
            {g.liste.map((x) => (
              <li key={x.index} className="do-doc">
                <label><input type="checkbox" checked={!!x.fait} onChange={(e) => cocher(x, e.target.checked)} /><span>{x.label}</span></label>
                {x.fait && x.le && <small className="second">reçu le {fmtDate(x.le)}</small>}
                <button type="button" className="bouton-icone" aria-label={`Retirer ${x.label} de la liste`} title="Retirer de la liste" onClick={() => retirer(x)}><Trash2 {...ICON} /></button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <form className="do-ajout" onSubmit={ajouter}>
        <label className="champ"><span>Ajouter une pièce à demander</span><input value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Exemple : relevé de notes du bac" /></label>
        {voyageurs.length > 0 && <label className="champ"><span>Pour</span><select value={pour} onChange={(e) => setPour(e.target.value)}><option value="">{fullName(client)}</option>{voyageurs.map((v) => <option key={v.id} value={v.id}>{fullName(v)}</option>)}</select></label>}
        <button type="submit" className="bouton" disabled={!nouveau.trim()}>Ajouter</button>
      </form>
      {docs.length > 0 && <div className="actions"><button type="button" className="bouton" onClick={() => imprimerListe('client')}><Printer {...ICON} />Liste pour le client</button><button type="button" className="bouton" onClick={() => imprimerListe('agence')}><Printer {...ICON} />Suivi pour l'agence</button></div>}
    </>
  );
}

export function Droite({ client, procs, proc, ouvrir }) {
  const { data, remove, reload } = useData();
  const run = useAction();
  const toast = useToast();
  const entree = useRef(null);
  const [envoi, setEnvoi] = useState(null);
  const [supprimer, setSupprimer] = useState(null);
  const pieces = (data.pieces || []).filter((x) => x.clientId === client.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const nomProc = (id) => procs.find((p) => p.id === id)?.nom;
  const envoyer = async (fichiers) => {
    for (const f of fichiers) {
      setEnvoi({ nom: f.name, part: 0 });
      try { await envoyerPiece({ fichier: f, clientId: client.id, procedureId: proc?.id, suivi: (part) => setEnvoi({ nom: f.name, part }) }); toast(`${f.name} ajouté`); } catch (e) { toast(e.message, 'error'); }
    }
    setEnvoi(null);
    await reload();
  };
  const ouvrirPiece = (x) => window.open(urlPiece(x.id), '_blank', 'noopener');
  return (
    <>
      <Section titre="Pièces jointes" action={<button type="button" className="lien" onClick={() => entree.current?.click()}>Ajouter un fichier</button>}>
        <input ref={entree} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" onChange={(e) => { envoyer([...e.target.files]); e.target.value = ''; }} />
        <div className="do-depot" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); envoyer([...e.dataTransfer.files]); }}>
          {envoi ? <p>Envoi de {envoi.nom} : {Math.round(envoi.part * 100)} %</p> : <p className="second">Glissez un fichier ici (PDF, photo, Word, Excel, 10 Mo au plus){proc ? `, il sera rangé avec « ${proc.nom} »` : ''}.</p>}
        </div>
        <ul style={{ marginTop: 6 }}>
          {client.scanPasseport && (
            <li className="piece"><ImageIcon {...ICON} /><span><b>Scan du passeport</b>{client.passeport && <small className="second" style={{ display: 'block' }}>N° {client.passeport}</small>}</span><span /><button type="button" className="lien" onClick={() => ouvrir('scan')}>Voir</button></li>
          )}
          {pieces.map((x) => (
            <li key={x.id} className="piece" data-id={x.id}>
              {/^(jpe?g|png|webp)$/i.test(x.type) ? <ImageIcon {...ICON} /> : <FileText {...ICON} />}
              <span><b>{x.nom}</b><small className="second" style={{ display: 'block' }}>{[nomProc(x.procedureId), fmtDate(x.createdAt?.slice(0, 10)), x.createdBy].filter(Boolean).join(', ')}</small></span>
              <span className="second nb">{taille(x.taille || 0)}</span>
              <span className="actions"><button type="button" className="lien" onClick={() => ouvrirPiece(x)}>Ouvrir</button><button type="button" className="bouton-icone" aria-label={`Supprimer ${x.nom}`} title="Supprimer" onClick={() => setSupprimer(x)}><Trash2 {...ICON} /></button></span>
            </li>
          ))}
        </ul>
        {!pieces.length && !client.scanPasseport && <p className="second">Aucun fichier. Ajoutez les réservations, attestations ou scans reçus par WhatsApp.</p>}
      </Section>
      {supprimer && <Confirm title={`Supprimer ${supprimer.nom} ?`} text="Le fichier est retiré du dossier. Une copie reste dans la sauvegarde du jour." onClose={() => setSupprimer(null)} onConfirm={() => run(() => remove('pieces', supprimer.id), 'Fichier supprimé')} />}
    </>
  );
}
