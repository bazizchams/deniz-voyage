// Remplit un serveur de test avec des clients fictifs pour vérifier l'interface (toutes les nouveautés de la 2.0).
// Ne sert jamais sur les données réelles de l'agence : le port 5170 est refusé.
// Usage : BASE=http://127.0.0.1:5195 node scripts/demo-seed.cjs   (serveur de test vide, code PIN 1234 pour tous)
const BASE = process.env.BASE || 'http://127.0.0.1:5195';
if (new URL(BASE).port === '5170' || !new URL(BASE).port) { console.error('Refusé : le port 5170 est celui de la vraie application.'); process.exit(1); }

const jetons = {};
const call = async (qui, method, path, body, entetes) => {
  const brut = Buffer.isBuffer(body);
  const r = await fetch(`${BASE}/api/${path}`, { method, headers: { ...(brut ? {} : { 'Content-Type': 'application/json' }), Authorization: `Bearer ${jetons[qui] || ''}`, ...entetes }, body: brut ? body : body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(`${method} ${path} : ${j.error}`);
  return j;
};
// Dates relatives au jour où le script tourne, en heure locale.
const p2 = (n) => String(n).padStart(2, '0');
const d = (jours) => { const x = new Date(); x.setDate(x.getDate() + jours); return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`; };
const mois = (n, jour = 1) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() + n); return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(jour)}`; };

// Petits fichiers valides, fabriqués ici.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const doc = (...l) => l.map((label) => ({ label, fait: true, le: d(-6) }));
const manque = (...l) => l.map((label) => ({ label, fait: false, le: '' }));

(async () => {
  // ---------- Équipe ----------
  const st = await call('', 'GET', 'status');
  if (st.needsSetup) jetons.Amine = (await call('', 'POST', 'setup', { nom: 'Amine', pin: '1234' })).token;
  else jetons.Amine = (await call('', 'POST', 'login', { userId: st.users[0].id, pin: '1234' })).token;
  for (const nom of ['Sonia', 'Karim', 'Nadia']) await call('Amine', 'POST', 'users', { nom, pin: '1234' }).catch(() => {});
  const ids = {};
  for (const u of (await call('', 'GET', 'status')).users) {
    ids[u.nom] = u.id;
    if (!jetons[u.nom]) jetons[u.nom] = (await call('', 'POST', 'login', { userId: u.id, pin: '1234' })).token;
  }
  // Tout le monde vend le catalogue de l'agence, sauf Karim qui a le sien.
  for (const nom of ['Sonia', 'Nadia']) await call('Amine', 'PUT', `users/${ids[nom]}`, { catalogue: ids.Amine });
  await call('Amine', 'PUT', 'settings', { agence: { nom: 'Deniz Voyages', adresse: 'Béjaïa', telephone: '0555 00 00 00', email: 'contact@exemple.dz' } });

  // ---------- Services avec fournisseur ----------
  const docsVisa = ['Passeport', 'Photos', 'Relevé bancaire', 'Attestation de travail', 'Assurance', 'Réservation d\'hôtel'];
  await call('Amine', 'POST', 'services', { categorie: 'Billetterie', nom: 'Billet d\'avion', prixLibre: true, devise: 'DA', avecFournisseur: true });
  await call('Amine', 'POST', 'services', { categorie: 'Hôtels', nom: 'Réservation d\'hôtel', prixLibre: true, devise: '€', avecFournisseur: true, fournisseurDefaut: 'Booking' });
  await call('Karim', 'POST', 'services', { categorie: 'Billetterie', nom: 'Billet d\'avion', prixLibre: true, devise: 'DA', avecFournisseur: true });
  let all = await call('Amine', 'GET', 'all');
  const svc = (n) => all.services.find((s) => s.nom === n && s.ownerId === ids.Amine)?.id;
  await call('Amine', 'PUT', `services/${svc('Visa France')}`, { checklist: docsVisa });

  // ---------- Clients, procédures et versements ----------
  let tel = 10;
  const client = (qui, nom, prenom, ville, paysVise, ins, plus = {}) => call(qui, 'POST', 'clients', {
    nom, prenom, ville, paysVise, dateInscription: d(ins), telephone: `0555 10 20 ${tel++}`, email: `${prenom}.${nom}@exemple.dz`.toLowerCase(), mdpEmail: 'Exemple!2026',
    passeport: `1${String(tel).padStart(8, '0')}`, passeportDelivrance: d(-900), passeportExpiration: d(2700), nationalite: 'Algérienne', niveauEtudes: 'Licence 3', ...plus,
  });
  const proc = (qui, c, service, plus) => call(qui, 'POST', 'procedures', { clientId: c.id, serviceId: svc(service), dateAjout: d(-5), ...plus });
  const verse = (qui, p, montant, jour, mode = 'Espèces', note = '') => call(qui, 'POST', 'paiements', { procedureId: p.id, montant, date: d(jour), mode, note });

  const benali = await client('Amine', 'BENALI', 'Yasmine', 'Béjaïa', 'France', -75, { comptes: [{ plateforme: 'Campus France', identifiant: 'DZ26-118204', motDePasse: 'Exemple#2026' }] });
  // Fournisseur en retard.
  const pBenali = await proc('Amine', benali, 'Billet d\'avion', { prix: 58000, destination: 'Paris', statut: 'En cours', fournisseur: 'Air Algérie', coutFournisseur: 52000, fournisseurAvant: d(-1), compagnie: 'Air Algérie', pnr: 'AH4K7P', emisLe: d(-3), dateDepart: d(21), dateRetour: d(35), dateAjout: d(-10),
    reglementsFournisseur: [{ montant: 10000, date: d(-8), mode: 'Espèces' }] });
  await verse('Amine', pBenali, 58000, -9, 'BaridiMob / CCP');
  const campus = await proc('Amine', benali, 'Procédure Campus France', { statut: 'Accepté', destination: 'Lille', dateAjout: d(-75) });
  await verse('Amine', campus, 5000, -74); await verse('Amine', campus, 5000, -34, 'BaridiMob / CCP');
  await call('Amine', 'POST', 'candidatures', { clientId: benali.id, procedureId: campus.id, ecole: 'Université de Lille', formation: 'Master Informatique', pays: 'France', ville: 'Lille', dateLimite: d(-20), statut: 'Admis', dateReponse: d(-4) });
  await call('Amine', 'POST', 'candidatures', { clientId: benali.id, procedureId: campus.id, ecole: 'Université de Strasbourg', formation: 'Master Informatique', pays: 'France', ville: 'Strasbourg', dateLimite: d(-18), statut: 'Refusé', dateReponse: d(-6) });

  // Billet à émettre aujourd'hui.
  const meziani = await client('Amine', 'MEZIANI', 'Ilyes', 'Tizi Ouzou', 'Turquie', -12);
  await verse('Amine', await proc('Amine', meziani, 'Billet d\'avion', { prix: 74000, destination: 'Istanbul', statut: 'Réservé', fournisseur: 'Turkish Airlines', coutFournisseur: 66000, fournisseurAvant: d(2), compagnie: 'Turkish Airlines', vol: 'TK654', pnr: 'QX7R2L', limiteEmission: `${d(0)}T14:00`, dateDepart: d(12), dateRetour: d(20) }), 74000, 0);

  // Famille : accompagnants, visa, pièces jointes, reçu annulé.
  const hamdi = await client('Sonia', 'HAMDI', 'Amel', 'Béjaïa', 'France', -17, { telephone: '0555 12 34 56' });
  const famille = [
    { nom: 'Hamdi', prenom: 'Samir', lien: 'Conjoint', dateNaissance: '1984-03-12', nationalite: 'Algérienne', passeport: '187654321', passeportDelivrance: d(-2400), passeportExpiration: d(1200), documents: [...doc('Passeport', 'Photos'), ...manque('Relevé bancaire')] },
    { nom: 'Hamdi', prenom: 'Lyna', lien: 'Fille', dateNaissance: '2014-06-02', nationalite: 'Algérienne', passeport: '187654322', passeportDelivrance: d(-1600), passeportExpiration: d(165), documents: [...doc('Passeport'), ...manque('Photos')] },
    { nom: 'Hamdi', prenom: 'Adam', lien: 'Fils', dateNaissance: '2018-09-21', nationalite: 'Algérienne', passeport: '187654323', passeportDelivrance: d(-700), passeportExpiration: d(1060), documents: doc('Passeport', 'Photos') },
  ];
  const visaHamdi = await proc('Sonia', hamdi, 'Visa France', { nom: 'Visa France famille', prix: 96000, destination: 'Paris', statut: 'Rendez-vous fixé', dateRdv: d(0), dateDepart: d(57), dateRetour: d(71), dateAjout: d(-17), voyageurs: famille,
    visa: { centre: 'TLS', numero: 'ALG-26-118204', dates: { rdv: d(-17) }, resultat: '' }, checklist: [...doc('Passeport', 'Photos', 'Assurance', 'Réservation d\'hôtel', 'Relevé bancaire'), ...manque('Attestation de travail')] });
  const billetsHamdi = await proc('Sonia', hamdi, 'Billet d\'avion', { nom: 'Billets Alger-Paris 4 personnes', prix: 248000, destination: 'Paris', statut: 'Réservé', fournisseur: 'Air Algérie', coutFournisseur: 221000, fournisseurAvant: d(6), compagnie: 'Air Algérie', pnr: 'M2T8WD', limiteEmission: `${d(5)}T17:00`, nbVoyageurs: 4, dateDepart: d(57), dateRetour: d(71), dateAjout: d(-9) });
  await verse('Sonia', visaHamdi, 96000, -17);
  await verse('Sonia', billetsHamdi, 160000, -9, 'BaridiMob / CCP');
  const faux = await verse('Sonia', billetsHamdi, 60000, 0);
  await call('Sonia', 'POST', `paiements/${faux.id}/annuler`, { motif: 'Erreur de montant' });
  for (const [nom, contenu] of [['Réservation hôtel.pdf', PDF], ['Assurance famille.pdf', PDF], ['Passeport Lyna.png', PNG]]) {
    await call('Sonia', 'POST', 'pieces', contenu, { 'X-Client': hamdi.id, 'X-Procedure': visaHamdi.id, 'X-Nom': encodeURIComponent(nom) });
  }

  // Hôtel à annuler ce soir, en euros, avec un remboursement.
  const khelifi = await client('Amine', 'KHELIFI', 'Rayan', 'Alger', 'Turquie', -60);
  const hotel = await proc('Amine', khelifi, 'Réservation d\'hôtel', { prix: 620, devise: '€', destination: 'Istanbul', statut: 'Réservé', coutFournisseur: 540, fournisseurAvant: d(4), annulerAvant: `${d(0)}T18:00`, annulerNote: 'Sinon 180 € de frais', dateDepart: d(2), dateRetour: d(9) });
  await verse('Amine', hotel, 450, 0);
  const express = await proc('Amine', khelifi, 'Entrée Express (de A à Z)', { destination: 'Canada', statut: 'En cours', dateAjout: d(-60) });
  const acompte = await verse('Amine', express, 600, -58);
  await call('Amine', 'POST', `paiements/${acompte.id}/rembourser`, { montant: 100, date: d(-20), mode: 'Espèces', note: 'Test de langue annulé' });

  // Candidature à envoyer demain.
  const zerrouki = await client('Sonia', 'ZERROUKI', 'Sarah', 'Béjaïa', 'France', -20);
  const etudes = await proc('Sonia', zerrouki, 'Procédure Campus France', { statut: 'En cours', destination: 'Lille', dateAjout: d(-18) });
  await verse('Sonia', etudes, 15000, -18);
  await call('Sonia', 'POST', 'candidatures', { clientId: zerrouki.id, procedureId: etudes.id, ecole: 'Université de Lille', formation: 'Master Informatique', pays: 'France', ville: 'Lille', dateLimite: d(1), statut: 'À préparer' });
  await call('Sonia', 'POST', 'candidatures', { clientId: zerrouki.id, procedureId: etudes.id, ecole: 'Université de Nantes', formation: 'Master Informatique', pays: 'France', ville: 'Nantes', dateLimite: d(10), statut: 'Envoyée' });

  // Documents manquants avant un rendez-vous.
  const amrani = await client('Nadia', 'AMRANI', 'Lina', 'Oran', 'Italie', -10);
  await verse('Nadia', await proc('Nadia', amrani, 'Visa Italie', { destination: 'Rome', statut: 'Documents manquants', dateRdv: d(3), visa: { centre: 'VFS', numero: 'IT-55210', dates: { rdv: d(-4) }, resultat: '' }, checklist: [...doc('Passeport', 'Photos'), ...manque('Relevé bancaire', 'Assurance')] }), 10000, -9);

  // Impayé ancien, départ proche, et un visa accepté et un refusé pour les statistiques.
  const boudjemaa = await client('Karim', 'BOUDJEMAA', 'Walid', 'Béjaïa', 'Belgique', -150);
  await verse('Karim', await proc('Karim', boudjemaa, 'Admission Belgique', { destination: 'Bruxelles', statut: 'Accepté', prix: 43500, dateAjout: d(-120), dateDepart: d(6) }), 15000, -41);
  await verse('Karim', await proc('Karim', boudjemaa, 'Visa Belgique', { destination: 'Bruxelles', statut: 'Terminé', dateAjout: d(-100), visa: { centre: 'TLS', numero: 'BE-9921', dates: { rdv: d(-95), biometrie: d(-80), depot: d(-80), decision: d(-60), rendu: d(-57) }, resultat: 'accepte' } }), 15000, -100);
  const haddad = await client('Karim', 'HADDAD', 'Nour', 'Béjaïa', 'Espagne', -30, { telephone: '0661 22 33 44', passeportExpiration: d(195) });
  const billet = all.services.find((s) => s.nom === 'Billet d\'avion' && s.ownerId === ids.Karim);
  await verse('Karim', await call('Karim', 'POST', 'procedures', { clientId: haddad.id, serviceId: billet.id, prix: 39000, destination: 'Alicante', statut: 'En cours', fournisseur: 'Vueling', coutFournisseur: 34000, fournisseurAvant: d(1), dateDepart: d(4), dateAjout: d(-25) }), 20000, 0);
  await call('Karim', 'PUT', `procedures/${(await proc('Karim', haddad, 'Visa Allemagne', { destination: 'Berlin', dateAjout: d(-90) })).id}`, { statut: 'Refusé' });

  // Client archivé : ses chiffres comptent, il n'apparaît plus dans les listes de travail.
  const saidi = await client('Sonia', 'SAIDI', 'Meriem', 'Constantine', 'France', -200);
  await verse('Sonia', await proc('Sonia', saidi, 'Rendez-vous TCF', { statut: 'Terminé', dateAjout: d(-200) }), 1000, -199);
  await call('Sonia', 'PUT', `clients/${saidi.id}`, { archive: true });

  // Quelques mois d'activité pour les graphiques.
  const anciens = await client('Amine', 'GROUPE', 'Anciens dossiers', 'Béjaïa', '', -330, { passeport: '', passeportDelivrance: '', passeportExpiration: '' });
  for (let i = 1; i <= 14; i++) {
    const p = await proc('Amine', anciens, i % 3 ? 'Visa France' : 'Admission école', { nom: i % 3 ? 'Visa France' : 'Admission école', destination: ['Paris', 'Lyon', 'Rome'][i % 3], prix: 30000 + i * 2500, dateAjout: mois(-i, 5), statut: i % 5 ? 'Accepté' : 'Refusé', checklist: [] });
    await call('Amine', 'POST', 'paiements', { procedureId: p.id, montant: 30000 + i * 2500, date: mois(-i, 8), mode: i % 2 ? 'Espèces' : 'Virement bancaire' });
  }

  // ---------- Tâches ----------
  await call('Amine', 'POST', 'taches', { titre: 'Rappeler Mme SAIDI pour le relevé de notes', date: d(0), userId: ids.Amine });
  await call('Amine', 'POST', 'taches', { titre: 'Imprimer les billets de la famille HAMDI', date: d(1), heure: '09:30', clientId: hamdi.id, procedureId: billetsHamdi.id, userId: ids.Sonia, note: 'Deux exemplaires' });
  await call('Karim', 'POST', 'taches', { titre: 'Demander le relevé bancaire', date: d(-1), clientId: haddad.id });
  const faite = await call('Sonia', 'POST', 'taches', { titre: 'Appeler TLS pour confirmer le rendez-vous', date: d(-2), clientId: hamdi.id });
  await call('Sonia', 'PUT', `taches/${faite.id}`, { fait: true });

  // ---------- Liste d'attente ----------
  const offre = await call('Amine', 'POST', 'offres', { nom: 'Omra après le Ramadan', description: 'Groupe accompagné, 15 jours, hôtel proche du Haram', periode: 'après le Ramadan', dateEstimee: d(90), prix: 265000, places: 10 });
  const inscrire = (qui, o, qui2, personnes, jour, plus = {}) => call(qui, 'POST', 'inscriptions', { offreId: o.id, ...qui2, personnes, date: d(jour), ...plus });
  await inscrire('Amine', offre, { clientId: benali.id }, 2, -12);
  await inscrire('Sonia', offre, { nom: 'Ouali', prenom: 'Fatima', telephone: '0770 11 22 33' }, 4, -10, { note: 'Avec ses parents' });
  await inscrire('Karim', offre, { nom: 'Ait Saïd', prenom: 'Mourad', telephone: '0661 55 44 33' }, 3, -8);
  await inscrire('Nadia', offre, { nom: 'Belkacem', prenom: 'Zohra', telephone: '0555 98 76 54' }, 2, -3);
  const ouverte = await call('Sonia', 'POST', 'offres', { nom: 'Circuit Turquie de printemps', periode: 'vacances de printemps', prix: 145000, places: 6 });
  const inscrits = [];
  for (const [qui, nom, prenom, tel2, n, jour] of [['Sonia', 'Cherif', 'Lamia', '0770 20 30 40', 2, -20], ['Karim', 'Mansouri', 'Yacine', '0661 20 30 41', 1, -18], ['Amine', 'Lounis', 'Samia', '0555 20 30 42', 3, -15], ['Sonia', 'Touati', 'Réda', '0770 20 30 43', 2, -14]]) inscrits.push(await inscrire(qui, ouverte, { nom, prenom, telephone: tel2 }, n, jour));
  await call('Sonia', 'PUT', `offres/${ouverte.id}`, { etat: 'disponible' });
  await call('Sonia', 'POST', `inscriptions/${inscrits[0].id}/rappel`, { reponse: 'interesse' });
  await call('Sonia', 'POST', `inscriptions/${inscrits[0].id}/convertir`, { prix: 290000 });
  await call('Karim', 'POST', `inscriptions/${inscrits[1].id}/rappel`, { reponse: 'injoignable' });

  // ---------- Argent de l'agence ----------
  const loyer = await call('Amine', 'POST', 'recurrentes', { libelle: 'Loyer du bureau', categorie: 'Loyer', montant: 60000, jour: 5, mode: 'Virement bancaire' });
  await call('Amine', 'POST', 'recurrentes', { libelle: 'Internet', categorie: 'Internet et téléphone', montant: 3600, jour: 12, mode: 'BaridiMob / CCP' });
  await call('Amine', 'POST', 'depenses', { libelle: 'Loyer du bureau', categorie: 'Loyer', montant: 60000, date: mois(0, 1), mode: 'Virement bancaire', recurrenteId: loyer.id });
  await call('Amine', 'POST', 'depenses', { libelle: 'Publicité Facebook', categorie: 'Publicité', montant: 45, devise: '€', date: d(-6), mode: 'Carte' });
  await call('Sonia', 'POST', 'depenses', { libelle: 'Encre imprimante', categorie: 'Fournitures', montant: 3200, date: d(0) });
  await call('Sonia', 'POST', 'retraits', { montant: 1500, date: d(0), note: 'Transport' });
  await call('Karim', 'POST', 'retraits', { montant: 5000, date: d(-3), note: 'Avance' });

  // Clôtures : Karim a fermé aujourd'hui et hier, Sonia hier seulement.
  const fermer = async (qui, jour, ecart = 0, fond = { DA: 10000, '€': 0 }) => {
    const c = await call(qui, 'GET', `cloture?date=${d(jour)}`);
    const lignes = c.lignes.map((l) => ({ mode: l.mode, devise: l.devise, compte: Math.max(0, l.attendu + (l.mode === 'Espèces' ? fond[l.devise] : 0)) + (l.mode === 'Espèces' && l.devise === 'DA' ? ecart : 0) }));
    return call(qui, 'POST', 'clotures', { date: d(jour), fond, lignes, note: ecart ? 'Monnaie rendue à vérifier' : '' });
  };
  await fermer('Sonia', -1);
  await fermer('Karim', -1, -500);
  await fermer('Karim', 0);

  all = await call('Amine', 'GET', 'all');
  console.log(`Données de démonstration créées : ${all.clients.length} clients, ${all.procedures.length} procédures, ${all.paiements.length} reçus, ${all.taches.length} tâches, ${all.candidatures.length} candidatures, ${all.pieces.length} pièces jointes.`);
})().catch((e) => { console.error(e); process.exit(1); });
