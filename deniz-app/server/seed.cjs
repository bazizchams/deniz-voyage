// Catalogue initial, repris de l'onglet « Tarifs » du classeur de l'agence.
const SERVICES = [
  ['Campus France', 'Procédure Campus France', 15000, 'DA', 'Dossier complet Campus France'],
  ['Campus France', 'Préparation entretien', 5000, 'DA', 'Entretien Campus France / consulat'],
  ['Tests de langue', 'Rendez-vous TCF', 3000, 'DA', 'Prise de rendez-vous'],
  ['Tests de langue', 'Rendez-vous TCF / TEF Canada', 5000, 'DA', 'Prise de rendez-vous'],
  ['Tests de langue', 'Rendez-vous IELTS', 4000, 'DA', 'Prise de rendez-vous'],
  ['Admissions', 'Admission Italie (pack de 2)', 30000, 'DA', 'Le prix couvre 2 admissions'],
  ['Admissions', 'Admission Belgique', 30000, 'DA', ''],
  ['Admissions', 'Admission Allemagne', 30000, 'DA', ''],
  ['Admissions', 'Admission école', 30000, 'DA', ''],
  ['Admissions', 'Admission école connectée (procédure parallèle)', 8000, 'DA', 'Prix par admission (8 000 DA chacune)'],
  ['Visas', 'Visa Ausbildung Allemagne', 50000, 'DA', ''],
  ['Visas', 'Visa Italie', 15000, 'DA', ''],
  ['Visas', 'Visa Belgique', 15000, 'DA', ''],
  ['Visas', 'Visa Allemagne', 15000, 'DA', ''],
  ['Visas', 'Visa France', 15000, 'DA', ''],
  ['Canada', 'Visa Canada', 57000, 'DA', ''],
  ['Canada', 'CAQ', 34000, 'DA', "Certificat d'acceptation du Québec"],
  ['Canada', 'Entrée Express (de A à Z)', 1200, '€', "50 % au début de la procédure, 50 % après réception de l'invitation (ITA)"],
  ['Canada', "Déclaration d'intérêt (seule)", 12000, 'DA', "Création du profil / déclaration d'intérêt"],
];

const STATUTS = [
  'Nouveau',
  'Documents manquants',
  'En cours',
  'Déposé',
  'Rendez-vous fixé',
  'Accepté',
  'Refusé',
  'Terminé',
  'Annulé',
];

module.exports = { SERVICES, STATUTS };
