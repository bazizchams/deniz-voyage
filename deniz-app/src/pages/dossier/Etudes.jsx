// Page « Études » : les candidatures du client (écoles, dates limites, réponses).
import { useData } from '../../lib/store.jsx';
import { fmtDate, daysBetween, todayISO } from '../../lib/format.js';
import { TitrePage, Section, Statut, Fiche } from '../../components/visa.jsx';

const TON = { 'À préparer': '', Envoyée: 'ambre', Admis: 'vert', 'Acompte payé': 'vert', "Liste d'attente": 'ambre', Refusé: 'rouge' };

export function Gauche({ client, ouvrir }) {
  const { data } = useData();
  const jour = todayISO();
  const liste = (data.candidatures || []).filter((x) => x.clientId === client.id).sort((a, b) => (a.dateLimite || '9999').localeCompare(b.dateLimite || '9999'));
  return (
    <>
      <TitrePage sous={[client.niveauEtudes, client.paysVise && `vise ${client.paysVise}`].filter(Boolean).join(', ') || 'Niveau d\'études à renseigner dans la fiche'}
        action={<button type="button" className="lien" onClick={() => ouvrir('candidature')}>Ajouter une candidature</button>}>Candidatures</TitrePage>
      {!liste.length ? <p className="second">Aucune candidature. Ajoutez chaque école visée avec sa date limite : Ma journée vous préviendra deux semaines avant.</p> : (
        <ul className="do-candidatures">
          {liste.map((c) => {
            const n = c.dateLimite ? daysBetween(jour, c.dateLimite) : null;
            const urgent = c.statut === 'À préparer' && n != null && n <= 14;
            return (
              <li key={c.id} data-id={c.id}>
                <button type="button" onClick={() => ouvrir('candidature', { candidature: c })}>
                  <span><b>{c.ecole || 'École à préciser'}</b><small>{[c.formation, c.ville, c.pays].filter(Boolean).join(', ')}</small></span>
                  <span className="fin">
                    <Statut ton={TON[c.statut] || ''}>{c.statut}</Statut>
                    {c.dateLimite && <small className={urgent ? 'rouge' : ''}>{c.statut === 'À préparer' ? (n < 0 ? `limite dépassée depuis ${-n} j` : n === 0 ? 'limite aujourd\'hui' : `limite dans ${n} j, le ${fmtDate(c.dateLimite)}`) : `limite ${fmtDate(c.dateLimite)}`}</small>}
                    {c.dateReponse && <small>réponse le {fmtDate(c.dateReponse)}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function Droite({ client }) {
  const { data } = useData();
  const liste = (data.candidatures || []).filter((x) => x.clientId === client.id);
  const compte = (s) => liste.filter((x) => x.statut === s).length;
  const comptes = (client.comptes || []).filter((x) => /campus|[ée]tude|parcoursup|universit/i.test(x.plateforme || ''));
  return (
    <>
      <Section titre="Où en est-il">
        <Fiche lignes={[['À préparer', compte('À préparer') || ''], ['Envoyées', compte('Envoyée') || ''], ['Admis', compte('Admis') + compte('Acompte payé') || ''], ['Liste d\'attente', compte("Liste d'attente") || ''], ['Refus', compte('Refusé') || '']]} />
        {!liste.length && <p className="second">Les chiffres apparaissent avec la première candidature.</p>}
      </Section>
      <Section titre="Comptes d'études">
        {comptes.length ? <Fiche lignes={comptes.map((x) => [x.plateforme, x.identifiant || 'identifiant à saisir'])} /> : <p className="second">Aucun compte Campus France ou école enregistré. Ajoutez-le avec « Modifier », il apparaîtra aussi dans la page Fiche.</p>}
      </Section>
    </>
  );
}
