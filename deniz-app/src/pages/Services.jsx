// Services : le catalogue en talons (par catégorie), à gauche la fiche du service et ses ventes,
// à droite les documents à fournir, que chaque nouvelle procédure reçoit.
// Adresse : #/services/SERVICE. Un catalogue par compte qui vend ses propres services.
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, MoreHorizontal, Search, Trash2 } from 'lucide-react';
import { useData, useAction, go } from '../lib/store.jsx';
import { isAdmin, userName, serviceHasSupplier, deviseDe } from '../lib/calc.js';
import { money, num, fmtDate, fullName, normalize, pluriel, todayISO } from '../lib/format.js';
import { Document, TalonsTete, Talons, TalonGroupe, Talon, Fiche, Section, TitrePage, Statut } from '../components/visa.jsx';
import { Empty, Confirm, Menu, ICON } from '../components/ui.jsx';
import { ServiceForm } from '../components/ServiceForm.jsx';
import '../css/services.css';

const plat = (s) => normalize(s).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');
const labelDe = (x) => (typeof x === 'string' ? x : x?.label || '');

export default function Services({ route }) {
  const { data, user, scope, update, remove } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [serviceId] = route;
  const [q, setQ] = useState('');
  const [fenetre, setFenetre] = useState(null);

  // Catalogues : un par compte qui vend ses propres services.
  const catalogues = data.users.filter((u) => (u.catalogue || u.id) === u.id && (admin || u.id === user.id || data.services.some((s) => s.ownerId === u.id)));
  const monCat = user.catalogue || user.id;
  const parDefaut = admin && scope !== 'all' ? data.users.find((u) => u.id === scope)?.catalogue || scope : monCat;
  const [catChoisi, setCat] = useState(() => { try { return sessionStorage.getItem('deniz.services.cat') || parDefaut; } catch { return parDefaut; } });
  const viaService = data.services.find((s) => s.id === serviceId);
  const cat = viaService ? viaService.ownerId : catalogues.some((u) => u.id === catChoisi) || data.services.some((s) => s.ownerId === catChoisi) ? catChoisi : parDefaut;
  useEffect(() => { try { sessionStorage.setItem('deniz.services.cat', cat); } catch { /* rien */ } }, [cat]);
  const peutModifier = admin || cat === user.id;
  const nomCat = cat === user.id ? 'Mon catalogue' : `Catalogue de ${userName(data, cat) || 'un autre compte'}`;
  const vendeurs = data.users.filter((u) => (u.catalogue || u.id) === cat && u.id !== cat).map((u) => u.nom);

  const ventes = useMemo(() => data.procedures.reduce((m, p) => { (m[p.serviceId] ||= []).push(p); return m; }, {}), [data.procedures]);
  const tous = data.services.filter((s) => s.ownerId === cat).sort((a, b) => (a.categorie || 'Autres').localeCompare(b.categorie || 'Autres', 'fr') || (num(a.ordre) - num(b.ordre)) || a.nom.localeCompare(b.nom, 'fr'));
  const n = normalize(q.trim());
  const liste = tous.filter((s) => !n || normalize(`${s.nom} ${s.categorie} ${s.details}`).includes(n));
  const service = viaService || liste[0] || null;
  const aller = (s) => go(`services/${s?.id || ''}`);

  const talons = (
    <>
      <TalonsTete titre="Services" sous={`${pluriel(tous.filter((s) => s.actif !== false).length, 'service')} en vente${vendeurs.length ? `, vendus aussi par ${vendeurs.join(', ')}` : ''}`}
        action={peutModifier ? <button type="button" className="lien" onClick={() => setFenetre({ type: 'service' })}>Nouveau service</button> : null}>
        {catalogues.length > 1 && (
          <Menu className="bouton se-cat" label="Choisir le catalogue" bouton={<>{nomCat}</>} items={catalogues.map((u) => ({ nom: u.id === user.id ? 'Mon catalogue' : `Catalogue de ${u.nom}`, actif: u.id === cat, onClick: () => { setCat(u.id); go('services'); } }))} />
        )}
        {tous.length > 0 && <label className="recherche"><Search {...ICON} /><input type="search" placeholder="Chercher un service…" aria-label="Chercher un service" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
      </TalonsTete>
      <Talons label="Services">
        {liste.flatMap((s, k) => {
          const c = s.categorie || 'Autres';
          const groupe = k === 0 || (liste[k - 1].categorie || 'Autres') !== c ? [<TalonGroupe key={`g${c}`}>{c}</TalonGroupe>] : [];
          const off = s.actif === false;
          return [...groupe, <Talon key={s.id} dataId={s.id} titre={s.nom} sous={off ? 'Retiré de la vente' : s.prixLibre ? `Prix libre (${s.devise})` : money(s.prix, s.devise)}
            fin={(ventes[s.id] || []).length ? <span className="se-nb">{(ventes[s.id] || []).length}</span> : undefined} ton={off ? 'fait' : ''} actif={s.id === service?.id} onClick={() => aller(s)} />];
        })}
        {n && !liste.length && <li className="second se-rien">Aucun service ne correspond.</li>}
      </Talons>
    </>
  );

  const fermer = () => setFenetre(null);
  const fenetres = (
    <>
      {fenetre?.type === 'service' && <ServiceForm service={fenetre.service} ownerId={cat} onClose={(r) => { fermer(); if (r?.id && !fenetre.service) aller(r); }} />}
      {fenetre?.type === 'supprimer' && ((ventes[fenetre.service.id] || []).length ? (
        <Confirm title={`Retirer « ${fenetre.service.nom} » de la vente ?`} danger={false} confirmLabel="Retirer de la vente"
          text={`Ce service a déjà été vendu ${pluriel(ventes[fenetre.service.id].length, 'fois', 'fois')} : il reste dans les dossiers mais n'apparaîtra plus dans les listes.`}
          onClose={fermer} onConfirm={() => run(() => update('services', fenetre.service.id, { actif: false }, fenetre.service), 'Service retiré de la vente')} />
      ) : (
        <Confirm title={`Supprimer « ${fenetre.service.nom} » ?`} text="Ce service n'a jamais été vendu. Il disparaîtra du catalogue."
          onClose={fermer} onConfirm={async () => { const r = await run(() => remove('services', fenetre.service.id), 'Service supprimé'); if (r) go('services'); return r; }} />
      ))}
    </>
  );

  if (!service) {
    return (
      <>
        <Document ecran="services" talons={talons} ligne={['SERVICES', plat(nomCat)]} large={
          <Empty title={n ? 'Aucun service trouvé' : 'Ce catalogue est vide'}
            text={peutModifier ? 'Ajoutez les services que vend l\'agence : Campus France, visas, billets… Pour un billet ou un hôtel, cochez « Prix libre ».' : `Seul ${userName(data, cat)} ou l'administrateur peut remplir ce catalogue.`}
            action={peutModifier && !n ? <button type="button" className="bouton plein grand" onClick={() => setFenetre({ type: 'service' })}>Ajouter un service</button> : null} />
        } />
        {fenetres}
      </>
    );
  }

  // ---------- Page gauche : la fiche ----------
  const off = service.actif === false;
  const vs = (ventes[service.id] || []).slice().sort((a, b) => String(b.dateAjout || b.createdAt || '').localeCompare(String(a.dateAjout || a.createdAt || '')));
  const ym = todayISO().slice(0, 7);
  const ca = vs.reduce((m, p) => { if (p.statut !== 'Annulé') m[deviseDe(p)] += Math.max(0, num(p.prix) - num(p.remise)); return m; }, { DA: 0, '€': 0 });
  const ceMois = vs.filter((p) => String(p.dateAjout || '').startsWith(ym)).length;
  const basculer = () => run(() => update('services', service.id, { actif: off }, service), off ? 'Service remis en vente' : 'Service retiré de la vente');
  const gauche = (
    <>
      <TitrePage sous={[service.categorie || 'Autres', nomCat].join(' · ')}>{service.nom}</TitrePage>
      <div className="se-prix">
        <p className="cle">{service.prixLibre ? 'Prix libre' : money(service.prix, service.devise)}</p>
        <Statut ton={off ? '' : 'vert'}>{off ? 'Retiré de la vente' : 'En vente'}</Statut>
      </div>
      <Fiche lignes={[
        ['Devise', service.devise === '€' ? 'Euros (€)' : 'Dinars (DA)'],
        ['Fournisseur', serviceHasSupplier(service) ? (service.fournisseurDefaut ? `À payer, d'habitude ${service.fournisseurDefaut}` : 'À payer à chaque vente') : 'Aucun'],
        ['Vendu', vs.length ? `${pluriel(vs.length, 'fois', 'fois')}${ceMois ? `, dont ${ceMois} ce mois-ci` : ''}` : 'Jamais'],
        ['Chiffre d\'affaires', vs.length ? ['DA', '€'].filter((d) => ca[d] > 0).map((d) => money(ca[d], d)).join(' et ') || money(0, service.devise) : null],
      ]} />
      {service.details && <p className="se-details">{service.details}</p>}
      {peutModifier ? (
        <div className="actions" style={{ marginTop: 16 }}>
          <button type="button" className="bouton plein" onClick={() => setFenetre({ type: 'service', service })}>Modifier</button>
          <button type="button" className="bouton" onClick={basculer}>{off ? 'Remettre en vente' : 'Retirer de la vente'}</button>
          <Menu className="bouton-icone" label={`Actions sur ${service.nom}`} bouton={<MoreHorizontal {...ICON} />} items={[
            { nom: vs.length ? 'Supprimer (déjà vendu : sera retiré de la vente)' : 'Supprimer le service', danger: true, onClick: () => setFenetre({ type: 'supprimer', service }) },
          ]} />
        </div>
      ) : <p className="second" style={{ marginTop: 16 }}>Vous pouvez vendre ce service à vos clients. Seul {userName(data, cat)} ou l'administrateur peut le modifier.</p>}
      <Section titre="Dernières ventes" sous={vs.length > 6 ? `Les 6 plus récentes sur ${vs.length}` : undefined}>
        {!vs.length ? <p className="second">Pas encore vendu.</p> : (
          <ul className="mvt">{vs.slice(0, 6).map((p) => {
            const c = data.clients.find((x) => x.id === p.clientId);
            return (
              <li key={p.id} data-id={p.id}>
                <div><button type="button" className="lien" onClick={() => c && go(`clients/${c.id}/voyage/${p.id}`)}>{c ? fullName(c) : 'Client'}</button><small>{[fmtDate(p.dateAjout), p.statut, admin && c && userName(data, c.ownerId)].filter(Boolean).join(', ')}</small></div>
                <span className="m">{money(Math.max(0, num(p.prix) - num(p.remise)), deviseDe(p))}</span>
              </li>
            );
          })}</ul>
        )}
      </Section>
    </>
  );

  return (
    <>
      <Document ecran="services" talons={talons} cle={service.id} gauche={gauche}
        droite={<Documents key={`${service.id}${service.updatedAt || ''}`} service={service} peutModifier={peutModifier} />}
        ligne={['SERVICES', plat(service.nom), service.prixLibre ? 'PRIX<LIBRE' : `${Math.round(num(service.prix))}<${service.devise === '€' ? 'EUR' : 'DA'}`]} />
      {fenetres}
    </>
  );
}

// Page droite : la liste des documents à fournir, modifiable sur place.
function Documents({ service, peutModifier }) {
  const { update } = useData();
  const run = useAction();
  const depart = (service.checklist || []).map(labelDe).filter(Boolean);
  const [liste, setListe] = useState(depart);
  const [nouveau, setNouveau] = useState('');
  const [occupe, setOccupe] = useState(false);
  const change = liste.join('\n') !== depart.join('\n');
  const ajouter = () => { const t = nouveau.trim(); if (!t) return; setListe((l) => [...l, t]); setNouveau(''); };
  const bouger = (i, d) => setListe((l) => { const c = l.slice(); [c[i], c[i + d]] = [c[i + d], c[i]]; return c; });
  const enregistrer = async () => {
    setOccupe(true);
    await run(() => update('services', service.id, { checklist: liste }, service), 'Documents à fournir enregistrés');
    setOccupe(false);
  };
  return (
    <>
      <h2 className="titre-page se-titre">Documents à fournir</h2>
      <p className="second">Chaque nouvelle procédure « {service.nom} » reçoit cette liste. Les dossiers déjà ouverts ne changent pas.</p>
      {!liste.length ? <p className="se-vide">Aucun document dans la liste.</p> : (
        <ol className="se-docs">
          {liste.map((x, i) => (
            <li key={`${i}${x}`}>
              <span className="se-num">{i + 1}</span>
              <span className="se-label">{x}</span>
              {peutModifier && (
                <span className="se-outils">
                  <button type="button" className="bouton-icone" disabled={i === 0} aria-label={`Monter ${x}`} title="Monter" onClick={() => bouger(i, -1)}><ArrowUp {...ICON} /></button>
                  <button type="button" className="bouton-icone" disabled={i === liste.length - 1} aria-label={`Descendre ${x}`} title="Descendre" onClick={() => bouger(i, 1)}><ArrowDown {...ICON} /></button>
                  <button type="button" className="bouton-icone danger" aria-label={`Retirer ${x}`} title="Retirer" onClick={() => setListe((l) => l.filter((_, j) => j !== i))}><Trash2 {...ICON} /></button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      {peutModifier && (
        <>
          <form className="se-ajout" onSubmit={(e) => { e.preventDefault(); ajouter(); }}>
            <label className="champ"><span>Ajouter un document</span><input value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Relevé bancaire des 3 derniers mois" /></label>
            <button type="submit" className="bouton" disabled={!nouveau.trim()}>Ajouter</button>
          </form>
          {change && (
            <div className="actions se-enreg">
              <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>Enregistrer la liste</button>
              <button type="button" className="bouton" onClick={() => setListe(depart)}>Annuler les changements</button>
            </div>
          )}
        </>
      )}
    </>
  );
}
