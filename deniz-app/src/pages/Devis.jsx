// Devis : en talons le catalogue (un clic ajoute le service), à gauche les lignes du devis,
// à droite pour qui, le total, le PDF rangé et l'ajout des procédures au dossier du client.
// Le devis en cours reste en mémoire tant que la session est ouverte.
import { useEffect, useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { useData, useView, useAction, go } from '../lib/store.jsx';
import { catalogGroups, isAdmin, phoneMatches } from '../lib/calc.js';
import { money, num, fullName, normalize, pluriel, todayISO, fmtDate } from '../lib/format.js';
import { devisHtml, rangerPdf } from '../lib/pdf.js';
import { Document, TalonsTete, Talons, TalonGroupe, Talon, Section, CaseTampon, TitrePage, dateTampon } from '../components/visa.jsx';
import { Empty, Field, ICON } from '../components/ui.jsx';
import '../css/devis.css';

const CLE = 'deniz.devis';
const VIDE = { lignes: [], remise: '', clientId: '', prospect: '', range: null, ajoute: null };
const lire = () => { try { return { ...VIDE, ...JSON.parse(sessionStorage.getItem(CLE) || '{}') }; } catch { return VIDE; } };
const plat = (s) => normalize(s).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');

export default function Devis({ nouveauClient }) {
  const { data, user, scope, create } = useData();
  const vue = useView();
  const run = useAction();
  const admin = isAdmin(user);
  const [d, setD] = useState(lire);
  const [q, setQ] = useState('');
  const [qc, setQc] = useState('');
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { try { sessionStorage.setItem(CLE, JSON.stringify(d)); } catch { /* rien */ } }, [d]);
  const maj = (x) => setD((v) => ({ ...v, ...x, range: null, ajoute: null }));

  const client = data.clients.find((c) => c.id === d.clientId) || null;
  const owner = client ? client.ownerId : admin && scope !== 'all' ? scope : user.id;
  const groupes = catalogGroups(data, owner).map((g) => ({ ...g, services: g.services.filter((s) => s.actif !== false) })).filter((g) => g.services.length);
  const actifs = groupes.flatMap((g) => g.services);

  const ajouter = (s) => maj({ lignes: [...d.lignes, { key: Math.random().toString(36).slice(2), serviceId: s.id, nom: s.nom, categorie: s.categorie, details: s.details, prix: s.prixLibre ? '' : s.prix, devise: s.devise === '€' ? '€' : 'DA', qte: 1, libre: !!s.prixLibre }] });
  const setLigne = (key, k, v) => maj({ lignes: d.lignes.map((x) => (x.key === key ? { ...x, [k]: v } : x)) });
  const retirer = (key) => maj({ lignes: d.lignes.filter((x) => x.key !== key) });

  const sous = useMemo(() => {
    const t = { DA: 0, '€': 0 };
    d.lignes.forEach((x) => { t[x.devise] += num(x.prix) * (num(x.qte) || 1); });
    return t;
  }, [d.lignes]);
  const r = Math.min(1, Math.max(0, num(d.remise) / 100));
  const devises = ['DA', '€'].filter((x) => sous[x] > 0);
  const pour = client ? fullName(client) : d.prospect.trim();

  // ---------- Talons : le catalogue ----------
  const n = normalize(q.trim());
  const talons = (
    <>
      <TalonsTete titre="Devis" sous="Cliquez un service pour l'ajouter">
        <label className="recherche"><Search {...ICON} /><input type="search" placeholder="Visa, billet, Campus France…" aria-label="Chercher un service" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </TalonsTete>
      <Talons label="Catalogue">
        {groupes.flatMap((g) => {
          const parCat = new Map();
          for (const s of g.services) {
            if (n && !normalize([s.nom, s.categorie, s.details].join(' ')).includes(n)) continue;
            const c = s.categorie || 'Autres';
            if (!parCat.has(c)) parCat.set(c, []);
            parCat.get(c).push(s);
          }
          return [...parCat].flatMap(([c, ss]) => [
            <TalonGroupe key={`${g.ownerId}${c}`}>{groupes.length > 1 ? `${c} · ${g.label}` : c}</TalonGroupe>,
            ...ss.map((s) => {
              const nb = d.lignes.filter((x) => x.serviceId === s.id).reduce((a, x) => a + (num(x.qte) || 1), 0);
              return <Talon key={s.id} dataId={s.id} titre={s.nom} sous={s.prixLibre ? `Prix libre (${s.devise})` : money(s.prix, s.devise)} fin={nb ? <span className="dv-nb">× {nb}</span> : undefined} ton={nb ? 'fait' : ''} onClick={() => ajouter(s)} />;
            }),
          ]);
        })}
        {!actifs.length && <li className="second dv-rien">Aucun service actif. Ajoutez-en dans Services.</li>}
        {actifs.length > 0 && n && !actifs.some((s) => normalize([s.nom, s.categorie, s.details].join(' ')).includes(n)) && <li className="second dv-rien">Aucun service ne correspond.</li>}
      </Talons>
    </>
  );

  // ---------- Page gauche : les lignes ----------
  const gauche = (
    <>
      <TitrePage sous={d.lignes.length ? `${pluriel(d.lignes.length, 'ligne')}, établi le ${fmtDate(todayISO())}, valable 30 jours` : 'Choisissez les services dans la liste de gauche'}
        action={d.lignes.length ? <button type="button" className="lien" onClick={() => setD(VIDE)}>Nouveau devis</button> : null}>Devis{pour ? ` pour ${pour}` : ''}</TitrePage>
      {!d.lignes.length ? <Empty title="Le devis est vide" text="Cliquez un service à gauche : Campus France, visa, billet… Le total se calcule tout seul. Vous pourrez ensuite ranger le devis en PDF ou ajouter les procédures au dossier du client." /> : (
        <table className="table dv-lignes">
          <thead><tr><th>Service</th><th>Qté</th><th>Prix unitaire</th><th>Total</th><th><span className="sr">Retirer</span></th></tr></thead>
          <tbody>
            {d.lignes.map((x) => (
              <tr key={x.key}>
                <td><b>{x.nom}</b>{x.details && <small>{x.details}</small>}</td>
                <td><input className="compte nombre dv-qte" type="number" min="1" value={x.qte} onChange={(e) => setLigne(x.key, 'qte', e.target.value)} aria-label={`Quantité pour ${x.nom}`} /></td>
                <td><span className="dv-prix"><input className="compte nombre" inputMode="decimal" value={x.prix} placeholder={x.libre ? 'à fixer' : ''} onChange={(e) => setLigne(x.key, 'prix', e.target.value)} aria-label={`Prix pour ${x.nom}`} /><span>{x.devise}</span></span></td>
                <td><b>{money(num(x.prix) * (num(x.qte) || 1), x.devise)}</b></td>
                <td style={{ width: 1 }}><button type="button" className="bouton-icone danger" aria-label={`Retirer ${x.nom}`} title="Retirer" onClick={() => retirer(x.key)}><Trash2 {...ICON} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {d.lignes.length > 0 && (
        <div className="dv-remise">
          <Field label="Remise (%)" hint="Appliquée à chaque ligne quand les procédures sont ajoutées au dossier."><input className="nombre" type="number" min="0" max="100" value={d.remise} onChange={(e) => maj({ remise: e.target.value })} /></Field>
        </div>
      )}
    </>
  );

  // ---------- Page droite : pour qui, total, actions ----------
  const t = normalize(qc.trim());
  const trouves = qc.trim().length < 2 ? [] : vue.clients.filter((c) => !c.archive && (normalize([fullName(c), c.numero].join(' ')).includes(t) || phoneMatches(c, qc))).slice(0, 5);
  const libre = d.lignes.find((x) => x.libre && !(num(x.prix) > 0));
  const horsCatalogue = client && d.lignes.find((x) => !actifs.some((s) => s.id === x.serviceId));

  const ranger = async () => {
    setOccupe(true);
    const res = await run(async () => {
      const html = await devisHtml({ lines: d.lignes, remisePct: d.remise, clientName: pour, data, user });
      const nom = `Devis-${(pour || 'client').replace(/[^\p{L}\p{N}]+/gu, '-')}-${todayISO()}.pdf`;
      const out = await rangerPdf({ html, nom, dossier: 'Devis' });
      if (out?.canceled) return null;
      return out;
    }, (out) => (typeof out === 'string' ? `Devis rangé : ${out}` : out?.chemin ? `Devis rangé : ${out.chemin}` : 'Devis prêt'));
    setOccupe(false);
    if (res) setD((v) => ({ ...v, range: todayISO() }));
  };

  const convertir = async () => {
    if (!client) return;
    if (libre) return run(async () => { throw new Error(`Indiquez le prix de « ${libre.nom} » (service à prix libre).`); });
    if (horsCatalogue) return run(async () => { throw new Error(`« ${horsCatalogue.nom} » ne fait pas partie des services proposés à ce client. Retirez-le du devis.`); });
    setOccupe(true);
    const ok = await run(async () => {
      for (const x of d.lignes) {
        for (let i = 0; i < Math.max(1, num(x.qte)); i++) {
          await create('procedures', { clientId: client.id, serviceId: x.serviceId, nom: x.nom, categorie: x.categorie, prix: x.prix, devise: x.devise, remise: Math.round(num(x.prix) * r) });
        }
      }
      return true;
    }, `Procédures ajoutées au dossier de ${fullName(client)}`);
    setOccupe(false);
    if (ok) setD((v) => ({ ...v, ajoute: { clientId: client.id, le: todayISO() } }));
  };

  const ajoute = d.ajoute && d.ajoute.clientId === client?.id;
  const droite = (
    <>
      <Section titre="Pour qui ?">
        {client ? (
          <div className="dv-choisi">
            <div><b>{fullName(client)}</b><span className="second">{[client.numero, client.telephone].filter(Boolean).join(' · ')}</span></div>
            <button type="button" className="lien" onClick={() => maj({ clientId: '' })}>Changer</button>
          </div>
        ) : (
          <>
            <Field label="Client déjà inscrit"><input type="search" value={qc} onChange={(e) => setQc(e.target.value)} placeholder="Nom, téléphone ou DV-…" /></Field>
            {trouves.length > 0 && <ul className="dv-trouves">{trouves.map((c) => <li key={c.id}><button type="button" onClick={() => { maj({ clientId: c.id }); setQc(''); }}><b>{fullName(c)}</b><span>{[c.numero, c.telephone].filter(Boolean).join(' · ')}</span></button></li>)}</ul>}
            <Field label="ou nom du prospect" hint="Facultatif : il apparaît sur le PDF."><input value={d.prospect} onChange={(e) => maj({ prospect: e.target.value })} /></Field>
          </>
        )}
      </Section>
      <Section titre="Total">
        {!devises.length ? <p className="cle dv-cle second">0 DA</p> : devises.map((x) => (
          <div key={x} className="dv-total">
            <table className="releve"><tbody>
              <tr><th>Sous-total</th><td>{money(sous[x], x)}</td></tr>
              {r > 0 && <tr><th>Remise {num(d.remise)} %</th><td>− {money(sous[x] * r, x)}</td></tr>}
            </tbody></table>
            <p className="second">Total à payer{devises.length > 1 ? ` en ${x === '€' ? 'euros' : 'dinars'}` : ''}</p>
            <p className="cle dv-cle">{money(sous[x] * (1 - r), x)}</p>
          </div>
        ))}
        {libre && <p className="ambre">Prix à fixer pour « {libre.nom} ».</p>}
      </Section>
      <CaseTampon fait={!!(ajoute || d.range)}
        tampon={ajoute ? { forme: 'ovale', haut: 'DEVIS', mil: 'ACCEPTÉ', bas: dateTampon(d.ajoute.le) } : { forme: 'rect', haut: 'DEVIS', mil: 'ÉTABLI', bas: dateTampon(d.range || todayISO()) }}
        aide={!d.lignes.length ? 'Ajoutez au moins un service.'
          : ajoute ? 'Les procédures sont dans le dossier : encaissez depuis la page Argent.'
            : client ? 'Rangez le PDF pour le client, puis ajoutez les procédures à son dossier quand il accepte.'
              : 'Rangez le PDF. Si la personne accepte, choisissez-la ou créez son dossier pour ajouter les procédures.'}>
        {d.lignes.length > 0 && <>
          <button type="button" className={`bouton${client ? '' : ' plein'}`} disabled={occupe} onClick={ranger}>Ranger le devis en PDF</button>
          {ajoute ? <button type="button" className="bouton plein" onClick={() => go(`clients/${client.id}/argent`)}>Ouvrir le dossier</button>
            : client ? <button type="button" className="bouton plein" disabled={occupe} onClick={convertir}>Ajouter au dossier</button>
              : <button type="button" className="bouton" onClick={() => { const [nom, ...pr] = d.prospect.trim().split(/\s+/); nouveauClient?.(nom ? { nom: nom.toUpperCase(), prenom: pr.join(' ') } : {}); }}>Créer le dossier client</button>}
        </>}
      </CaseTampon>
    </>
  );

  const ligne = ['DEVIS', ...(pour ? [plat(pour)] : []), ...devises.map((x) => `${Math.round(sous[x] * (1 - r))}<${x === '€' ? 'EUR' : 'DA'}`)];
  return <Document ecran="devis" talons={talons} gauche={gauche} droite={droite} ligne={ligne} cle={client?.id || ''} />;
}
