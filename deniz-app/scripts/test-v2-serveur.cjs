// Tests du serveur 2.0 et des calculs de l'interface (docs/v2/CAHIER-TECHNIQUE.md).
// Usage : node scripts/test-v2-serveur.cjs
// Démarre lui-même le serveur sur le port 5193 (127.0.0.1 seulement), avec des données jetables dans %TEMP%.
// Code de sortie différent de 0 si une vérification échoue.
process.env.DENIZ_SANS_DECOUVERTE = '1';
const assert = require('assert/strict');
const crypto = require('crypto');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
require('exceljs'); // chargé d'avance : son chargement bloque assez longtemps pour couper une connexion en attente
const { startServer } = require('../server/server.cjs');
const { migrate } = require('../server/donnees.cjs');
const serveurCalculs = require('../server/calculs.cjs');

const PORT = 5193;
const BASE = `http://127.0.0.1:${PORT}`;
const RACINE = fs.mkdtempSync(path.join(os.tmpdir(), 'deniz-test-v2-'));
const dossier = (n) => { const d = path.join(RACINE, n); fs.mkdirSync(d, { recursive: true }); return d; };
let reussis = 0;
const echecs = [];
let srv = null;

async function test(nom, fn) {
  try { await fn(); reussis += 1; console.log(`OK     ${nom}`); } catch (e) { echecs.push(nom); console.log(`ÉCHEC  ${nom}\n       ${String(e.stack || e).split('\n').slice(0, 6).join('\n       ')}`); }
}
const titre = (t) => console.log(`\n== ${t}`);

// ---------- Aides ----------
async function req(jeton, method, chemin, corps, entetes = {}) {
  const brut = Buffer.isBuffer(corps);
  const r = await fetch(`${BASE}/api/${chemin}`, { method, headers: { ...(corps !== undefined && !brut ? { 'Content-Type': 'application/json' } : {}), ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), ...entetes }, body: corps === undefined ? undefined : brut ? corps : JSON.stringify(corps) });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null;
  try { json = JSON.parse(buf.toString('utf8')); } catch {}
  return { status: r.status, json, buf, headers: r.headers };
}
async function ok(jeton, method, chemin, corps, entetes) {
  const r = await req(jeton, method, chemin, corps, entetes);
  assert.equal(r.status, 200, `${method} ${chemin} → ${r.status} ${r.json?.error || ''}`);
  return r.json;
}
async function refuse(status, motif, jeton, method, chemin, corps, entetes) {
  const r = await req(jeton, method, chemin, corps, entetes);
  assert.equal(r.status, status, `${method} ${chemin} devait être refusé (${status}) → ${r.status} ${JSON.stringify(r.json)?.slice(0, 200)}`);
  if (motif) assert.match(r.json.error, motif);
  return r.json;
}
const demarrer = async (dataDir, plus = {}) => { srv = await startServer({ dataDir, port: PORT, host: '127.0.0.1', version: '2.0.0', lecteurs: () => [], ...plus }); return srv; };
const arreter = async () => { if (srv) { await srv.sauvegardes?.attendre(); srv.close(); srv = null; } await new Promise((r) => setTimeout(r, 60)); };
const p2 = (n) => String(n).padStart(2, '0');
const jour = (n = 0, base = new Date()) => { const x = new Date(base); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`; };
const base = () => srv.store.db;
const chercher = (col, id) => base()[col].find((x) => x.id === id);
const vieillir = (col, id) => { chercher(col, id).createdAt = new Date(Date.now() - 25 * 3600e3).toISOString(); };
// Simule un disque plein au moment d'enregistrer la base.
async function disquePlein(fn) {
  const vrai = fs.renameSync;
  fs.renameSync = (a, b) => { if (String(b).endsWith('donnees.json')) { const e = new Error('disque plein'); e.code = 'ENOSPC'; throw e; } return vrai(a, b); };
  try { return await fn(); } finally { fs.renameSync = vrai; }
}

const PDF = Buffer.from('%PDF-1.4\n%fictif\n%%EOF\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 '), Buffer.alloc(10)]);
const OLE = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(40)]);
const ZIP = (d) => Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from(`....[Content_Types].xml....${d}document.xml`)]);
const envoyer = (jeton, contenu, nom, clientId, procedureId) => req(jeton, 'POST', 'pieces', contenu, { 'X-Client': clientId, ...(procedureId ? { 'X-Procedure': procedureId } : {}), 'X-Nom': encodeURIComponent(nom) });
const fichiersDe = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
const ligne = (c, mode, devise) => c.lignes.find((l) => l.mode === mode && l.devise === devise);

// Équipe de test : un administrateur et deux agents, chacun avec un client et une procédure.
async function equipe() {
  const t = {};
  t.admin = (await ok('', 'POST', 'setup', { nom: 'Amine', pin: '1234' })).token;
  for (const nom of ['Sonia', 'Karim']) {
    t[`${nom}Id`] = (await ok(t.admin, 'POST', 'users', { nom, pin: '1234' })).id;
    t[nom] = (await ok('', 'POST', 'login', { userId: t[`${nom}Id`], pin: '1234' })).token;
    t[`${nom}C`] = await ok(t[nom], 'POST', 'clients', { nom: `client ${nom}`, telephone: '0555 00 00 00' });
    t[`${nom}P`] = await ok(t[nom], 'POST', 'procedures', { clientId: t[`${nom}C`].id, nom: 'Visa France', prix: 30000, devise: 'DA' });
  }
  t.adminId = base().users.find((u) => u.nom === 'Amine').id;
  return t;
}

(async () => {
  await new Promise((resolve, reject) => {
    const s = require('net').createServer().once('error', () => reject(new Error(`Le port ${PORT} est déjà pris : fermez l'autre test.`))).listen(PORT, '127.0.0.1', () => s.close(resolve));
  });

  // ======================================================================
  titre('Migration d\'une base 1.4');
  const d14 = dossier('migration');
  let avantTexte; let avant; let jeton14; let t14;
  await test('une base est créée par le serveur 1.4 archivé (découverte réseau neutralisée)', async () => {
    const vrai = dgram.createSocket;
    dgram.createSocket = () => ({ on() {}, bind() {}, send() {}, close() {} });
    try {
      const vieux = require('../archives/v1.4.0/server/server.cjs');
      const s = await vieux.startServer({ dataDir: d14, port: PORT, host: '127.0.0.1' });
      jeton14 = (await ok('', 'POST', 'setup', { nom: 'Amine', pin: '1234' })).token;
      const karim = await ok(jeton14, 'POST', 'users', { nom: 'Karim', pin: '4321' });
      t14 = (await ok('', 'POST', 'login', { userId: karim.id, pin: '4321' })).token;
      const c = await ok(jeton14, 'POST', 'clients', { nom: 'Bénali', prenom: 'Yasmine', telephone: '0555 12 34 56', passeport: '123', passeportExpiration: '2031-02-03', comptes: [{ plateforme: 'Campus France', identifiant: 'x', motDePasse: 'é"\\<' }] });
      const c2 = await ok(t14, 'POST', 'clients', { nom: 'Meziani' });
      const p = await ok(jeton14, 'POST', 'procedures', { clientId: c.id, nom: 'Billet', prix: 58000.5, remise: 500, devise: 'DA', coutFournisseur: 41000, nbVoyageurs: 3, checklist: [{ label: 'Passeport', fait: true }], reglementsFournisseur: [{ montant: 1000, mode: 'Espèces' }] });
      const p3 = await ok(t14, 'POST', 'procedures', { clientId: c2.id, nom: 'Hôtel', prix: 300, devise: '€', statut: 'Annulé' });
      for (const [jt, id, m] of [[jeton14, p.id, 20000], [jeton14, p.id, 1500.25], [t14, p3.id, 120]]) await ok(jt, 'POST', 'paiements', { procedureId: id, montant: m });
      await ok(t14, 'POST', 'retraits', { montant: 700, note: 'Repas' });
      await ok(jeton14, 'POST', `clients/${c.id}/scan`, { image: `data:image/jpeg;base64,${JPG.toString('base64')}` });
      s.close();
      await new Promise((r) => setTimeout(r, 60));
    } finally { dgram.createSocket = vrai; }
    avantTexte = fs.readFileSync(path.join(d14, 'donnees.json'), 'utf8');
    avant = JSON.parse(avantTexte);
    assert.equal(avant.schema, 2);
    assert.equal(avant.paiements.length, 3);
  });
  await demarrer(d14);
  await test('aucune valeur de la 1.4 n\'est perdue ni changée', async () => {
    const apres = JSON.parse(fs.readFileSync(path.join(d14, 'donnees.json'), 'utf8'));
    const contient = (a, b, ou) => {
      if (Array.isArray(a)) { assert.equal(b.length, a.length + (ou === 'settings.modeles' ? 1 : 0), ou); a.forEach((x, i) => contient(x, b[i], `${ou}[${i}]`)); } else if (a && typeof a === 'object') for (const k of Object.keys(a)) contient(a[k], b?.[k], `${ou}.${k}`);
      else assert.equal(b, a, ou);
    };
    for (const k of Object.keys(avant)) if (!['schema', 'rev'].includes(k)) contient(avant[k], apres[k], k);
    assert.equal(apres.schema, 3);
    for (const k of ['candidatures', 'taches', 'depenses', 'recurrentes', 'clotures', 'pieces', 'offres', 'inscriptions']) assert.deepEqual(apres[k], []);
    assert.ok(apres.clients.every((c) => c.archive === false));
    assert.ok(apres.procedures.every((p) => p.destination === '' && p.visa === null && Array.isArray(p.voyageurs)));
    assert.deepEqual(apres.counters.remboursement, {});
  });
  await test('l\'original est copié à l\'identique dans avant-2.0-<date>.json, une seule fois', async () => {
    const copie = path.join(d14, 'sauvegardes', `avant-2.0-${jour()}.json`);
    assert.equal(fs.readFileSync(copie, 'utf8'), avantTexte);
    await arreter(); await demarrer(d14);
    assert.equal(fichiersDe(path.join(d14, 'sauvegardes')).filter((f) => f.startsWith('avant-2.0')).length, 1);
  });
  await test('les totaux sont les mêmes qu\'en 1.4', async () => {
    for (const p of avant.procedures) {
      const paye = avant.paiements.filter((v) => v.procedureId === p.id).reduce((s, v) => s + v.montant, 0);
      const r = serveurCalculs.procTotals(chercher('procedures', p.id), base().paiements);
      assert.equal(r.paye, paye);
      assert.equal(r.du, p.statut === 'Annulé' ? paye : p.prix - p.remise);
    }
  });
  await test('la migration est idempotente', () => {
    const une = migrate(JSON.parse(avantTexte));
    assert.deepEqual(migrate(JSON.parse(JSON.stringify(une))), une);
  });
  await test('le message « disponible » est ajouté une seule fois, sans toucher aux autres modèles', async () => {
    const perso = JSON.parse(avantTexte); perso.settings.modeles = [{ id: 'impaye', titre: 'Mon texte', texte: 'à moi' }];
    const une = migrate(perso);
    assert.deepEqual(une.settings.modeles.map((m) => m.id), ['impaye', 'disponible']); assert.equal(une.settings.modeles[0].texte, 'à moi');
    assert.match(une.settings.modeles[1].texte, /\{offre\} est maintenant disponible/);
    une.settings.modeles = une.settings.modeles.slice(0, 1);
    assert.equal(migrate(une).settings.modeles.length, 1, 'supprimé par l\'utilisateur : il ne revient pas');
  });
  await test('les postes restent connectés et la numérotation continue', async () => {
    assert.equal((await ok(jeton14, 'GET', 'me')).nom, 'Amine');
    const v = await ok(jeton14, 'POST', 'paiements', { procedureId: avant.procedures[0].id, montant: 10 });
    assert.equal(v.recu, `R-${jour().slice(0, 4)}-0004`);
    assert.equal((await ok(t14, 'POST', 'clients', { nom: 'Suite' })).numero, 'DV-0003');
  });
  await test('les scans déjà présents sont maintenant sauvegardés', async () => {
    await ok(jeton14, 'POST', 'backup');
    assert.equal(fichiersDe(path.join(d14, 'sauvegardes', 'scans')).length, 1);
  });
  await test('si la copie avant-2.0 est impossible, la base n\'est pas touchée', async () => {
    await arreter();
    const d = dossier('migration-bloquee');
    fs.writeFileSync(path.join(d, 'donnees.json'), avantTexte);
    fs.writeFileSync(path.join(d, 'sauvegardes'), 'un fichier à la place du dossier');
    await assert.rejects(async () => demarrer(d));
    assert.equal(fs.readFileSync(path.join(d, 'donnees.json'), 'utf8'), avantTexte);
  });
  await test('un fichier abîmé repart de la dernière sauvegarde valide', async () => {
    const d = dossier('abime');
    fs.mkdirSync(path.join(d, 'sauvegardes'));
    fs.writeFileSync(path.join(d, 'sauvegardes', 'sauvegarde-2026-01-01.json'), avantTexte);
    fs.writeFileSync(path.join(d, 'sauvegardes', 'sauvegarde-2026-01-02.json'), '{}');
    fs.writeFileSync(path.join(d, 'donnees.json'), Buffer.alloc(500));
    await demarrer(d);
    assert.equal(base().clients.length, 2);
    assert.ok(fichiersDe(d).some((f) => f.includes('-abime-')));
    await arreter();
  });
  await test('une base d\'une version plus récente est refusée sans être modifiée', async () => {
    const d = dossier('futur');
    const texte = JSON.stringify({ ...avant, schema: 99 });
    fs.writeFileSync(path.join(d, 'donnees.json'), texte);
    await assert.rejects(async () => demarrer(d), /plus récente/);
    assert.equal(fs.readFileSync(path.join(d, 'donnees.json'), 'utf8'), texte);
  });

  // ======================================================================
  titre('Routes existantes : mêmes réponses que la 1.4');
  await test('le même scénario donne les mêmes réponses sur le serveur 1.4 et sur le 2.0', async () => {
    // Identifiants, dates et jetons changent à chaque passage : remplacés par leur ordre d'apparition.
    const jouer = async (lancer, dir) => {
      const serveur = await lancer(dir);
      const vus = new Map(); const out = [];
      const net = (v, k) => {
        if (Array.isArray(v)) return v.map((x) => net(x));
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([c, x]) => [net(c), net(x, c)]));
        if (typeof v !== 'string') return k === 'rev' ? 0 : v;
        if (/^[a-f0-9]{16}$|^[a-f0-9]{48}$/.test(v)) { if (!vus.has(v)) vus.set(v, `#${vus.size}`); return vus.get(v); }
        return v.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'INSTANT').replace(/[a-f0-9]{16}-\d{13}\.jpg/, 'SCAN').split(dir).join('DOSSIER');
      };
      const go = async (j, m, ch, corps) => { const r = await req(j, m, ch, corps); out.push({ appel: `${m} ${ch.replace(/[a-f0-9]{16}/g, 'id')} ${JSON.stringify(corps || '').slice(0, 80)}`, status: r.status, rep: net(r.json) }); return r.json; };
      try {
        const a = (await go('', 'POST', 'setup', { nom: 'Amine', pin: '1234' })).token;
        await go('', 'POST', 'setup', { nom: 'X', pin: '1234' });
        const k = await go(a, 'POST', 'users', { nom: 'Karim', pin: '1234' });
        await go(a, 'POST', 'users', { nom: 'karim', pin: '1234' }); await go(a, 'POST', 'users', { nom: 'Y', pin: '12' });
        await go('', 'POST', 'login', { userId: k.id, pin: '0000' });
        const b = (await go('', 'POST', 'login', { userId: k.id, pin: '1234' })).token;
        const c = await go(a, 'POST', 'clients', { nom: 'Bénali', prenom: 'Y', telephone: '0555123456', passeport: 'AB123' });
        const d = await go(b, 'POST', 'clients', { nom: 'Meziani', whatsapp: '+213555123456' });
        await go(a, 'POST', 'clients', {}); await go(a, 'POST', 'clients', { nom: 'x', passeportExpiration: 'demain' });
        await go(b, 'GET', 'doublons?tel=00213555123456&passeport=ab123'); await go(b, 'GET', `clients/${c.id}/scan`);
        const sv = await go(b, 'POST', 'services', { nom: 'Billet', prixLibre: true, checklist: ['Passeport'], fournisseurDefaut: 'AH' });
        await go(b, 'POST', 'services', {}); await go(b, 'PUT', `services/${sv.id}`, { details: 'ok' }); await go(a, 'PUT', `services/${sv.id}`, { ordre: 3 });
        await go(b, 'POST', 'procedures', { clientId: d.id, serviceId: sv.id });
        const p = await go(b, 'POST', 'procedures', { clientId: d.id, serviceId: sv.id, prix: '58 000,50', remise: 500, annulerAvant: '2026-12-19T18:00', pnr: 'ab1' });
        await go(b, 'POST', 'procedures', { clientId: c.id, nom: 'X' }); await go(b, 'POST', 'procedures', { clientId: d.id }); await go(b, 'POST', 'procedures', { clientId: d.id, nom: 'X', devise: '$' });
        for (const corps of [{ statut: 'Réservé' }, { annulationEtat: 'annule' }, { annulationEtat: '' }, { annulationEtat: 'oui' }, { coutFournisseur: 41000, reglementsFournisseur: [{ id: 'r1', montant: 100, date: '2026-12-01' }] }, { reglementsFournisseur: [{ montant: 0 }] }, { limiteEmission: 'x' }, { nbVoyageurs: 0 }, { emisLe: '2026-12-02' }]) await go(b, 'PUT', `procedures/${p.id}`, corps);
        const v = await go(b, 'POST', 'paiements', { procedureId: p.id, montant: 20000, date: '2026-12-02' });
        await go(b, 'POST', 'paiements', { procedureId: p.id, montant: 0 }); await go(b, 'POST', 'paiements', { montant: 5 }); await go(b, 'POST', 'paiements', { procedureId: p.id, montant: 5, date: 'x' });
        await go(b, 'PUT', `paiements/${v.id}`, { montant: 21000, mode: 'Carte', procedureId: 'autre' });
        const r = await go(b, 'POST', 'retraits', { montant: 700, note: 'Repas', userId: 'autre', date: '2026-12-02' });
        await go(b, 'PUT', `retraits/${r.id}`, { montant: 800 }); await go(b, 'DELETE', `retraits/${r.id}`); await go(b, 'DELETE', `retraits/${r.id}`);
        await go(b, 'PUT', `procedures/${p.id}`, { devise: '€' });
        const q = await go(b, 'POST', 'procedures', { clientId: d.id, nom: 'À supprimer', prix: 10 }); await go(b, 'DELETE', `procedures/${q.id}`);
        const z = await go(b, 'POST', 'clients', { nom: 'À supprimer' }); await go(a, 'PUT', `clients/${z.id}`, { ownerId: k.id, ville: 'Alger' }); await go(b, 'DELETE', `clients/${z.id}`);
        for (const [m, ch, corps] of [['PUT', `clients/${c.id}`, { ville: 'x' }], ['DELETE', `clients/${c.id}`], ['GET', 'journal'], ['PUT', 'settings', {}], ['PUT', `users/${k.id}`, { pin: '4321', nom: 'Z', role: 'admin' }], ['DELETE', `users/${k.id}`], ['GET', 'inconnu'], ['PUT', 'clients/inconnu', {}], ['GET', 'me']]) await go(b, m, ch, corps);
        await go(a, 'PUT', 'settings', { agence: { nom: 'Deniz', pirate: 1 }, delaiRelance: 10, alertesHeures: [3, 48, -1], backupKeep: 5, statuts: ['Un'], statutsParCatalogue: { [k.id]: ['Deux', 'Deux'] }, modeles: [{ id: 'm', titre: 'T', texte: 'x' }, { titre: '' }] });
        await go(a, 'PUT', 'settings', { agence: 3 }); await go(a, 'PUT', `users/${k.id}`, { actif: false }); await go(b, 'GET', 'me'); await go(a, 'PUT', `users/${k.id}`, { actif: true });
        await go(a, 'PUT', `users/${k.id}`, { catalogue: 'inconnu' }); await go(a, 'DELETE', `users/${k.id}`); await go(a, 'POST', `clients/${c.id}/scan`, { image: 'x' });
        await go(a, 'POST', `clients/${c.id}/scan`, { image: `data:image/png;base64,${PNG.toString('base64')}` }); await go(a, 'DELETE', `clients/${c.id}/scan`);
        await go(b, 'GET', 'all'); await go(a, 'GET', 'all'); await go('', 'GET', 'status'); await go(a, 'POST', 'logout'); await go(a, 'GET', 'me');
      } finally { if (serveur.sauvegardes) await serveur.sauvegardes.attendre(); serveur.close(); await new Promise((x) => setTimeout(x, 60)); }
      return out;
    };
    const vrai = dgram.createSocket;
    dgram.createSocket = () => ({ on() {}, bind() {}, send() {}, close() {} });
    let ancien; let neuf;
    try {
      const vieux = require('../archives/v1.4.0/server/server.cjs');
      ancien = await jouer((dataDir) => vieux.startServer({ dataDir, port: PORT, host: '127.0.0.1' }), dossier('compare-14'));
      neuf = await jouer((dataDir) => startServer({ dataDir, port: PORT, host: '127.0.0.1', lecteurs: () => [] }), dossier('compare-20'));
    } finally { dgram.createSocket = vrai; }
    // Tout ce que répondait la 1.4 doit être là ; la 2.0 peut seulement ajouter des champs.
    const inclus = (x, y, ou) => {
      if (Array.isArray(x)) { assert.equal(y?.length, x.length, ou); x.forEach((e, i) => inclus(e, y[i], `${ou}[${i}]`)); } else if (x && typeof x === 'object') for (const k of Object.keys(x)) inclus(x[k], y?.[k], `${ou}.${k}`);
      else assert.equal(y, x, ou);
    };
    assert.equal(neuf.length, ancien.length); assert.ok(ancien.length > 60);
    ancien.forEach((x, i) => { assert.equal(neuf[i].status, x.status, `${x.appel} : ${JSON.stringify(neuf[i].rep)}`); inclus(x.rep, neuf[i].rep, x.appel); });
  });

  // ======================================================================
  const d1 = dossier('principal');
  const maj = dossier('installateur');
  fs.writeFileSync(path.join(maj, 'Installer-Deniz-Voyages-Gestion-2.0.0.exe'), 'contenu fictif');
  fs.writeFileSync(path.join(maj, 'secret.txt'), 'non');
  await demarrer(d1, { installateurDir: maj });
  const t = await equipe();

  titre('Procédures : destination, accompagnants, visa');
  let proc;
  await test('destination, accompagnants et visa sont enregistrés et nettoyés', async () => {
    proc = await ok(t.Sonia, 'POST', 'procedures', { clientId: t.SoniaC.id, nom: 'Visa France famille', prix: 1000, destination: ` ${'x'.repeat(100)}`, nbVoyageurs: 1,
      voyageurs: [{ nom: 'hamdi', prenom: 'Lyna', lien: 'Fille', dateNaissance: '2014-06-02', passeportDelivrance: '2022-06-02', passeportExpiration: '2027-06-02', documents: [{ label: 'Photo', fait: false }, { label: 'Passeport', fait: true }], pirate: 1 }, { nom: '', prenom: '' }],
      visa: { centre: 'TLS', numero: 'ALG-1', dates: { rdv: '2026-12-02', autre: 'x' }, resultat: '' } });
    assert.equal(proc.destination.length, 80);
    assert.equal(proc.voyageurs.length, 1, 'la ligne vide est ignorée');
    assert.equal(proc.voyageurs[0].nom, 'HAMDI');
    assert.ok(proc.voyageurs[0].id);
    assert.equal(proc.voyageurs[0].pirate, undefined);
    assert.equal(proc.voyageurs[0].documents[0].le, '');
    assert.equal(proc.voyageurs[0].documents[1].le, jour());
    assert.equal(proc.nbVoyageurs, 2, 'au moins 1 + accompagnants');
    assert.deepEqual(proc.visa, { centre: 'TLS', numero: 'ALG-1', dates: { rdv: '2026-12-02', biometrie: '', depot: '', decision: '', rendu: '' }, resultat: '' });
    assert.equal(proc.createdById, t.SoniaId);
  });
  await test('le nombre de voyageurs reste saisissable mais jamais trop petit', async () => {
    assert.equal((await ok(t.Sonia, 'PUT', `procedures/${proc.id}`, { nbVoyageurs: 5 })).nbVoyageurs, 5);
    assert.equal((await ok(t.Sonia, 'PUT', `procedures/${proc.id}`, { nbVoyageurs: 1 })).nbVoyageurs, 2);
    const ids = (await ok(t.Sonia, 'PUT', `procedures/${proc.id}`, { voyageurs: [...proc.voyageurs, { id: proc.voyageurs[0].id, nom: 'Adam' }] })).voyageurs.map((v) => v.id);
    assert.equal(new Set(ids).size, 2, 'deux personnes n\'ont jamais le même identifiant');
    assert.equal(chercher('procedures', proc.id).nbVoyageurs, 3);
  });
  await test('accompagnants refusés : plus de 40, sans nom, date impossible, passeport incohérent', async () => {
    const v = (x) => ({ voyageurs: [x] });
    await refuse(400, /40/, t.Sonia, 'PUT', `procedures/${proc.id}`, { voyageurs: Array(41).fill({ nom: 'A' }) });
    await refuse(400, /nom/, t.Sonia, 'PUT', `procedures/${proc.id}`, v({ passeport: '123' }));
    await refuse(400, /date/, t.Sonia, 'PUT', `procedures/${proc.id}`, v({ nom: 'A', dateNaissance: '2026-02-31' }));
    await refuse(400, /expiration/, t.Sonia, 'PUT', `procedures/${proc.id}`, v({ nom: 'A', passeportDelivrance: '2026-01-01', passeportExpiration: '2025-01-01' }));
    await refuse(400, null, t.Sonia, 'PUT', `procedures/${proc.id}`, { voyageurs: 'x' });
    assert.equal(chercher('procedures', proc.id).voyageurs.length, 2);
  });
  await test('visa : résultat sans effet sur le statut, valeurs inconnues refusées, null accepté', async () => {
    const statut = chercher('procedures', proc.id).statut;
    const r = await ok(t.Sonia, 'PUT', `procedures/${proc.id}`, { visa: { ...proc.visa, resultat: 'accepte' } });
    assert.equal(r.visa.resultat, 'accepte'); assert.equal(r.statut, statut);
    await refuse(400, /résultat/, t.Sonia, 'PUT', `procedures/${proc.id}`, { visa: { resultat: 'peut-être' } });
    await refuse(400, /dates du visa/, t.Sonia, 'PUT', `procedures/${proc.id}`, { visa: { dates: { depot: '12/12/2026' } } });
    assert.equal((await ok(t.Sonia, 'PUT', `procedures/${proc.id}`, { visa: null })).visa, null);
  });

  // ======================================================================
  titre('Versements : annulation et remboursement');
  const an = jour().slice(0, 4);
  let v1; let rb;
  await test('un reçu ne s\'efface plus, pour personne', async () => {
    v1 = await ok(t.Sonia, 'POST', 'paiements', { procedureId: t.SoniaP.id, montant: 20000, type: 'remboursement', annule: { le: 'x' } });
    assert.equal(v1.type, 'versement', 'un poste ne choisit pas le type'); assert.equal(v1.annule, undefined);
    assert.equal(v1.createdById, t.SoniaId);
    for (const j of [t.Sonia, t.admin]) await refuse(400, /annulez le reçu/, j, 'DELETE', `paiements/${v1.id}`);
    await refuse(404, null, t.Karim, 'DELETE', `paiements/${v1.id}`);
  });
  await test('remboursement : type, numéro RB, même procédure et même devise', async () => {
    rb = await ok(t.Sonia, 'POST', `paiements/${v1.id}/rembourser`, { montant: 5000, date: jour(), mode: 'Espèces', note: 'trop payé', devise: '€', procedureId: 'autre' });
    assert.equal(rb.type, 'remboursement'); assert.equal(rb.remboursementDe, v1.id); assert.equal(rb.recu, `RB-${an}-0001`);
    assert.equal(rb.devise, 'DA'); assert.equal(rb.procedureId, t.SoniaP.id); assert.equal(rb.clientId, t.SoniaC.id); assert.equal(rb.montant, 5000);
    assert.equal(serveurCalculs.procTotals(t.SoniaP, base().paiements).paye, 15000);
  });
  await test('le total remboursé ne dépasse jamais le montant d\'origine', async () => {
    await refuse(400, /15 000/, t.Sonia, 'POST', `paiements/${v1.id}/rembourser`, { montant: 15000.01 });
    for (const montant of [0, -5, 'abc', undefined, null]) await refuse(400, null, t.Sonia, 'POST', `paiements/${v1.id}/rembourser`, { montant });
    await refuse(400, /date/, t.Sonia, 'POST', `paiements/${v1.id}/rembourser`, { montant: 1, date: 'hier' });
    await refuse(400, /20 000/, t.Sonia, 'PUT', `paiements/${rb.id}`, { montant: 20001 });
    assert.equal(base().paiements.filter((x) => x.type === 'remboursement').length, 1);
    assert.equal(base().counters.remboursement[an], 1, 'un refus ne consomme pas de numéro');
  });
  await test('deux remboursements envoyés en même temps ne dépassent pas le reçu', async () => {
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: proc.id, montant: 100 });
    const r = await Promise.all(Array.from({ length: 6 }, () => req(t.Sonia, 'POST', `paiements/${v.id}/rembourser`, { montant: 60 })));
    assert.equal(r.filter((x) => x.status === 200).length, 1);
  });
  await test('centimes : trois remboursements de 0,10 sur 0,30 €', async () => {
    const p = await ok(t.Sonia, 'POST', 'procedures', { clientId: t.SoniaC.id, nom: 'Petit', prix: 0.3, devise: '€' });
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: p.id, montant: 0.3 });
    for (let i = 0; i < 3; i++) await ok(t.Sonia, 'POST', `paiements/${v.id}/rembourser`, { montant: 0.1 });
    await refuse(400, /entièrement/, t.Sonia, 'POST', `paiements/${v.id}/rembourser`, { montant: 0.01 });
    assert.equal(serveurCalculs.procTotals(p, base().paiements).paye, 0);
  });
  await test('un reçu remboursé ne s\'annule pas et ne descend pas sous le remboursé', async () => {
    await refuse(400, /remboursé/, t.admin, 'POST', `paiements/${v1.id}/annuler`, { motif: 'erreur' });
    await refuse(400, /5 000/, t.Sonia, 'PUT', `paiements/${v1.id}`, { montant: 4999 });
    assert.equal((await ok(t.Sonia, 'PUT', `paiements/${v1.id}`, { montant: 20000, note: 'ok' })).note, 'ok');
  });
  await test('un remboursement s\'annule, puis le reçu d\'origine aussi ; motif obligatoire', async () => {
    for (const corps of [{}, { motif: '  ' }, { motif: { a: 1 } }]) await refuse(400, /pourquoi/, t.Sonia, 'POST', `paiements/${rb.id}/annuler`, corps);
    await refuse(400, /remboursement ne peut pas/, t.Sonia, 'POST', `paiements/${rb.id}/rembourser`, { montant: 1 });
    const a = await ok(t.Sonia, 'POST', `paiements/${rb.id}/annuler`, { motif: 'Erreur' });
    assert.equal(a.annule.motif, 'Erreur'); assert.equal(a.annule.par, 'Sonia'); assert.ok(a.annule.le);
    assert.equal(serveurCalculs.procTotals(t.SoniaP, base().paiements).paye, 20000);
    await ok(t.Sonia, 'POST', `paiements/${v1.id}/annuler`, { motif: 'Doublon' });
    assert.equal(serveurCalculs.procTotals(t.SoniaP, base().paiements).paye, 0);
  });
  await test('un reçu annulé ne se modifie plus, ne se rembourse plus, ne s\'annule pas deux fois', async () => {
    for (const j of [t.Sonia, t.admin]) {
      await refuse(400, /annulé/, j, 'PUT', `paiements/${v1.id}`, { montant: 1 });
      await refuse(400, /annulé/, j, 'POST', `paiements/${v1.id}/rembourser`, { montant: 1 });
      await refuse(400, /déjà annulé/, j, 'POST', `paiements/${v1.id}/annuler`, { motif: 'x' });
    }
  });
  await test('règle des 24 h : un agent ne peut plus annuler ni modifier, l\'administrateur oui', async () => {
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: t.SoniaP.id, montant: 50 });
    vieillir('paiements', v.id);
    await refuse(403, /24 h/, t.Sonia, 'POST', `paiements/${v.id}/annuler`, { motif: 'x' });
    await refuse(403, /24 h/, t.Sonia, 'PUT', `paiements/${v.id}`, { montant: 60 });
    await ok(t.admin, 'PUT', `paiements/${v.id}`, { montant: 60 });
    await ok(t.admin, 'POST', `paiements/${v.id}/annuler`, { motif: 'x' });
  });
  await test('un agent n\'annule ni ne rembourse le reçu d\'un autre (404)', async () => {
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: t.SoniaP.id, montant: 50 });
    await refuse(404, null, t.Karim, 'POST', `paiements/${v.id}/annuler`, { motif: 'x' });
    await refuse(404, null, t.Karim, 'POST', `paiements/${v.id}/rembourser`, { montant: 1 });
    await refuse(404, null, t.admin, 'POST', 'paiements/inconnu/annuler', { motif: 'x' });
  });
  await test('changer la devise d\'une procédure suit les reçus vivants, pas les annulés', async () => {
    const p = await ok(t.Sonia, 'POST', 'procedures', { clientId: t.SoniaC.id, nom: 'Devise', prix: 100, devise: 'DA' });
    const a = await ok(t.Sonia, 'POST', 'paiements', { procedureId: p.id, montant: 10 });
    const b = await ok(t.Sonia, 'POST', 'paiements', { procedureId: p.id, montant: 10 });
    await ok(t.Sonia, 'POST', `paiements/${a.id}/annuler`, { motif: 'x' });
    await ok(t.Sonia, 'PUT', `procedures/${p.id}`, { devise: '€' });
    assert.equal(chercher('paiements', a.id).devise, 'DA'); assert.equal(chercher('paiements', b.id).devise, '€');
  });
  await test('si le disque est plein, rien n\'est enregistré et le numéro de reçu n\'est pas perdu', async () => {
    const avantN = base().counters.recu[an];
    const nb = base().paiements.length;
    await disquePlein(() => refuse(503, /enregistr/, t.Sonia, 'POST', 'paiements', { procedureId: t.SoniaP.id, montant: 77 }));
    assert.equal(base().paiements.length, nb); assert.equal(base().counters.recu[an], avantN);
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: t.SoniaP.id, montant: 77 });
    assert.equal(v.recu, `R-${an}-${String(avantN + 1).padStart(4, '0')}`);
    assert.equal(fichiersDe(d1).filter((f) => f.endsWith('.tmp')).length, 0);
  });

  // ======================================================================
  titre('Suppression et archivage');
  await test('client ou procédure avec un versement (même annulé) : suppression refusée à tous', async () => {
    const c = await ok(t.Sonia, 'POST', 'clients', { nom: 'Annule' });
    const p = await ok(t.Sonia, 'POST', 'procedures', { clientId: c.id, nom: 'X', prix: 1 });
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: p.id, montant: 1 });
    await ok(t.Sonia, 'POST', `paiements/${v.id}/annuler`, { motif: 'x' });
    for (const j of [t.Sonia, t.admin]) {
      await refuse(400, /Archivez/, j, 'DELETE', `clients/${c.id}`);
      await refuse(400, /« Annulé »/, j, 'DELETE', `procedures/${p.id}`);
    }
    await refuse(404, null, t.Karim, 'DELETE', `clients/${c.id}`);
  });
  await test('même refus avec un règlement déjà fait au fournisseur', async () => {
    const c = await ok(t.Sonia, 'POST', 'clients', { nom: 'Fournisseur' });
    const p = await ok(t.Sonia, 'POST', 'procedures', { clientId: c.id, nom: 'X', prix: 1, reglementsFournisseur: [{ montant: 5 }] });
    await refuse(400, /fournisseur/, t.admin, 'DELETE', `procedures/${p.id}`);
    await refuse(400, /fournisseur/, t.admin, 'DELETE', `clients/${c.id}`);
  });
  await test('supprimer un client supprime ses procédures, candidatures, tâches, pièces et fichiers', async () => {
    const c = await ok(t.Sonia, 'POST', 'clients', { nom: 'Vide' });
    const p = await ok(t.Sonia, 'POST', 'procedures', { clientId: c.id, nom: 'X', prix: 1 });
    const p2b = await ok(t.Sonia, 'POST', 'procedures', { clientId: c.id, nom: 'Y', prix: 1 });
    await ok(t.Sonia, 'POST', 'candidatures', { clientId: c.id, procedureId: p.id, ecole: 'Lille' });
    await ok(t.Sonia, 'POST', 'candidatures', { clientId: c.id, ecole: 'Nantes' });
    await ok(t.Sonia, 'POST', 'taches', { titre: 'a', procedureId: p.id });
    const f1 = (await envoyer(t.Sonia, PDF, 'a.pdf', c.id, p.id)).json;
    const f2 = (await envoyer(t.Sonia, PDF, 'b.pdf', c.id, p2b.id)).json;
    await ok(t.Sonia, 'POST', `clients/${c.id}/scan`, { image: `data:image/png;base64,${PNG.toString('base64')}` });
    const scan = chercher('clients', c.id).scanPasseport;
    const la = (f) => fs.existsSync(path.join(d1, 'pieces', f.fichier));
    assert.ok(la(f1) && la(f2));
    await ok(t.Sonia, 'DELETE', `procedures/${p.id}`);
    assert.ok(!la(f1) && la(f2));
    assert.equal(base().candidatures.filter((x) => x.clientId === c.id).length, 1);
    assert.equal(base().taches.filter((x) => x.clientId === c.id).length, 0);
    // Écriture impossible : le client et ses fichiers restent là.
    await disquePlein(() => refuse(503, null, t.Sonia, 'DELETE', `clients/${c.id}`));
    assert.ok(la(f2) && chercher('clients', c.id) && fs.existsSync(path.join(d1, 'scans', scan)));
    await ok(t.Sonia, 'DELETE', `clients/${c.id}`);
    assert.ok(!la(f2) && !fs.existsSync(path.join(d1, 'scans', scan)));
    for (const col of ['procedures', 'candidatures', 'taches', 'pieces']) assert.equal(base()[col].filter((x) => x.clientId === c.id).length, 0, col);
  });
  await test('archiver : booléen strict, noté au Journal, réversible', async () => {
    assert.equal((await ok(t.Sonia, 'PUT', `clients/${t.SoniaC.id}`, { archive: true })).archive, true);
    assert.match(base().journal[0].details, /archivé/);
    assert.equal((await ok(t.Sonia, 'PUT', `clients/${t.SoniaC.id}`, { archive: 'false' })).archive, false);
    await refuse(404, null, t.Karim, 'PUT', `clients/${t.SoniaC.id}`, { archive: true });
  });

  // ======================================================================
  titre('Candidatures');
  let cand;
  await test('créer et modifier une candidature', async () => {
    cand = await ok(t.Sonia, 'POST', 'candidatures', { clientId: t.SoniaC.id, procedureId: t.SoniaP.id, ecole: 'Université de Lille', formation: 'Master', dateLimite: jour(1) });
    assert.equal(cand.statut, 'À préparer'); assert.equal(cand.createdById, t.SoniaId);
    const u = await ok(t.Sonia, 'PUT', `candidatures/${cand.id}`, { statut: 'Liste d\'attente', clientId: t.KarimC.id });
    assert.equal(u.statut, 'Liste d\'attente'); assert.equal(u.clientId, t.SoniaC.id, 'le client ne change pas');
  });
  await test('valeurs refusées : sans école, statut inconnu, mauvaise date, procédure d\'un autre client', async () => {
    await refuse(400, /école/, t.Sonia, 'POST', 'candidatures', { clientId: t.SoniaC.id });
    await refuse(400, /statut/, t.Sonia, 'PUT', `candidatures/${cand.id}`, { statut: 'Peut-être' });
    await refuse(400, /dates/, t.Sonia, 'PUT', `candidatures/${cand.id}`, { dateLimite: '2026-13-01' });
    await refuse(400, /procédure/, t.Sonia, 'PUT', `candidatures/${cand.id}`, { procedureId: t.KarimP.id });
    await refuse(400, /procédure/, t.Sonia, 'POST', 'candidatures', { clientId: t.SoniaC.id, ecole: 'X', procedureId: t.KarimP.id });
  });
  await test('un autre agent ne peut ni la créer, ni la voir, ni la changer, ni la supprimer', async () => {
    await refuse(404, null, t.Karim, 'POST', 'candidatures', { clientId: t.SoniaC.id, ecole: 'X' });
    await refuse(404, null, t.Karim, 'PUT', `candidatures/${cand.id}`, { note: 'x' });
    await refuse(404, null, t.Karim, 'DELETE', `candidatures/${cand.id}`);
    assert.equal((await ok(t.Karim, 'GET', 'all')).candidatures.length, 0);
    assert.equal((await ok(t.Sonia, 'GET', 'all')).candidatures.length, 1);
  });

  // ======================================================================
  titre('Tâches');
  let tacheAdmin;
  await test('faitLe et faitPar sont posés par le serveur', async () => {
    const x = await ok(t.Sonia, 'POST', 'taches', { titre: 'Appeler', date: jour(), heure: '14:30', clientId: t.SoniaC.id, faitPar: 'Faux', faitLe: 'x' });
    assert.equal(x.userId, t.SoniaId); assert.equal(x.faitPar, ''); assert.equal(x.faitLe, '');
    const f = await ok(t.Sonia, 'PUT', `taches/${x.id}`, { fait: true, faitPar: 'Faux' });
    assert.equal(f.faitPar, 'Sonia'); assert.ok(Date.parse(f.faitLe));
    const g = await ok(t.Sonia, 'PUT', `taches/${x.id}`, { fait: false });
    assert.equal(g.faitPar, ''); assert.equal(g.faitLe, '');
  });
  await test('un agent ne se donne des tâches qu\'à lui-même et sur ses clients', async () => {
    await refuse(403, /vous-même/, t.Sonia, 'POST', 'taches', { titre: 'x', userId: t.KarimId });
    await refuse(404, null, t.Sonia, 'POST', 'taches', { titre: 'x', clientId: t.KarimC.id });
    await refuse(404, null, t.Sonia, 'POST', 'taches', { titre: 'x', procedureId: t.KarimP.id });
    await refuse(400, /procédure/, t.Sonia, 'POST', 'taches', { titre: 'x', clientId: t.SoniaC.id, procedureId: t.KarimP.id });
    const mienne = await ok(t.Sonia, 'POST', 'taches', { titre: 'à moi' });
    await refuse(403, null, t.Sonia, 'PUT', `taches/${mienne.id}`, { userId: t.KarimId });
    await refuse(404, null, t.Sonia, 'PUT', `taches/${mienne.id}`, { clientId: t.KarimC.id });
    await refuse(404, null, t.Karim, 'PUT', `taches/${mienne.id}`, { fait: true });
    await refuse(404, null, t.Karim, 'DELETE', `taches/${mienne.id}`);
  });
  await test('l\'administrateur donne une tâche à un agent, qui peut la cocher', async () => {
    tacheAdmin = await ok(t.admin, 'POST', 'taches', { titre: 'Imprimer', userId: t.KarimId, clientId: t.KarimC.id });
    await refuse(400, /équipe/, t.admin, 'POST', 'taches', { titre: 'x', userId: 'inconnu' });
    assert.ok((await ok(t.Karim, 'GET', 'all')).taches.some((x) => x.id === tacheAdmin.id));
    assert.ok(!(await ok(t.Sonia, 'GET', 'all')).taches.some((x) => x.id === tacheAdmin.id));
    assert.equal((await ok(t.Karim, 'PUT', `taches/${tacheAdmin.id}`, { fait: true })).faitPar, 'Karim');
  });
  await test('l\'auteur garde la tâche qu\'on a confiée à un autre', async () => {
    const x = await ok(t.Sonia, 'POST', 'taches', { titre: 'passée à Karim' });
    await ok(t.admin, 'PUT', `taches/${x.id}`, { userId: t.KarimId });
    for (const j of [t.Sonia, t.Karim]) assert.ok((await ok(j, 'GET', 'all')).taches.some((y) => y.id === x.id));
  });
  await test('tâche refusée : sans titre, heure ou date impossible', async () => {
    await refuse(400, /faire/, t.Sonia, 'POST', 'taches', { titre: ' ' });
    await refuse(400, /heure/, t.Sonia, 'POST', 'taches', { titre: 'x', heure: '25:00' });
    await refuse(400, /date/, t.Sonia, 'POST', 'taches', { titre: 'x', date: '2026-02-30' });
  });

  // ======================================================================
  titre('Dépenses et dépenses récurrentes');
  await test('un agent ne voit et ne touche que ses dépenses', async () => {
    const x = await ok(t.Sonia, 'POST', 'depenses', { libelle: 'Encre', categorie: 'Fournitures', montant: 3200, userId: t.KarimId, recurrenteId: 'z' });
    assert.equal(x.userId, t.SoniaId); assert.equal(x.recurrenteId, ''); assert.equal(x.devise, 'DA'); assert.equal(x.mode, 'Espèces'); assert.equal(x.date, jour());
    assert.equal((await ok(t.Karim, 'GET', 'all')).depenses.length, 0);
    await refuse(404, null, t.Karim, 'PUT', `depenses/${x.id}`, { montant: 1 });
    await refuse(404, null, t.Karim, 'DELETE', `depenses/${x.id}`);
    assert.equal((await ok(t.Sonia, 'PUT', `depenses/${x.id}`, { userId: t.KarimId, montant: 3300 })).userId, t.SoniaId);
    vieillir('depenses', x.id);
    await refuse(403, /24 h/, t.Sonia, 'PUT', `depenses/${x.id}`, { montant: 1 });
    await refuse(403, /24 h/, t.Sonia, 'DELETE', `depenses/${x.id}`);
    await ok(t.admin, 'PUT', `depenses/${x.id}`, { note: 'vu' });
    await ok(t.admin, 'DELETE', `depenses/${x.id}`);
  });
  await test('dépense refusée : sans libellé, montant nul, catégorie ou devise inconnue', async () => {
    const b = { libelle: 'x', montant: 5 };
    for (const plus of [{ libelle: '' }, { montant: 0 }, { montant: 'abc' }, { categorie: 'Divers' }, { devise: '$' }, { date: 'x' }]) await refuse(400, null, t.Sonia, 'POST', 'depenses', { ...b, ...plus });
  });
  await test('récurrentes : administrateur seul, aucune dépense créée toute seule', async () => {
    const nb = base().depenses.length;
    await refuse(403, null, t.Sonia, 'POST', 'recurrentes', { libelle: 'Loyer', montant: 1, jour: 1 });
    const r = await ok(t.admin, 'POST', 'recurrentes', { libelle: 'Loyer', categorie: 'Loyer', montant: 60000, jour: 31 });
    assert.equal(r.actif, true);
    for (const j of [0, 32, 1.5, 'x', undefined]) await refuse(400, /entre 1 et 31/, t.admin, 'POST', 'recurrentes', { libelle: 'x', montant: 1, jour: j });
    await refuse(403, null, t.Sonia, 'PUT', `recurrentes/${r.id}`, { montant: 1 });
    await refuse(403, null, t.Sonia, 'DELETE', `recurrentes/${r.id}`);
    assert.deepEqual((await ok(t.Sonia, 'GET', 'all')).recurrentes, []);
    assert.equal((await ok(t.admin, 'GET', 'all')).recurrentes.length, 1);
    assert.equal(base().depenses.length, nb);
    const d = await ok(t.admin, 'POST', 'depenses', { libelle: 'Loyer', montant: 60000, recurrenteId: r.id, date: jour(-40) });
    await refuse(400, /récurrente/, t.admin, 'POST', 'depenses', { libelle: 'x', montant: 1, recurrenteId: 'inconnue' });
    assert.equal((await ok(t.admin, 'PUT', `recurrentes/${r.id}`, { actif: false })).actif, false);
    await ok(t.admin, 'DELETE', `recurrentes/${r.id}`);
    assert.equal((await ok(t.admin, 'PUT', `depenses/${d.id}`, { recurrenteId: r.id, note: 'ok' })).note, 'ok', 'une dépense garde sa récurrente supprimée');
  });

  // ======================================================================
  titre('Pièces jointes');
  let piece;
  await test('chaque type accepté est enregistré sous un nom tiré au hasard', async () => {
    for (const [nom, contenu, type] of [['a.pdf', PDF, 'pdf'], ['b.JPEG', JPG, 'jpg'], ['c.png', PNG, 'png'], ['d.webp', WEBP, 'webp'], ['e.doc', OLE, 'doc'], ['f.xls', OLE, 'xls'], ['g.docx', ZIP('word/'), 'docx'], ['h.xlsx', ZIP('xl/'), 'xlsx']]) {
      const r = await envoyer(t.Sonia, contenu, nom, t.SoniaC.id);
      assert.equal(r.status, 200, `${nom} ${r.json.error}`);
      assert.equal(r.json.type, type); assert.equal(r.json.taille, contenu.length);
      assert.match(r.json.fichier, /^[a-f0-9]{32}\.\w+$/);
      assert.deepEqual(fs.readFileSync(path.join(d1, 'pieces', r.json.fichier)), contenu);
    }
  });
  await test('extension interdite, contenu falsifié ou fichier vide : refusés, sans orphelin', async () => {
    const nb = fichiersDe(path.join(d1, 'pieces')).length;
    for (const [nom, contenu] of [['virus.exe', PDF], ['page.html', PDF], ['a.svg', PNG], ['faux.pdf', PNG], ['faux.png', PDF], ['faux.jpg', PDF], ['faux.webp', PNG], ['faux.docx', ZIP('xl/')], ['zip.xlsx', Buffer.from([0x50, 0x4b, 3, 4, 0])], ['faux.doc', PDF], ['vide.pdf', Buffer.alloc(0)], ['sans-extension', PDF], ['', PDF], ['.pdf', PDF]]) {
      const r = await envoyer(t.Sonia, contenu, nom, t.SoniaC.id);
      assert.equal(r.status, 400, `${nom} devait être refusé`);
    }
    assert.equal(fichiersDe(path.join(d1, 'pieces')).length, nb);
  });
  await test('plus de 10 Mo : refusé avec un message clair ; 10 Mo juste : accepté', async () => {
    const gros = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024 - PDF.length)]);
    const r = await envoyer(t.Sonia, gros, 'limite.pdf', t.SoniaC.id);
    assert.equal(r.status, 200); await ok(t.Sonia, 'DELETE', `pieces/${r.json.id}`);
    const r2 = await envoyer(t.Sonia, Buffer.concat([gros, Buffer.from('x')]), 'trop.pdf', t.SoniaC.id);
    assert.equal(r2.status, 413); assert.match(r2.json.error, /10 Mo/);
  });
  await test('un nom piégé ne sert jamais de chemin', async () => {
    const r = await envoyer(t.Sonia, PDF, '..\\..\\..\\donnees/../é\u202e"<x>\r\n.pdf', t.SoniaC.id, t.SoniaP.id);
    piece = r.json;
    assert.equal(r.status, 200); assert.ok(!/[\\/<>"\r\n\u202e]/.test(piece.nom)); assert.match(piece.nom, /\.pdf$/);
    assert.equal(path.dirname(path.join(d1, 'pieces', piece.fichier)), path.join(d1, 'pieces'));
    await refuse(400, /nom du fichier/, t.Sonia, 'POST', 'pieces', PDF, { 'X-Client': t.SoniaC.id, 'X-Nom': '%E0%A4%A' });
  });
  await test('lecture : en-têtes sûrs, inline ou attachment, jeton en ?t=', async () => {
    const r = await req('', 'GET', `pieces/${piece.id}/fichier?t=${t.Sonia}`);
    assert.equal(r.status, 200); assert.deepEqual(r.buf, PDF);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('content-type'), 'application/pdf');
    assert.match(r.headers.get('content-disposition'), /^inline; filename="[^"]*"; filename\*=UTF-8''%C3%A9/);
    const doc = base().pieces.find((x) => x.type === 'docx');
    assert.match((await req(t.Sonia, 'GET', `pieces/${doc.id}/fichier`)).headers.get('content-disposition'), /^attachment/);
    await refuse(401, null, '', 'GET', `pieces/${piece.id}/fichier`);
  });
  await test('un autre agent ne lit, n\'ajoute, ne renomme et ne supprime rien', async () => {
    await refuse(404, null, t.Karim, 'GET', `pieces/${piece.id}/fichier`);
    await refuse(404, null, t.Karim, 'PUT', `pieces/${piece.id}`, { nom: 'x' });
    await refuse(404, null, t.Karim, 'DELETE', `pieces/${piece.id}`);
    assert.equal((await envoyer(t.Karim, PDF, 'a.pdf', t.SoniaC.id)).status, 404);
    assert.equal((await envoyer(t.Sonia, PDF, 'a.pdf', t.SoniaC.id, t.KarimP.id)).status, 400);
    assert.equal((await envoyer('', PDF, 'a.pdf', t.SoniaC.id)).status, 401);
    assert.equal((await ok(t.Karim, 'GET', 'all')).pieces.length, 0);
    await refuse(404, null, t.Sonia, 'POST', 'pieces', { nom: 'x.pdf', clientId: t.SoniaC.id, fichier: '../donnees.json' });
  });
  await test('renommer garde l\'extension ; le fichier du disque ne se choisit pas', async () => {
    const r = await ok(t.Sonia, 'PUT', `pieces/${piece.id}`, { nom: 'contrat.exe', fichier: '../donnees.json', clientId: t.KarimC.id, type: 'exe', procedureId: '' });
    assert.equal(r.nom, 'contrat.exe.pdf'); assert.equal(r.fichier, piece.fichier); assert.equal(r.clientId, t.SoniaC.id); assert.equal(r.type, 'pdf');
    await refuse(400, /procédure/, t.Sonia, 'PUT', `pieces/${piece.id}`, { procedureId: t.KarimP.id });
    await refuse(400, /nom/, t.Sonia, 'PUT', `pieces/${piece.id}`, { nom: '../' });
  });
  await test('même une base trafiquée ne fait pas lire un fichier hors du dossier', async () => {
    const it = chercher('pieces', piece.id);
    for (const f of ['../donnees.json', '..\\donnees.json', 'C:\\Windows\\win.ini', 'donnees.json', '']) {
      it.fichier = f;
      await refuse(404, null, t.Sonia, 'GET', `pieces/${piece.id}/fichier`);
    }
    it.fichier = piece.fichier;
    const c = chercher('clients', t.SoniaC.id); c.scanPasseport = '..\\donnees.json';
    await refuse(404, null, t.Sonia, 'GET', `clients/${c.id}/scan`); c.scanPasseport = '';
  });
  await test('pas d\'orphelin si la base ne s\'enregistre pas ; suppression du fichier avec la pièce', async () => {
    const avantF = fichiersDe(path.join(d1, 'pieces')).sort();
    await disquePlein(async () => assert.equal((await envoyer(t.Sonia, PDF, 'a.pdf', t.SoniaC.id)).status, 503));
    assert.deepEqual(fichiersDe(path.join(d1, 'pieces')).sort(), avantF);
    await disquePlein(() => refuse(503, null, t.Sonia, 'DELETE', `pieces/${piece.id}`));
    assert.ok(fs.existsSync(path.join(d1, 'pieces', piece.fichier)));
    await ok(t.Sonia, 'DELETE', `pieces/${piece.id}`);
    assert.ok(!fs.existsSync(path.join(d1, 'pieces', piece.fichier)));
  });

  // ======================================================================
  titre('Clôture de caisse');
  const jC = jour(-2); // jour tranquille, sans les mouvements des tests précédents
  let pE;
  await test('calcul d\'une journée : modes, devises, remboursements, annulés, fournisseurs, retraits, dépenses', async () => {
    const c = await ok(t.Sonia, 'POST', 'clients', { nom: 'Caisse' });
    const pD = await ok(t.Sonia, 'POST', 'procedures', { clientId: c.id, nom: 'Billet', prix: 90000, reglementsFournisseur: [{ montant: 4000, date: jC, mode: 'Espèces' }, { montant: 999, date: jour(-3), mode: 'Espèces' }, { montant: 300, date: jC, mode: '' }] });
    pE = await ok(t.Sonia, 'POST', 'procedures', { clientId: c.id, nom: 'Hôtel', prix: 900, devise: '€' });
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: pD.id, montant: 40000, date: jC });
    await ok(t.Sonia, 'POST', 'paiements', { procedureId: pD.id, montant: 26000, date: jC, mode: 'BaridiMob / CCP' });
    await ok(t.Sonia, 'POST', 'paiements', { procedureId: pE.id, montant: 450, date: jC });
    const a = await ok(t.Sonia, 'POST', 'paiements', { procedureId: pD.id, montant: 7777, date: jC });
    await ok(t.Sonia, 'POST', `paiements/${a.id}/annuler`, { motif: 'x' });
    await ok(t.Sonia, 'POST', `paiements/${v.id}/rembourser`, { montant: 1000, date: jC });
    await ok(t.Sonia, 'POST', 'retraits', { montant: 1500, date: jC });
    await ok(t.Sonia, 'POST', 'depenses', { libelle: 'Encre', montant: 3200, date: jC });
    await ok(t.Karim, 'POST', 'depenses', { libelle: 'Autre compte', montant: 9999, date: jC });
    const r = await ok(t.Sonia, 'GET', `cloture?date=${jC}`);
    assert.deepEqual(ligne(r, 'Espèces', 'DA'), { mode: 'Espèces', devise: 'DA', encaisse: 40000, rembourse: 1000, fournisseurs: 4000, retraits: 1500, depenses: 3200, attendu: 30300 });
    assert.equal(ligne(r, 'Espèces', '€').attendu, 450);
    assert.equal(ligne(r, 'BaridiMob / CCP', 'DA').attendu, 26000);
    assert.equal(ligne(r, 'Autre', 'DA').attendu, -300, 'un mode vide ne compte jamais comme des espèces');
    assert.equal(r.lignes.length, 4); assert.deepEqual(r.fondPropose, { DA: 0, '€': 0 }); assert.equal(r.cloture, null); assert.equal(r.modifieDepuis, false);
  });
  await test('un jour vide montre toujours les deux lignes Espèces', async () => {
    const r = await ok(t.Karim, 'GET', 'cloture?date=2020-01-01');
    assert.deepEqual(r.lignes.map((l) => [l.mode, l.devise, l.attendu]), [['Espèces', 'DA', 0], ['Espèces', '€', 0]]);
  });
  const corpsC = () => ({ date: jC, fond: { DA: 10000, '€': 0 }, lignes: [{ mode: 'Espèces', devise: 'DA', compte: 39800, attendu: 1, ecart: 0 }, { mode: 'Espèces', devise: '€', compte: '450' }, { mode: 'BaridiMob / CCP', devise: 'DA', compte: 26000 }, { mode: 'Autre', devise: 'DA', compte: -300 }], note: 'rien' });
  await test('clôture : attendu recalculé par le serveur, fond ajouté aux espèces, écart par ligne', async () => {
    const c = await ok(t.Sonia, 'POST', 'clotures', corpsC());
    assert.equal(ligne(c, 'Espèces', 'DA').attendu, 30300); assert.equal(ligne(c, 'Espèces', 'DA').fond, 10000); assert.equal(ligne(c, 'Espèces', 'DA').ecart, -500);
    assert.equal(ligne(c, 'Espèces', '€').ecart, 0); assert.equal(ligne(c, 'BaridiMob / CCP', 'DA').ecart, 0); assert.equal(ligne(c, 'Autre', 'DA').ecart, 0);
    assert.equal(c.userId, t.SoniaId); assert.equal(c.createdById, t.SoniaId);
    assert.match(base().journal[0].action, /Clôture/);
  });
  await test('refaire la clôture la remplace ; la journée n\'est pas verrouillée ; modifieDepuis', async () => {
    const b = corpsC(); b.lignes[0].compte = 40300;
    const c = await ok(t.Sonia, 'POST', 'clotures', b);
    assert.equal(ligne(c, 'Espèces', 'DA').ecart, 0);
    assert.equal(base().clotures.filter((x) => x.userId === t.SoniaId && x.date === jC).length, 1);
    assert.equal((await ok(t.Sonia, 'GET', `cloture?date=${jC}`)).modifieDepuis, false);
    const v = await ok(t.Sonia, 'POST', 'paiements', { procedureId: pE.id, montant: 1, date: jC });
    const r = await ok(t.Sonia, 'GET', `cloture?date=${jC}`);
    assert.equal(r.modifieDepuis, true); assert.equal(ligne(r.cloture, 'Espèces', '€').attendu, 450, 'la photo ne bouge pas');
    await ok(t.Sonia, 'POST', `paiements/${v.id}/annuler`, { motif: 'x' });
    assert.equal((await ok(t.Sonia, 'GET', `cloture?date=${jC}`)).modifieDepuis, false);
  });
  await test('fond proposé : espèces comptées à la dernière clôture précédente de ce compte', async () => {
    assert.deepEqual((await ok(t.Sonia, 'GET', `cloture?date=${jour()}`)).fondPropose, { DA: 40300, '€': 450 });
    assert.deepEqual((await ok(t.Sonia, 'GET', `cloture?date=${jC}`)).fondPropose, { DA: 0, '€': 0 }, 'pas sa propre clôture');
    assert.deepEqual((await ok(t.Karim, 'GET', `cloture?date=${jour()}`)).fondPropose, { DA: 0, '€': 0 });
  });
  await test('clôture refusée : futur, montant oublié, texte, espèces négatives, mode inconnu, doublon', async () => {
    const avec = (f) => { const b = corpsC(); f(b); return b; };
    await refuse(400, /à venir/, t.Sonia, 'POST', 'clotures', avec((b) => { b.date = jour(1); }));
    await refuse(400, /BaridiMob/, t.Sonia, 'POST', 'clotures', avec((b) => { b.lignes.splice(2, 1); }));
    await refuse(400, /nombre/, t.Sonia, 'POST', 'clotures', avec((b) => { b.lignes[0].compte = '39 800 DA'; }));
    await refuse(400, /négatives/, t.Sonia, 'POST', 'clotures', avec((b) => { b.lignes[0].compte = -1; }));
    await refuse(400, /inconnus/, t.Sonia, 'POST', 'clotures', avec((b) => { b.lignes[0].mode = 'Or'; }));
    await refuse(400, /deux fois/, t.Sonia, 'POST', 'clotures', avec((b) => { b.lignes.push(b.lignes[0]); }));
    await refuse(400, /fond/, t.Sonia, 'POST', 'clotures', avec((b) => { b.fond.DA = -1; }));
    await refuse(400, /date/, t.Sonia, 'GET', 'cloture?date=2026-02-30');
    assert.equal(ligne(base().clotures[0], 'Espèces', 'DA').compte, 40300);
  });
  await test('un agent ne voit ni ne ferme la caisse d\'un autre ; l\'administrateur peut', async () => {
    await refuse(403, null, t.Karim, 'GET', `cloture?date=${jC}&userId=${t.SoniaId}`);
    await refuse(403, null, t.Karim, 'POST', 'clotures', { ...corpsC(), userId: t.SoniaId });
    assert.equal((await ok(t.Karim, 'GET', 'all')).clotures.length, 0);
    assert.equal((await ok(t.admin, 'GET', 'all')).clotures.length, 1);
    assert.equal((await ok(t.admin, 'GET', `cloture?date=${jC}&userId=${t.SoniaId}`)).userId, t.SoniaId);
    await refuse(404, null, t.admin, 'GET', `cloture?date=${jC}&userId=inconnu`);
    const id = base().clotures[0].id;
    await refuse(404, null, t.admin, 'DELETE', `clotures/${id}`); await refuse(404, null, t.admin, 'PUT', `clotures/${id}`, { note: 'x' });
  });

  // ======================================================================
  titre('Deux personnes sur la même fiche');
  await test('conflit : 409 avec qui, quand et quels champs, rien n\'est écrit', async () => {
    const c = await ok(t.Sonia, 'POST', 'clients', { nom: 'Conflit', ville: 'Alger', remarques: 'a' });
    await ok(t.admin, 'PUT', `clients/${c.id}`, { ville: 'Oran' });
    const r = await refuse(409, /Amine/, t.Sonia, 'PUT', `clients/${c.id}`, { ville: 'Sétif', remarques: 'b', _base: { ville: 'Alger', remarques: 'a' } });
    assert.deepEqual(r.conflit.champs, ['ville']); assert.equal(r.conflit.par, 'Amine'); assert.ok(Date.parse(r.conflit.le));
    assert.equal(chercher('clients', c.id).ville, 'Oran'); assert.equal(chercher('clients', c.id).remarques, 'a');
    // Même valeur que le collègue, ou champ non touché par lui : pas de conflit.
    assert.equal((await ok(t.Sonia, 'PUT', `clients/${c.id}`, { ville: 'Oran', remarques: 'b', _base: { ville: 'Alger', remarques: 'a' } })).remarques, 'b');
    // Sans _base : comme avant.
    const u = await ok(t.Sonia, 'PUT', `clients/${c.id}`, { ville: 'Sétif' });
    assert.equal(u.ville, 'Sétif'); assert.equal(u._base, undefined);
  });
  await test('pas de faux conflit sur les listes, le visa et les nombres', async () => {
    const p = await ok(t.Sonia, 'POST', 'procedures', { clientId: t.SoniaC.id, nom: 'C', prix: 1500, voyageurs: [{ nom: 'A' }], visa: { centre: 'TLS' }, checklist: [{ label: 'x', fait: false }] });
    const b = JSON.parse(JSON.stringify({ prix: '1500', voyageurs: p.voyageurs, visa: p.visa, checklist: p.checklist }));
    await ok(t.Sonia, 'PUT', `procedures/${p.id}`, { prix: 2000, voyageurs: [...p.voyageurs, { nom: 'B' }], visa: { ...p.visa, numero: '1' }, checklist: [{ label: 'x', fait: true }], _base: b });
    const r = await refuse(409, null, t.admin, 'PUT', `procedures/${p.id}`, { visa: { ...p.visa, numero: '2' }, _base: b });
    assert.deepEqual(r.conflit.champs, ['visa']);
  });

  // ======================================================================
  titre('Liste d\'attente');
  let omra; let iS; let iK; let iC;
  const demain = jour(1);
  await test('offre : créée par un agent, vue par toute l\'équipe, état par défaut « attente »', async () => {
    omra = await ok(t.Sonia, 'POST', 'offres', { nom: 'Omra après le Ramadan', periode: 'après le Ramadan', prix: '265 000', places: 5, disponibleLe: 'x', inscrits: 99 });
    assert.equal(omra.etat, 'attente'); assert.equal(omra.prix, 265000); assert.equal(omra.disponibleLe, ''); assert.equal(omra.inscrits, undefined); assert.equal(omra.createdById, t.SoniaId); assert.equal(omra.devise, 'DA');
    for (const j of [t.admin, t.Sonia, t.Karim]) assert.equal((await ok(j, 'GET', 'all')).offres.length, 1);
    assert.equal((await ok(t.admin, 'POST', 'offres', { nom: 'Vide' })).prix, '');
  });
  await test('offre refusée : sans nom, prix ou places pas positifs, date, état, devise ou service inconnus', async () => {
    for (const x of [{ nom: ' ' }, { prix: -1 }, { prix: 0 }, { prix: 'cher' }, { places: 0 }, { places: 2.5 }, { dateEstimee: '2027-02-30' }, { etat: 'ouverte' }, { devise: '$' }, { serviceId: 'inconnu' }]) await refuse(400, null, t.Sonia, 'POST', 'offres', { nom: 'X', ...x });
    await refuse(400, null, t.Sonia, 'PUT', `offres/${omra.id}`, { serviceId: 'inconnu' });
  });
  await test('seuls l\'auteur et l\'administrateur modifient, ouvrent ou suppriment une offre', async () => {
    await refuse(403, /créé cette offre/, t.Karim, 'PUT', `offres/${omra.id}`, { etat: 'disponible' });
    await refuse(403, null, t.Karim, 'DELETE', `offres/${omra.id}`);
    await ok(t.admin, 'PUT', `offres/${omra.id}`, { description: 'Groupe' });
    await ok(t.Sonia, 'PUT', `offres/${omra.id}`, { places: 6 });
    await ok(t.admin, 'DELETE', `offres/${base().offres.find((o) => o.nom === 'Vide').id}`);
  });
  await test('inscription d\'une personne pas encore cliente, ou d\'un client', async () => {
    iS = await ok(t.Sonia, 'POST', 'inscriptions', { offreId: omra.id, nom: 'Ouali', prenom: 'Fatima', telephone: '0770 11 22 33', personnes: 4, date: jour(-2), userId: t.KarimId, procedureId: 'x', rappels: [1] });
    assert.equal(iS.nom, 'OUALI'); assert.equal(iS.userId, t.SoniaId, 'un agent n\'inscrit que pour lui-même'); assert.deepEqual(iS.rappels, []); assert.equal(iS.procedureId, '');
    iK = await ok(t.admin, 'POST', 'inscriptions', { offreId: omra.id, nom: 'Mansouri', prenom: 'Yacine', telephone: '0661 99 88 77', date: jour(-3), userId: t.KarimId });
    assert.equal(iK.userId, t.KarimId); assert.equal(iK.personnes, 1);
    iC = await ok(t.admin, 'POST', 'inscriptions', { offreId: omra.id, clientId: t.KarimC.id, personnes: 2, userId: t.SoniaId, nom: 'Faux' });
    assert.equal(iC.userId, t.KarimId, 'un client reste chez son agent'); assert.equal(iC.nom, ''); assert.equal(iC.date, jour());
  });
  await test('inscription refusée : nom, téléphone, nombre, offre, client ou agent incorrects', async () => {
    const b = { offreId: omra.id, nom: 'X', telephone: '0550 00 00 01' };
    for (const x of [{ nom: '' }, { telephone: '' }, { telephone: '0550' }, { personnes: 0 }, { personnes: 1.5 }, { personnes: 'deux' }, { offreId: 'inconnue' }, { offreId: '' }, { date: 'hier' }, { reponse: 'oui' }]) await refuse(400, null, t.Sonia, 'POST', 'inscriptions', { ...b, ...x });
    await refuse(404, null, t.Sonia, 'POST', 'inscriptions', { offreId: omra.id, clientId: t.KarimC.id });
    await refuse(400, /équipe/, t.admin, 'POST', 'inscriptions', { ...b, userId: 'inconnu' });
  });
  await test('même personne deux fois : 409, sans révéler le nom inscrit par un autre agent', async () => {
    const moi = await refuse(409, /OUALI/, t.Sonia, 'POST', 'inscriptions', { offreId: omra.id, nom: 'Autre', telephone: '+213 770 11 22 33' });
    assert.equal(moi.conflit, undefined);
    const r = await refuse(409, /autre membre/, t.Karim, 'POST', 'inscriptions', { offreId: omra.id, nom: 'Autre', telephone: '00213770112233' });
    assert.ok(!/ouali|fatima|sonia|770/i.test(JSON.stringify(r)));
    await refuse(409, null, t.Karim, 'POST', 'inscriptions', { offreId: omra.id, clientId: t.KarimC.id });
    await refuse(409, /autre membre/, t.Karim, 'PUT', `inscriptions/${iK.id}`, { telephone: '0770112233' });
    const c = await ok(t.Karim, 'POST', 'clients', { nom: 'Meme numero', whatsapp: '0770 11 22 33' });
    await refuse(409, /autre membre/, t.Karim, 'POST', 'inscriptions', { offreId: omra.id, clientId: c.id });
    assert.equal(base().inscriptions.length, 3);
  });
  await test('/api/all : totaux de l\'agence sans aucun nom ni téléphone inscrit par un autre', async () => {
    const a = await ok(t.Sonia, 'GET', 'all');
    assert.deepEqual([a.offres[0].inscrits, a.offres[0].personnes], [3, 7]);
    assert.deepEqual(a.inscriptions.map((i) => i.id), [iS.id]);
    assert.deepEqual([a.inscriptions[0].rang, a.inscriptions[0].cumul], [2, 5], 'vraie place dans la file de toute l\'agence');
    assert.ok(!/mansouri|yacine|661 ?99|client karim/i.test(JSON.stringify(a)));
    const k = await ok(t.Karim, 'GET', 'all');
    assert.deepEqual(k.inscriptions.map((i) => i.id).sort(), [iK.id, iC.id].sort());
    assert.ok(!/ouali|fatima/i.test(JSON.stringify(k))); assert.ok(!JSON.stringify(k.inscriptions).includes('0770'));
    assert.equal((await ok(t.admin, 'GET', 'all')).inscriptions.length, 3);
    assert.equal(base().inscriptions[0].rang, undefined, 'le rang est calculé, jamais enregistré');
  });
  await test('un agent ne touche pas l\'inscription d\'un autre (404)', async () => {
    await refuse(404, null, t.Karim, 'PUT', `inscriptions/${iS.id}`, { note: 'x' });
    await refuse(404, null, t.Karim, 'DELETE', `inscriptions/${iS.id}`);
    await refuse(404, null, t.Karim, 'POST', `inscriptions/${iS.id}/rappel`, { reponse: 'refuse' });
    await refuse(404, null, t.Karim, 'POST', `inscriptions/${iS.id}/convertir`, { prix: 1 });
    await refuse(404, null, t.Sonia, 'PUT', `inscriptions/${iS.id}`, { clientId: t.KarimC.id });
    const r = await ok(t.Sonia, 'PUT', `inscriptions/${iS.id}`, { note: 'Avec ses parents', offreId: 'autre', userId: t.KarimId, rappels: [], procedureId: 'x' });
    assert.equal(r.offreId, omra.id); assert.equal(r.userId, t.SoniaId); assert.equal(r.procedureId, '');
  });
  await test('rappel : seulement après l\'ouverture, historique, injoignable revient demain', async () => {
    await refuse(400, /pas encore disponible/, t.Sonia, 'POST', `inscriptions/${iS.id}/rappel`, { reponse: 'interesse' });
    const o = await ok(t.Sonia, 'PUT', `offres/${omra.id}`, { etat: 'disponible', disponiblePar: 'Faux' });
    assert.equal(o.disponiblePar, 'Sonia'); assert.ok(Date.parse(o.disponibleLe)); assert.match(base().journal[0].details, /disponible/);
    for (const corps of [{}, { reponse: '' }, { reponse: 'peut-être' }, { reponse: 'injoignable', rappelerLe: jour(-1) }, { reponse: 'injoignable', rappelerLe: 'x' }]) await refuse(400, null, t.Sonia, 'POST', `inscriptions/${iS.id}/rappel`, corps);
    let r = await ok(t.Sonia, 'POST', `inscriptions/${iS.id}/rappel`, { reponse: 'injoignable' });
    assert.equal(r.rappelerLe, demain); assert.equal(r.rappels.length, 1); assert.equal(r.rappels[0].par, 'Sonia'); assert.equal(r.rappels[0].reponse, 'injoignable');
    r = await ok(t.Sonia, 'POST', `inscriptions/${iS.id}/rappel`, { reponse: 'interesse', rappelerLe: demain });
    assert.equal(r.rappelerLe, ''); assert.equal(r.rappels.length, 2);
    await ok(t.Karim, 'POST', `inscriptions/${iK.id}/rappel`, { reponse: 'refuse' });
    assert.deepEqual((await ok(t.Sonia, 'GET', 'all')).inscriptions.map((i) => [i.rang, i.cumul]), [[1, 4]], 'un refus libère sa place');
    assert.match(base().journal[0].action, /Rappel/);
  });
  await test('conversion refusée : prix à plusieurs non précisé, service inconnu, prix négatif ; rien n\'est créé', async () => {
    const nb = [base().clients.length, base().procedures.length, base().counters.client];
    await refuse(400, /4 personnes/, t.Sonia, 'POST', `inscriptions/${iS.id}/convertir`, {});
    for (const corps of [{ serviceId: 'inconnu', prix: 1 }, { prix: -5 }, { prix: 'x' }, { prix: 1, devise: '$' }]) await refuse(400, null, t.Sonia, 'POST', `inscriptions/${iS.id}/convertir`, corps);
    await disquePlein(() => refuse(503, null, t.Sonia, 'POST', `inscriptions/${iS.id}/convertir`, { prix: 900000 }));
    assert.deepEqual([base().clients.length, base().procedures.length, base().counters.client], nb, 'ni client à moitié créé, ni numéro perdu');
    assert.equal(chercher('inscriptions', iS.id).procedureId, ''); assert.equal(chercher('inscriptions', iS.id).nom, 'OUALI');
  });
  await test('conversion : client créé, procédure, une seule fois même en cliquant plusieurs fois', async () => {
    const rs = await Promise.all([1, 2, 3].map(() => req(t.Sonia, 'POST', `inscriptions/${iS.id}/convertir`, { prix: 1060000, ownerId: t.KarimId })));
    assert.deepEqual(rs.map((x) => x.status).sort(), [200, 400, 400]);
    const r = rs.find((x) => x.status === 200).json;
    assert.equal(r.clientCree, true); assert.equal(r.client.nom, 'OUALI'); assert.equal(r.client.ownerId, t.SoniaId); assert.match(r.client.numero, /^DV-/);
    assert.equal(r.procedure.prix, 1060000); assert.equal(r.procedure.nbVoyageurs, 4); assert.equal(r.procedure.nom, 'Omra après le Ramadan'); assert.equal(r.procedure.clientId, r.client.id);
    assert.equal(r.inscription.procedureId, r.procedure.id); assert.equal(r.inscription.clientId, r.client.id);
    await refuse(400, /déjà/, t.Sonia, 'POST', `inscriptions/${iS.id}/rappel`, { reponse: 'refuse' });
    await refuse(400, /client ne change plus/, t.Sonia, 'PUT', `inscriptions/${iS.id}`, { clientId: t.SoniaC.id });
  });
  await test('conversion : reprend le client qui a déjà ce téléphone chez cet agent, prix de l\'offre pour une personne', async () => {
    const c = await ok(t.Karim, 'POST', 'clients', { nom: 'Mansouri', prenom: 'Yacine', telephone: '+213661998877' });
    await ok(t.Karim, 'PUT', `clients/${c.id}`, { archive: true });
    const r = await ok(t.admin, 'POST', `inscriptions/${iK.id}/convertir`, {});
    assert.equal(r.clientCree, false); assert.equal(r.client.id, c.id); assert.equal(r.client.archive, false); assert.equal(r.procedure.prix, 265000); assert.equal(r.inscription.reponse, 'interesse');
    // Procédure supprimée (sans versement) : la personne reste sur la liste.
    await ok(t.Karim, 'DELETE', `procedures/${r.procedure.id}`);
    assert.equal(chercher('inscriptions', iK.id).procedureId, '');
  });
  await test('client confié à un autre agent : son inscription le suit ; client supprimé : elle disparaît', async () => {
    const c = await ok(t.Karim, 'POST', 'clients', { nom: 'Voyageur', telephone: '0550 10 10 10' });
    const i = await ok(t.Karim, 'POST', 'inscriptions', { offreId: omra.id, clientId: c.id });
    await ok(t.admin, 'PUT', `clients/${c.id}`, { ownerId: t.SoniaId });
    assert.ok((await ok(t.Sonia, 'GET', 'all')).inscriptions.some((x) => x.id === i.id)); assert.ok(!(await ok(t.Karim, 'GET', 'all')).inscriptions.some((x) => x.id === i.id));
    await ok(t.Sonia, 'DELETE', `clients/${c.id}`);
    assert.equal(base().inscriptions.some((x) => x.id === i.id), false);
  });
  await test('offre avec des inscrits : pas de suppression ; offre fermée : plus d\'inscription', async () => {
    await refuse(400, /Fermez-la/, t.admin, 'DELETE', `offres/${omra.id}`);
    await ok(t.Sonia, 'PUT', `offres/${omra.id}`, { etat: 'fermee' });
    await refuse(400, /fermée/, t.Sonia, 'POST', 'inscriptions', { offreId: omra.id, nom: 'Tard', telephone: '0550 12 12 12' });
    const o = await ok(t.Sonia, 'PUT', `offres/${omra.id}`, { etat: 'attente' });
    assert.equal(o.disponibleLe, '');
  });

  // ======================================================================
  titre('Droits : tour complet des nouvelles données');
  await test('/api/all d\'un agent ne contient que ses données', async () => {
    const a = await ok(t.Karim, 'GET', 'all');
    const texte = JSON.stringify(a);
    for (const x of base().clients.filter((c) => c.ownerId !== t.KarimId)) assert.ok(!texte.includes(`"nom":"${x.nom}"`) || x.nom === '', x.nom);
    const ids = new Set(a.clients.map((c) => c.id));
    for (const col of ['procedures', 'paiements', 'candidatures', 'pieces']) assert.ok(a[col].every((x) => ids.has(x.clientId)), col);
    for (const col of ['retraits', 'depenses', 'clotures']) assert.ok(a[col].every((x) => x.userId === t.KarimId), col);
    assert.ok(a.taches.every((x) => x.userId === t.KarimId || x.createdById === t.KarimId));
    assert.equal(a.moi, t.KarimId); assert.ok(!/pinHash|salt|cleUsb/.test(texte));
    assert.ok(!/pinHash|salt/.test(JSON.stringify(await ok(t.admin, 'GET', 'all'))));
  });
  await test('routes réservées à l\'administrateur, et fermées sans connexion', async () => {
    for (const [m, r] of [['GET', 'journal'], ['GET', 'server-info'], ['GET', 'disques'], ['POST', 'cle-usb'], ['POST', 'cle-usb/copier'], ['DELETE', 'cle-usb'], ['GET', 'sauvegardes'], ['POST', 'restaurer'], ['POST', 'backup'], ['PUT', 'settings']]) {
      await refuse(403, null, t.Karim, m, r, m === 'GET' || m === 'DELETE' ? undefined : {});
      await refuse(401, null, '', m, r, m === 'GET' || m === 'DELETE' ? undefined : {});
    }
    for (const r of ['all', 'cloture', 'export.xlsx']) await refuse(401, null, '', 'GET', r);
    for (const r of ['__proto__', 'constructor', 'toString']) await refuse(404, null, t.Karim, 'POST', r, {});
    await refuse(401, null, '__proto__', 'GET', 'me');
  });
  await test('chaque nouvel élément porte createdById', () => {
    for (const col of ['clients', 'procedures', 'paiements', 'retraits', 'users', 'candidatures', 'taches', 'depenses', 'clotures', 'pieces', 'offres', 'inscriptions']) assert.ok(base()[col].length && base()[col].every((x) => x.createdById), col);
  });
  await test('un compte avec des dépenses ou des clôtures ne se supprime pas', async () => {
    const u = await ok(t.admin, 'POST', 'users', { nom: 'Nadia', pin: '1234' });
    const j = (await ok('', 'POST', 'login', { userId: u.id, pin: '1234' })).token;
    const d = await ok(j, 'POST', 'depenses', { libelle: 'x', montant: 1 });
    await ok(j, 'POST', 'taches', { titre: 'à reprendre' });
    await refuse(400, /Désactivez/, t.admin, 'DELETE', `users/${u.id}`);
    await ok(t.admin, 'DELETE', `depenses/${d.id}`);
    await ok(t.admin, 'DELETE', `users/${u.id}`);
    assert.equal(base().taches.find((x) => x.titre === 'à reprendre').userId, t.adminId);
    await refuse(401, null, j, 'GET', 'me');
  });
  await test('le Journal ne contient ni mot de passe, ni code PIN, ni contenu de fichier', async () => {
    await ok(t.Sonia, 'POST', 'clients', { nom: 'Secret', mdpEmail: 'MotSecret99', comptes: [{ plateforme: 'CF', identifiant: 'i', motDePasse: 'AutreSecret88' }] });
    await ok(t.admin, 'PUT', `users/${t.KarimId}`, { pin: '98765' });
    const j = JSON.stringify(await ok(t.admin, 'GET', 'journal?limit=5000'));
    for (const s of ['MotSecret99', 'AutreSecret88', '98765', '%PDF']) assert.ok(!j.includes(s), s);
    assert.ok(j.includes('Versement annulé') && j.includes('Remboursement enregistré') && j.includes('Pièce jointe ajoutée'));
    assert.ok(!/modifié[^"]*8[Aa]utre/.test(j));
  });
  await test('un règlement fournisseur retiré est noté au Journal', async () => {
    const p = await ok(t.Sonia, 'POST', 'procedures', { clientId: t.SoniaC.id, nom: 'R', prix: 1, reglementsFournisseur: [{ montant: 123 }] });
    await ok(t.Sonia, 'PUT', `procedures/${p.id}`, { reglementsFournisseur: [] });
    assert.match(base().journal[0].details, /supprimé \(123 DA/);
  });

  // ======================================================================
  titre('Mise à jour des postes');
  await test('sans connexion : version, taille et empreinte du seul installateur prévu', async () => {
    assert.equal((await ok('', 'GET', 'status')).version, '2.0.0');
    const r = await ok('', 'GET', 'mise-a-jour');
    assert.deepEqual(r, { version: '2.0.0', disponible: true, taille: 14, sha256: crypto.createHash('sha256').update('contenu fictif').digest('hex') });
    const f = await req('', 'GET', 'mise-a-jour/installateur');
    assert.equal(f.buf.toString(), 'contenu fictif'); assert.equal(f.headers.get('content-length'), '14');
    for (const x of ['mise-a-jour/secret.txt', 'mise-a-jour/installateur/secret.txt', 'mise-a-jour/..%2Fsecret.txt', 'mise-a-jour/%2e%2e%5csecret.txt']) assert.notEqual((await req('', 'GET', x)).status, 200, x);
    fs.writeFileSync(path.join(maj, 'Installer-Deniz-Voyages-Gestion-2.0.0.exe'), 'nouveau contenu');
    assert.equal((await ok('', 'GET', 'mise-a-jour')).taille, 15, 'fichier changé : empreinte recalculée');
  });

  // ======================================================================
  titre('Export Excel');
  const lire = async (j) => { const X = require('exceljs'); const wb = new X.Workbook(); await wb.xlsx.load((await req(j, 'GET', 'export.xlsx')).buf); return wb; };
  const colonne = (ws, nom) => { const i = ws.getRow(1).values.indexOf(nom); assert.ok(i > 0, `${ws.name} : colonne ${nom}`); return ws.getColumn(i).values.slice(2); };
  await test('nouveaux onglets, nouvelles colonnes, somme des versements juste', async () => {
    const wb = await lire(t.admin);
    const la = wb.getWorksheet('Liste d\'attente');
    assert.equal(colonne(la, 'Offre').length, 3); assert.ok(colonne(la, 'Nom').includes('OUALI Fatima')); assert.ok(colonne(la, 'Téléphone').includes('0770 11 22 33'));
    for (const n of ['Candidatures', 'Dépenses', 'Clôtures', 'Tâches']) assert.ok(wb.getWorksheet(n), n);
    const pr = wb.getWorksheet('Procédures');
    for (const n of ['Destination', 'Accompagnants', 'Centre visa', 'N° dossier visa', 'Résultat visa']) colonne(pr, n);
    const ve = wb.getWorksheet('Versements');
    assert.ok(colonne(ve, 'Type').includes('Remboursement')); assert.ok(colonne(ve, 'Motif').includes('Doublon')); assert.ok(colonne(ve, 'Annulé le').some(Boolean));
    const attendu = base().paiements.reduce((s, v) => s + serveurCalculs.valeurPaiement(v), 0);
    assert.ok(Math.abs(colonne(ve, 'Montant').reduce((a, b) => a + (b || 0), 0) - attendu) < 0.001);
    assert.ok(colonne(wb.getWorksheet('Clôtures'), 'Écart').length >= 4);
  });
  await test('l\'export d\'un agent ne contient que ses données', async () => {
    const wb = await lire(t.Karim);
    let texte = '';
    wb.eachSheet((ws) => ws.eachRow((r) => { texte += JSON.stringify(r.values); }));
    for (const s of ['CLIENT SONIA', 'CAISSE', 'Université de Lille', 'Encre', 'Doublon', 'OUALI', '0770 11 22 33",1']) assert.ok(!texte.includes(s), s);
    assert.ok(texte.includes('CLIENT KARIM'));
  });
  await arreter();

  // ======================================================================
  titre('Sauvegarde du jour, clé USB');
  const d2 = dossier('sauve');
  const cleA = dossier('lecteur-E'); const autre = dossier('lecteur-F'); const cleB = path.join(RACINE, 'lecteur-G');
  let branches = [cleA, autre];
  await demarrer(d2, { lecteurs: () => branches });
  const s = await equipe();
  const scan = async () => { await ok(s.Sonia, 'POST', `clients/${s.SoniaC.id}/scan`, { image: `data:image/jpeg;base64,${JPG.toString('base64')}` }); return chercher('clients', s.SoniaC.id).scanPasseport; };
  const unScan = await scan();
  const unePiece = (await envoyer(s.Sonia, PDF, 'contrat.pdf', s.SoniaC.id)).json;
  const verse = await ok(s.Sonia, 'POST', 'paiements', { procedureId: s.SoniaP.id, montant: 12000 });
  const sauve = path.join(d2, 'sauvegardes');
  await test('la sauvegarde copie scans et pièces, seulement les nouveaux', async () => {
    const r = await ok(s.admin, 'POST', 'backup');
    assert.equal(r.fichiers, 2);
    assert.deepEqual(fs.readFileSync(path.join(sauve, 'pieces', unePiece.fichier)), PDF); assert.ok(fs.existsSync(path.join(sauve, 'scans', unScan)));
    assert.equal((await ok(s.admin, 'POST', 'backup')).fichiers, 0);
  });
  await test('le lecteur des données n\'est jamais proposé (lecteurs simulés, aucun vrai lecteur touché)', async () => {
    const racine = path.parse(d2).root; const vrais = [fs.readFileSync, fs.statfsSync];
    fs.readFileSync = (p, ...x) => { if (String(p).startsWith('Q:')) throw new Error('simulé'); return vrais[0](p, ...x); };
    fs.statfsSync = () => ({ bavail: 10, blocks: 20, bsize: 1000 });
    branches = [racine, racine.toLowerCase(), 'Q:\\'];
    try { assert.deepEqual(await ok(s.admin, 'GET', 'disques'), [{ lecteur: 'Q:\\', libre: 10000, total: 20000, sauvegardePresente: false, configuree: false }]); } finally { [fs.readFileSync, fs.statfsSync] = vrais; branches = [cleA, autre]; }
  });
  const repertoire = path.join(cleA, 'Deniz Voyages Sauvegarde');
  await test('clé USB : liste des lecteurs, configuration, première copie', async () => {
    assert.deepEqual((await ok(s.admin, 'GET', 'server-info')).cleUsb, { configuree: false, branchee: false, derniere: '', joursDepuis: null });
    assert.deepEqual((await ok(s.admin, 'GET', 'disques')).map((x) => x.lecteur), [cleA, autre]);
    await refuse(400, /configurée/, s.admin, 'POST', 'cle-usb/copier');
    for (const lecteur of [d2, 'C:\\', '..', '', null, { a: 1 }]) await refuse(400, /branchée/, s.admin, 'POST', 'cle-usb', { lecteur });
    const r = await ok(s.admin, 'POST', 'cle-usb', { lecteur: cleA });
    assert.equal(r.configuree, true); assert.equal(r.branchee, true); assert.equal(r.joursDepuis, 0); assert.equal(r.fichiers, 2);
    const f = path.join(repertoire, `sauvegarde-${jour()}.json`);
    const copie = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.equal(copie.paiements.length, 1); assert.deepEqual(copie.sessions, {}, 'aucune connexion sur la clé');
    assert.ok(fs.existsSync(path.join(repertoire, 'pieces', unePiece.fichier)));
    assert.equal(fs.readdirSync(repertoire).filter((x) => x.endsWith('.tmp')).length, 0);
    assert.equal((await ok(s.admin, 'GET', 'disques'))[0].configuree, true);
  });
  await test('la clé est retrouvée par son repère quand sa lettre change', async () => {
    fs.cpSync(cleA, cleB, { recursive: true });
    branches = [autre];
    assert.equal((await ok(s.admin, 'GET', 'server-info')).cleUsb.branchee, false);
    await refuse(400, /pas branchée/, s.admin, 'POST', 'cle-usb/copier');
    branches = [autre, cleB];
    assert.equal((await ok(s.admin, 'GET', 'server-info')).cleUsb.branchee, true);
    await ok(s.admin, 'POST', 'cle-usb/copier');
    branches = [cleA, autre];
  });
  await test('copie automatique une fois par jour, dès que la clé est branchée', async () => {
    assert.equal(await srv.sauvegardes.copieAutomatique(), false, 'déjà faite aujourd\'hui');
    srv.store.transact((d) => { d.settings.cleUsb.derniere = new Date(Date.now() - 3 * 86400e3).toISOString(); });
    assert.equal((await ok(s.admin, 'GET', 'server-info')).cleUsb.joursDepuis, 3);
    branches = [];
    assert.equal(await srv.sauvegardes.copieAutomatique(), false, 'clé absente');
    branches = [cleA, autre];
    assert.equal(await srv.sauvegardes.copieAutomatique(), true);
    assert.equal((await ok(s.admin, 'GET', 'server-info')).cleUsb.joursDepuis, 0);
  });
  await test('copie interrompue : message clair, ancienne sauvegarde intacte, pas de date mensongère', async () => {
    const f = path.join(repertoire, `sauvegarde-${jour()}.json`);
    const avantF = fs.readFileSync(f, 'utf8'); const derniere = base().settings.cleUsb.derniere;
    const vrai = fs.renameSync;
    fs.renameSync = (a, b) => { if (String(b).startsWith(repertoire)) { const e = new Error('x'); e.code = 'ENOSPC'; throw e; } return vrai(a, b); };
    try { await refuse(503, /pleine/, s.admin, 'POST', 'cle-usb/copier'); } finally { fs.renameSync = vrai; }
    assert.equal(fs.readFileSync(f, 'utf8'), avantF); assert.equal(base().settings.cleUsb.derniere, derniere);
    assert.equal(fs.readdirSync(repertoire).filter((x) => x.endsWith('.tmp')).length, 0);
  });

  // ======================================================================
  titre('Restauration');
  const locale = `sauvegarde-${jour()}.json`;
  await test('liste : date, taille, nombre de clients et de versements, locale et clé', async () => {
    fs.writeFileSync(path.join(sauve, 'sauvegarde-2026-01-01.json'), '{ abîmé');
    fs.writeFileSync(path.join(sauve, 'notes.json'), '{}');
    const l = await ok(s.admin, 'GET', 'sauvegardes');
    const a = l.find((x) => x.source === 'locale' && x.fichier === locale);
    assert.equal(a.clients, 2); assert.equal(a.versements, 1); assert.ok(a.taille > 100 && Date.parse(a.date)); assert.equal(a.lisible, true);
    assert.ok(l.some((x) => x.source === 'cle' && x.fichier === locale));
    assert.equal(l.find((x) => x.fichier === 'sauvegarde-2026-01-01.json').lisible, false);
    assert.ok(!l.some((x) => x.fichier === 'notes.json'));
  });
  const etat = () => JSON.stringify({ ...base(), journal: 0, rev: 0 });
  await test('refus : mauvais PIN, chemin libre, fichier abîmé, source inconnue ; rien ne change', async () => {
    const e = etat();
    await refuse(403, /PIN/, s.admin, 'POST', 'restaurer', { source: 'locale', fichier: locale, pin: '0000' });
    assert.equal((await ok(s.admin, 'GET', 'me')).nom, 'Amine', 'une erreur de PIN ne déconnecte pas');
    for (const fichier of [`..\\sauvegardes\\${locale}`, `../sauvegardes/${locale}`, path.join(sauve, locale), '../donnees.json', 'notes.json', 'inconnu.json', null, ['x'], '__proto__']) {
      await refuse(404, /introuvable/, s.admin, 'POST', 'restaurer', { source: 'locale', fichier, pin: '1234' });
    }
    await refuse(400, /abîmé/, s.admin, 'POST', 'restaurer', { source: 'locale', fichier: 'sauvegarde-2026-01-01.json', pin: '1234' });
    await refuse(400, null, s.admin, 'POST', 'restaurer', { source: 'ailleurs', fichier: locale, pin: '1234' });
    for (const [n, contenu] of [['2026-01-02', '{}'], ['2026-01-03', JSON.stringify({ ...base(), users: [] })], ['2026-01-04', JSON.stringify({ ...base(), schema: 99 })], ['2026-01-05', JSON.stringify({ ...base(), clients: [{ nom: 'sans id' }] })]]) {
      fs.writeFileSync(path.join(sauve, `sauvegarde-${n}.json`), contenu);
      await refuse(400, null, s.admin, 'POST', 'restaurer', { source: 'locale', fichier: `sauvegarde-${n}.json`, pin: '1234' });
    }
    assert.equal(etat(), e);
    assert.equal(fichiersDe(sauve).filter((f) => f.startsWith('avant-restauration')).length, 0);
  });
  let copieAvant;
  await test('restauration réussie : données, fichiers remis, session gardée, numéros qui ne reculent pas', async () => {
    // Après la sauvegarde : un versement de plus, une pièce effacée, une pièce ajoutée.
    await ok(s.Sonia, 'POST', 'paiements', { procedureId: s.SoniaP.id, montant: 500 });
    await ok(s.Sonia, 'POST', `paiements/${verse.id}/rembourser`, { montant: 1 });
    const nouvellePiece = (await envoyer(s.Sonia, PNG, 'nouvelle.png', s.SoniaC.id)).json;
    await ok(s.Sonia, 'DELETE', `pieces/${unePiece.id}`);
    assert.ok(!fs.existsSync(path.join(d2, 'pieces', unePiece.fichier)));
    const actuel = JSON.stringify(base()); const rev = base().rev;
    const r = await ok(s.admin, 'POST', 'restaurer', { source: 'locale', fichier: locale, pin: '1234' });
    copieAvant = r.copie;
    assert.match(r.copie, /^avant-restauration-\d{4}-\d\d-\d\d-\d{6}\.json$/);
    assert.equal(fs.readFileSync(path.join(sauve, r.copie), 'utf8'), actuel, 'l\'état d\'avant est gardé à l\'identique');
    assert.equal(r.fichiersRemis, 1); assert.equal(r.fichiersManquants, 0); assert.equal(r.sessionGardee, true);
    assert.equal(base().paiements.length, 1); assert.equal(base().pieces.length, 1);
    assert.deepEqual(fs.readFileSync(path.join(d2, 'pieces', unePiece.fichier)), PDF);
    assert.ok(fs.existsSync(path.join(d2, 'pieces', nouvellePiece.fichier)), 'les fichiers récents ne sont pas effacés');
    assert.ok(fs.existsSync(path.join(sauve, 'pieces', nouvellePiece.fichier)));
    assert.equal((await ok(s.admin, 'GET', 'me')).nom, 'Amine');
    await refuse(401, null, s.Sonia, 'GET', 'me');
    assert.ok(base().rev > rev, 'les postes rechargent les données'); assert.ok(base().settings.cleUsb, 'la clé de ce PC reste configurée');
    assert.match(base().journal[0].action, /restaurée/);
    s.Sonia = (await ok('', 'POST', 'login', { userId: s.SoniaId, pin: '1234' })).token;
    assert.equal((await ok(s.Sonia, 'POST', 'paiements', { procedureId: s.SoniaP.id, montant: 5 })).recu, `R-${an}-0003`, 'R-0002 a déjà été donné à un client');
    assert.equal((await ok(s.Sonia, 'POST', `paiements/${verse.id}/rembourser`, { montant: 1 })).recu, `RB-${an}-0002`);
  });
  await test('on peut revenir à l\'état d\'avant la restauration', async () => {
    const r = await ok(s.admin, 'POST', 'restaurer', { source: 'locale', fichier: copieAvant, pin: '1234' });
    assert.equal(r.ok, true);
    assert.deepEqual(base().paiements.map((v) => v.montant), [12000, 500, 1]);
    assert.equal(base().pieces[0].nom, 'nouvelle.png');
    s.Sonia = (await ok('', 'POST', 'login', { userId: s.SoniaId, pin: '1234' })).token;
    assert.equal((await req(s.Sonia, 'GET', `pieces/${base().pieces[0].id}/fichier`)).status, 200);
  });
  await test('écriture impossible pendant la restauration : l\'état actuel reste entier, en mémoire et sur le disque', async () => {
    const e = etat(); const disque = fs.readFileSync(path.join(d2, 'donnees.json'), 'utf8');
    fs.unlinkSync(path.join(d2, 'pieces', unePiece.fichier));
    await disquePlein(() => refuse(503, null, s.admin, 'POST', 'restaurer', { source: 'locale', fichier: locale, pin: '1234' }));
    assert.equal(etat(), e); assert.equal(fs.readFileSync(path.join(d2, 'donnees.json'), 'utf8'), disque);
    assert.ok(!fs.existsSync(path.join(d2, 'pieces', unePiece.fichier)), 'fichier remis puis retiré');
    assert.equal((await ok(s.Sonia, 'GET', 'me')).nom, 'Sonia');
  });
  await test('si la copie de sécurité échoue, rien n\'est restauré', async () => {
    const e = etat(); const vrai = fs.renameSync;
    fs.renameSync = (a, b) => { if (String(b).includes('avant-restauration')) { const x = new Error('x'); x.code = 'ENOSPC'; throw x; } return vrai(a, b); };
    try { await refuse(503, /Rien n'a été restauré/, s.admin, 'POST', 'restaurer', { source: 'locale', fichier: locale, pin: '1234' }); } finally { fs.renameSync = vrai; }
    assert.equal(etat(), e);
  });
  await test('une sauvegarde avec des noms de fichiers piégés ne copie et ne lit rien ailleurs', async () => {
    const b = JSON.parse(fs.readFileSync(path.join(sauve, locale), 'utf8'));
    b.pieces[0].fichier = '..\\..\\donnees.json'; b.clients[0].scanPasseport = '../../x.jpg';
    fs.writeFileSync(path.join(sauve, 'sauvegarde-2026-01-06.json'), JSON.stringify(b));
    const r = await ok(s.admin, 'POST', 'restaurer', { source: 'locale', fichier: 'sauvegarde-2026-01-06.json', pin: '1234' });
    assert.equal(r.fichiersManquants, 2);
    await refuse(404, null, s.admin, 'GET', `pieces/${b.pieces[0].id}/fichier`);
  });
  await test('une base 1.4 se restaure et se met à niveau ; l\'administrateur absent de la sauvegarde n\'est pas enfermé dehors', async () => {
    fs.writeFileSync(path.join(sauve, 'sauvegarde-2026-01-07.json'), avantTexte);
    const r = await ok(s.admin, 'POST', 'restaurer', { source: 'locale', fichier: 'sauvegarde-2026-01-07.json', pin: '1234' });
    assert.equal(r.sessionGardee, true); assert.equal(r.compte.nom, 'Amine');
    assert.equal(base().schema, 3); assert.equal(base().paiements.length, 3); assert.equal(base().users.length, 2, 'même prénom : pas de compte en double');
    assert.equal((await ok(s.admin, 'GET', 'me')).admin, true);
    const b = JSON.parse(avantTexte); b.users[0].nom = 'Ancien patron';
    fs.writeFileSync(path.join(sauve, 'sauvegarde-2026-01-08.json'), JSON.stringify(b));
    srv.store.transact((d) => { d.users[0].id = 'nouvel-admin'; d.users[0].catalogue = 'nouvel-admin'; for (const k of Object.keys(d.sessions)) d.sessions[k].userId = 'nouvel-admin'; });
    const r2 = await ok(s.admin, 'POST', 'restaurer', { source: 'locale', fichier: 'sauvegarde-2026-01-08.json', pin: '1234' });
    assert.equal(r2.compte.id, 'nouvel-admin'); assert.equal(base().users.length, 3);
    assert.equal((await ok(s.admin, 'GET', 'me')).admin, true);
  });
  await test('nouveau PC sur l\'ancienne clé : la sauvegarde du jour de la clé n\'est pas écrasée, puis restaurée', async () => {
    await arreter();
    const d3 = dossier('nouveau-pc');
    await demarrer(d3, { lecteurs: () => [cleA] });
    const j = (await ok('', 'POST', 'setup', { nom: 'Amine', pin: '5678' })).token;
    const r = await ok(j, 'POST', 'cle-usb', { lecteur: cleA });
    assert.equal(r.configuree, true);
    const l = (await ok(j, 'GET', 'sauvegardes')).filter((x) => x.source === 'cle' && x.clients === 2);
    assert.ok(l.length >= 1, 'la sauvegarde de l\'ancien PC est toujours là');
    const x = await ok(j, 'POST', 'restaurer', { source: 'cle', fichier: l[0].fichier, pin: '5678' });
    assert.equal(x.fichiersRemis, 2); assert.equal(base().clients.length, 2);
    assert.ok(fs.existsSync(path.join(d3, 'pieces', unePiece.fichier)) && fs.existsSync(path.join(d3, 'scans', unScan)));
    assert.equal((await ok(j, 'GET', 'me')).nom, 'Amine');
  });
  await test('5 mauvais PIN bloquent la restauration et la connexion', async () => {
    const j = Object.keys(base().sessions)[0]; const id = base().sessions[j].userId;
    for (let i = 0; i < 5; i++) await refuse(403, /PIN/, j, 'POST', 'restaurer', { source: 'cle', fichier: 'x', pin: '9999' });
    await refuse(429, /Trop d'essais/, j, 'POST', 'restaurer', { source: 'cle', fichier: 'x', pin: '1234' });
    await refuse(429, null, '', 'POST', 'login', { userId: id, pin: '1234' });
  });
  await test('oublier la clé ne supprime rien dessus', async () => {
    const j = Object.keys(base().sessions)[0];
    assert.equal((await ok(j, 'DELETE', 'cle-usb')).configuree, false);
    assert.ok(fs.existsSync(path.join(repertoire, 'pieces', unePiece.fichier)));
  });
  await test('une adresse invalide ne fait pas tomber le serveur', async () => {
    const net = require('net');
    await new Promise((resolve) => { const c = net.connect(PORT, '127.0.0.1', () => c.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')); c.on('data', () => {}); c.on('close', resolve); c.on('error', resolve); });
    assert.equal((await req('', 'GET', 'status')).status, 200);
  });
  await arreter();

  // ======================================================================
  titre('Calculs de l\'interface (src/lib)');
  const lib = (f) => import(pathToFileURL(path.join(__dirname, '..', 'src', 'lib', f)).href);
  const calc = await lib('calc.js'); const journeeLib = await lib('journee.js'); const { maJournee } = journeeLib; const { evenements } = await lib('agenda.js'); const stats = await lib('stats.js');
  const M = new Date(2026, 11, 19, 10, 40); // samedi 19 décembre 2026, 10 h 40
  const vide = (plus) => ({ moi: 'u1', clients: [], procedures: [], paiements: [], retraits: [], depenses: [], taches: [], candidatures: [], clotures: [], recurrentes: [], pieces: [], services: [], users: [{ id: 'u1', nom: 'Amine' }, { id: 'u2', nom: 'Sonia' }], settings: { delaiRelance: 15 }, ...plus });
  const cl = (id, plus) => ({ id, nom: id.toUpperCase(), prenom: 'P', ownerId: 'u1', archive: false, dateInscription: '2026-01-01', ...plus });
  const pr = (id, clientId, plus) => ({ id, clientId, nom: 'Dossier', prix: 1000, remise: 0, devise: 'DA', statut: 'En cours', dateAjout: '2026-12-10', voyageurs: [], visa: null, destination: '', ...plus });
  const pa = (id, p, montant, date, plus) => ({ id, procedureId: p.id, clientId: p.clientId, devise: p.devise, montant, date, mode: 'Espèces', recu: id, type: 'versement', ...plus });

  await test('règle unique : annulé 0, remboursement négatif, reçu 1.4 sans type positif', () => {
    for (const f of [calc.valeurPaiement, serveurCalculs.valeurPaiement]) {
      assert.equal(f({ montant: 5 }), 5); assert.equal(f({ montant: 5, type: 'remboursement' }), -5);
      assert.equal(f({ montant: 5, annule: { le: 'x' } }), 0); assert.equal(f({ montant: 5, type: 'remboursement', annule: { le: 'x' } }), 0);
    }
  });
  await test('serveur et interface : mêmes totaux sur 3000 cas tirés au hasard', () => {
    let g = 7; const h = (n) => { g = (g * 16807) % 2147483647; return g % n; };
    for (let i = 0; i < 3000; i++) {
      const p = pr('p', 'c', { prix: h(1e6) / 100, remise: h(2000) / 100, statut: h(4) ? 'En cours' : 'Annulé' });
      const v = Array.from({ length: h(7) }, () => ({ procedureId: h(6) ? 'p' : 'q', montant: h(1e6) / 100, ...(h(3) ? {} : { type: 'remboursement' }), ...(h(4) ? {} : { annule: { le: 'x' } }) }));
      const a = calc.procTotals(p, v); const b = serveurCalculs.procTotals(p, v);
      for (const k of Object.keys(b)) assert.equal(a[k], b[k], `${k} ${JSON.stringify({ p, v })}`);
    }
  });
  const p1 = pr('p1', 'c1'); const eur = pr('p2', 'c1', { devise: '€', prix: 500 });
  const argent = vide({ clients: [cl('c1')], procedures: [{ ...p1, reglementsFournisseur: [{ montant: 100, date: '2026-12-05', mode: 'Espèces' }] }, eur],
    paiements: [pa('R-2026-0001', p1, 800, '2026-12-01'), pa('R-2026-0002', p1, 300, '2026-12-09', { annule: { le: 'x' } }), pa('RB-2026-0001', p1, 50, '2026-12-08', { type: 'remboursement', remboursementDe: 'R-2026-0001' }), pa('R-2026-0003', eur, 200, '2026-12-03', { mode: 'Carte' })],
    retraits: [{ userId: 'u1', montant: 20, devise: 'DA', date: '2026-12-06' }], depenses: [{ userId: 'u1', montant: 30, devise: 'DA', date: '2026-12-07', categorie: 'Loyer' }, { userId: 'u1', montant: 999, devise: 'DA', date: '2026-11-07' }] });
  await test('totaux, dernier versement, caisse et graphiques suivent la règle', () => {
    const tot = calc.clientTotals('c1', argent);
    assert.equal(tot.DA.paye, 750); assert.equal(tot.DA.reste, 250); assert.equal(tot['€'].paye, 200);
    assert.equal(calc.lastPaymentDate('c1', argent), '2026-12-03');
    const c = calc.caisse(argent, '2026-12');
    assert.deepEqual([c.encaisse.DA, c.rembourse.DA, c.fournisseurs.DA, c.retraits.DA, c.depenses.DA, c.solde.DA], [800, 50, 100, 20, 30, 600]);
    assert.deepEqual(c.parMode, { 'Espèces': { DA: 750, '€': 0 }, Carte: { DA: 0, '€': 200 } });
    assert.equal(c.solde['€'], 200);
    assert.equal(calc.resteRemboursable(argent.paiements[0], argent.paiements), 750);
    assert.deepEqual(calc.controles(argent).filter((x) => x.kind === 'recus'), [], 'un reçu annulé ne manque pas');
    const maintenant = new Date(); const ym = `${maintenant.getFullYear()}-${p2(maintenant.getMonth() + 1)}`;
    const mc = calc.monthlyCash({ ...argent, paiements: argent.paiements.map((v) => ({ ...v, date: `${ym}-01` })) }, 2);
    assert.equal(mc[1].DA, 750); assert.equal(mc[1]['€'], 200);
  });
  await test('clôture du serveur et caisse de l\'interface donnent le même total', () => {
    const jc = '2026-12-01';
    const data = { ...argent, paiements: argent.paiements.map((v) => ({ ...v, date: jc })), retraits: argent.retraits.map((x) => ({ ...x, date: jc })), depenses: argent.depenses.map((x) => ({ ...x, date: jc })), procedures: argent.procedures.map((p) => ({ ...p, reglementsFournisseur: (p.reglementsFournisseur || []).map((x) => ({ ...x, date: jc })) })) };
    const l = serveurCalculs.lignesCloture(data, jc, 'u1'); const c = calc.caisse(data, jc);
    for (const d of ['DA', '€']) assert.equal(l.filter((x) => x.devise === d).reduce((a, x) => a + x.attendu, 0), c.solde[d]);
  });
  await test('bénéfice : encaissé − remboursé − fournisseurs − dépenses, retraits à part', () => {
    const b = stats.benefice(argent, '2026-12');
    assert.deepEqual(b.DA, { encaisse: 800, rembourse: 50, fournisseurs: 100, depenses: 30, benefice: 620, retraits: 20 });
    assert.equal(b['€'].benefice, 200);
  });
  await test('clients archivés : hors des listes de travail, mais toujours dans les chiffres', () => {
    const p = { dateAjout: '2026-10-01', dateRdv: '2026-12-20', annulerAvant: '2026-12-19T18:00', limiteEmission: '2026-12-20', fournisseur: 'X', coutFournisseur: 10, fournisseurAvant: '2026-12-18', dateDepart: '2026-12-21', statut: 'Documents manquants' };
    const faire = (archive) => vide({ clients: [cl('c1', { archive, passeportExpiration: '2026-12-01' })], procedures: [pr('p1', 'c1', p)], taches: [{ id: 't', titre: 'x', date: '2026-12-19', clientId: 'c1', userId: 'u1' }], candidatures: [{ id: 'k', clientId: 'c1', ecole: 'L', statut: 'À préparer', dateLimite: '2026-12-20' }] });
    const actif = faire(false); const archive = faire(true);
    assert.deepEqual([...new Set(maJournee(actif, M).map((x) => x.type))].sort(), ['annulation', 'billet', 'candidature', 'depart', 'documents', 'fournisseur', 'impaye', 'passeport', 'rdv', 'tache']);
    assert.deepEqual(maJournee(archive, M), []); assert.deepEqual(evenements(archive, '2026-12-01', '2026-12-31'), []);
    const r = calc.relances(archive, M); assert.equal(r.impayes.length + r.rdv.length + r.bloques.length, 0);
    for (const f of ['annulations', 'emissions', 'supplierAlerts', 'passportAlerts']) { assert.equal(calc[f](actif, M).length, 1, f); assert.equal(calc[f](archive, M).length, 0, f); }
    assert.equal(calc.globalStats(archive).DA.reste, 1000);
  });
  await test('passeports des accompagnants contrôlés, une fois par personne, pas pour un voyage fini ou annulé', () => {
    const v = { id: 'v1', nom: 'HAMDI', prenom: 'Lyna', passeportExpiration: '2027-06-02' };
    const d = vide({ clients: [cl('c1', { passeportExpiration: '2031-01-01' })], procedures: [pr('a', 'c1', { voyageurs: [v], dateDepart: '2027-02-14' }), pr('b', 'c1', { voyageurs: [{ ...v, id: 'v2' }] }), pr('e', 'c1', { voyageurs: [{ id: 'z', nom: 'VIEUX', passeportExpiration: '2020-01-01' }], dateDepart: '2026-01-01' }), pr('f', 'c1', { statut: 'Annulé', voyageurs: [{ id: 'y', nom: 'NON', passeportExpiration: '2020-01-01' }] })] });
    const a = calc.passportAlerts(d, M);
    assert.equal(a.length, 1); assert.equal(a[0].voyageur.prenom, 'Lyna'); assert.equal(a[0].info.state, 'refuse'); assert.equal(a[0].proc.id, 'a');
    assert.match(maJournee(d, M).find((x) => x.type === 'passeport').titre, /Lyna/);
  });
  await test('maJournee : la journée du brief, dans l\'ordre', () => {
    const d = vide({
      clients: ['yasmine', 'ilyes', 'hamdi', 'rayan', 'sarah', 'lina', 'walid'].map((x) => cl(x)),
      procedures: [
        pr('1', 'yasmine', { prix: 0, fournisseur: 'Air Algérie', coutFournisseur: 42000, fournisseurAvant: '2026-12-18' }),
        pr('2', 'ilyes', { prix: 0, limiteEmission: '2026-12-19T14:00', pnr: 'QX7R2L' }),
        pr('3', 'hamdi', { prix: 0, dateRdv: '2026-12-19', visa: { centre: 'TLS', dates: {}, resultat: '' }, voyageurs: [{ id: 'a', nom: 'A' }, { id: 'b', nom: 'B' }, { id: 'c', nom: 'C' }] }),
        pr('4', 'rayan', { prix: 0, annulerAvant: '2026-12-19T18:00', annulerNote: 'Sinon 180 €' }),
        pr('6', 'lina', { prix: 0, dateRdv: '2026-12-22', checklist: [{ label: 'A', fait: false }, { label: 'B', fait: false }, { label: 'C', fait: true }] }),
        pr('7', 'walid', { prix: 28500, dateAjout: '2026-11-08' }),
      ],
      taches: [{ id: 't', titre: 'Rappeler Mme SAIDI', date: '2026-12-19', heure: '', userId: 'u1' }, { id: 'f', titre: 'faite', date: '2026-12-19', userId: 'u1', fait: true }, { id: 'l', titre: 'loin', date: '2027-03-01', userId: 'u1' }],
      candidatures: [{ id: 'k', clientId: 'sarah', ecole: 'Université de Lille', formation: 'Master', statut: 'À préparer', dateLimite: '2026-12-20' }, { id: 'e', clientId: 'sarah', ecole: 'Envoyée', statut: 'Envoyée', dateLimite: '2026-12-20' }],
      clotures: [{ userId: 'u1', date: '2026-12-18', lignes: [] }],
    });
    const j = maJournee(d, M);
    assert.deepEqual(j.map((x) => `${x.urgence}:${x.type}`), ['retard:fournisseur', 'aujourdhui:billet', 'aujourdhui:annulation', 'aujourdhui:rdv', 'aujourdhui:tache', 'aujourdhui:cloture', 'bientot:candidature', 'bientot:rdv', 'bientot:documents', 'bientot:impaye']);
    assert.equal(j[0].montant, 42000); assert.equal(j[0].devise, 'DA'); assert.equal(j[0].client.id, 'yasmine');
    assert.match(j.find((x) => x.type === 'rdv').detail, /TLS · 4 personnes/);
    assert.equal(j.at(-1).montant, 28500); assert.match(j.at(-1).detail, /41 jours/);
    assert.equal(new Set(j.map((x) => x.id)).size, j.length);
    for (const x of j) for (const k of ['id', 'type', 'urgence', 'quand', 'titre', 'detail', 'client', 'proc', 'montant', 'devise']) assert.ok(k in x, k);
    const apres = maJournee(d, new Date(2026, 11, 19, 14, 1));
    assert.equal(apres.find((x) => x.type === 'billet').urgence, 'retard');
  });
  await test('maJournee : clôture oubliée en retard, DA et € en deux lignes', () => {
    const p = pr('p', 'c1', { dateAjout: '2026-10-01' }); const q = pr('q', 'c1', { dateAjout: '2026-10-01', devise: '€', prix: 100 });
    const d = vide({ clients: [cl('c1')], procedures: [p, q], paiements: [pa('R1', p, 10, '2026-12-17')], settings: { delaiRelance: 1 }, clotures: [{ userId: 'u1', date: '2026-12-15', lignes: [] }] });
    const j = maJournee(d, M);
    assert.equal(j[0].id, 'cloture-2026-12-17'); assert.equal(j[0].urgence, 'retard');
    assert.deepEqual(j.filter((x) => x.type === 'impaye').map((x) => [x.devise, x.montant]), [['DA', 990], ['€', 100]]);
    assert.ok(!maJournee({ ...d, clotures: [] }, M).some((x) => x.type === 'cloture'), 'sans habitude de clôture : aucun reproche');
  });
  await test('liste d\'attente : ordre, rang, places, personnes à rappeler et « Ma journée »', () => {
    const ins = (id, date, plus) => ({ id, offreId: 'o', clientId: '', nom: id, prenom: '', telephone: '0', personnes: 2, date, createdAt: '2026-12-01T10:00:00Z', reponse: '', rappelerLe: '', procedureId: '', rappels: [], userId: 'u1', ...plus });
    const d = vide({ clients: [cl('c1', { telephone: '0555' }), cl('c2', { archive: true })], offres: [{ id: 'o', nom: 'Omra après le Ramadan', periode: 'après le Ramadan', places: 5, etat: 'disponible', createdById: 'u2' }, { id: 'p', nom: 'Circuit', etat: 'attente', dateEstimee: '2026-12-19', createdById: 'u1' }, { id: 'q', nom: 'Loin', etat: 'attente', dateEstimee: '2026-12-20', createdById: 'u1' }],
      inscriptions: [ins('tard', '2026-12-10'), ins('tot', '2026-12-01'), ins('non', '2026-12-02', { reponse: 'refuse' }), ins('client', '2026-12-05', { clientId: 'c1' }), ins('demain', '2026-12-11', { reponse: 'injoignable', rappelerLe: '2026-12-20' }), ins('revient', '2026-12-12', { reponse: 'injoignable', rappelerLe: '2026-12-19' }), ins('oui', '2026-12-13', { reponse: 'interesse' }), ins('vendu', '2026-12-14', { procedureId: 'x' }), ins('archive', '2026-12-15', { clientId: 'c2' })] });
    const l = journeeLib.listeAttente(d, 'o');
    assert.deepEqual(l.slice(0, 4).map((x) => [x.inscription.id, x.rang, x.cumul, x.dansPlaces]), [['tot', 1, 2, true], ['non', null, null, false], ['client', 2, 4, true], ['tard', 3, 6, false]]);
    assert.equal(l[2].nom, 'C1'); assert.equal(l[2].telephone, '0555');
    assert.deepEqual(journeeLib.aRappeler(d, 'o', M).map((x) => x.inscription.id), ['tot', 'client', 'tard', 'revient']);
    const j = maJournee(d, M).filter((x) => x.type === 'attente');
    assert.deepEqual(j.map((x) => [x.urgence, x.titre]), [['aujourdhui', 'Circuit : vérifier si elle est disponible'], ['aujourdhui', 'Omra après le Ramadan est ouverte : 4 personnes à rappeler']].sort((a, b) => (a[1] < b[1] ? 1 : -1)));
    assert.ok(!maJournee({ ...d, offres: d.offres.map((o) => ({ ...o, createdById: 'u2' })) }, M).some((x) => /vérifier/.test(x.titre)), 'ni auteur ni administrateur');
    assert.ok(maJournee({ ...d, users: [{ id: 'u1', role: 'admin' }], offres: d.offres.map((o) => ({ ...o, createdById: 'u2' })) }, M).some((x) => /vérifier/.test(x.titre)));
    assert.deepEqual(journeeLib.aRappeler({ ...d, offres: [{ ...d.offres[0], etat: 'fermee' }] }, 'o', M), []);
    // Même ordre que le serveur, et le rang du serveur passe avant le calcul local.
    const r = serveurCalculs.rangsAttente(d.inscriptions, 'o');
    for (const x of l) assert.deepEqual([x.rang, x.cumul], [r.get(x.inscription.id).rang, r.get(x.inscription.id).cumul]);
    assert.equal(journeeLib.listeAttente({ ...d, inscriptions: [ins('z', '2026-12-30', { rang: 9, cumul: 20 })] }, 'o')[0].rang, 9);
  });
  await test('evenements : bornes comprises, tri, éléments faits, annulés exclus', () => {
    const d = vide({ clients: [cl('c1')], procedures: [pr('a', 'c1', { dateRdv: '2026-12-21', dateDepart: '2026-12-21', dateRetour: '2026-12-28', annulerAvant: '2026-12-21T09:00', annulationEtat: 'garde', limiteEmission: '2026-12-22', emisLe: '2026-12-01', fournisseur: 'X', coutFournisseur: 310, fournisseurAvant: '2026-12-23', destination: 'Istanbul' }), pr('b', 'c1', { statut: 'Annulé', dateRdv: '2026-12-21' })],
      taches: [{ id: 't', titre: 'T', date: '2026-12-21', heure: '08:00', userId: 'u2' }], candidatures: [{ id: 'k', clientId: 'c1', ecole: 'Lille', statut: 'Envoyée', dateLimite: '2026-12-20' }] });
    const e = evenements(d, '2026-12-21', '2026-12-28');
    assert.deepEqual(e.map((x) => `${x.date} ${x.heure} ${x.type}${x.fait ? ' fait' : ''}`), ['2026-12-21 08:00 tache', '2026-12-21 09:00 annulation fait', '2026-12-21  rdv', '2026-12-21  depart', '2026-12-22  billet fait', '2026-12-23  fournisseur', '2026-12-28  retour']);
    assert.match(e[0].detail, /Sonia/); assert.equal(e[3].titre, 'Départ pour Istanbul');
    assert.equal(evenements(d, new Date(2026, 11, 20), new Date(2026, 11, 20)).length, 1);
  });
  await test('statistiques : mois, année d\'avant, groupes et visas avec effectif', () => {
    const a = pr('a', 'c1', { nom: 'Visa France', destination: 'Paris', prix: 1000, coutFournisseur: 400, dateAjout: '2026-01-10', statut: 'Accepté' });
    const b = pr('b', 'c2', { nom: 'Visa France', destination: 'paris ', prix: 500, dateAjout: '2026-03-01', visa: { dates: {}, resultat: 'refuse' }, statut: 'Accepté' });
    const c = pr('c', 'c2', { nom: 'Hôtel', devise: '€', prix: 300, dateAjout: '2026-03-02', statut: 'Accepté' });
    const v = pr('v', 'c1', { nom: 'Visa Italie', prix: 900, dateAjout: '2025-06-01', statut: 'Refusé' });
    const n = pr('n', 'c1', { nom: 'Visa France', prix: 700, dateAjout: '2026-05-01', statut: 'Annulé' });
    const d = vide({ clients: [cl('c1'), cl('c2', { ownerId: 'u2', archive: true })], procedures: [a, b, c, v, n], paiements: [pa('1', a, 600, '2026-01-15'), pa('2', a, 100, '2026-02-01', { type: 'remboursement' }), pa('3', c, 300, '2026-03-02'), pa('4', v, 900, '2026-01-02'), pa('5', b, 500, '2026-03-03', { annule: { le: 'x' } })] });
    const st = stats.statistiques(d, 2026);
    assert.equal(st.mois.length, 12); assert.deepEqual(st.mois[0].DA, { encaisse: 1500, vendu: 1000, marge: 600 }); assert.equal(st.mois[1].DA.encaisse, -100);
    assert.deepEqual(st.mois[2], { ym: '2026-03', DA: { encaisse: 0, vendu: 500, marge: 0 }, '€': { encaisse: 300, vendu: 300, marge: 0 } });
    assert.deepEqual(st.total.DA, { encaisse: 1400, vendu: 1500, marge: 600 }); assert.equal(st.precedente.total.DA.vendu, 900);
    assert.equal(st.parDestination.find((x) => x.nom === 'Paris').nombre, 2, 'casse et espaces ignorés');
    assert.equal(st.parService.find((x) => x.nom === 'Visa France').nombre, 2, 'une procédure annulée n\'est pas une vente');
    assert.deepEqual(st.parAgent.map((x) => [x.nom, x.nombre]), [['Sonia', 2], ['Amine', 1]]);
    assert.deepEqual([st.visas.acceptes, st.visas.refuses, st.visas.effectif, st.visas.taux], [1, 1, 2, 50]);
    assert.deepEqual(stats.statistiques(d, 2025).visas.taux, 0); assert.equal(stats.statistiques(d, 2020).visas.taux, null);
    for (const g of ['parService', 'parDestination', 'parAgent']) for (const m of ['DA', '€']) assert.equal(st[g].reduce((s2, x) => s2 + x[m].encaisse, 0), st.total[m].encaisse, `${g} ${m}`);
  });
  await test('étape du visa déduite des dates', () => {
    assert.equal(calc.etapeVisa(null), ''); assert.equal(calc.etapeVisa({ dates: { rdv: '2026-12-02', biometrie: '2026-12-05' } }), 'biometrie');
  });
  await test('vue d\'un agent (scopeData) : toutes les nouvelles données sont filtrées', () => {
    const d = vide({ clients: [cl('c1'), cl('c2', { ownerId: 'u2' })], candidatures: [{ clientId: 'c1' }, { clientId: 'c2' }], pieces: [{ clientId: 'c1' }], taches: [{ userId: 'u1' }, { userId: 'u2' }], depenses: [{ userId: 'u1' }], clotures: [{ userId: 'u2' }], recurrentes: [{ id: 'r' }] });
    const x = calc.scopeData(d, 'u2');
    assert.deepEqual([x.moi, x.candidatures.length, x.pieces.length, x.taches.length, x.depenses.length, x.clotures.length, x.recurrentes.length], ['u2', 1, 0, 1, 0, 1, 0]);
  });

  // ======================================================================
  titre('Données de démonstration');
  await test('demo-seed refuse le port 5170 et remplit un serveur vide', async () => {
    const { execFile } = require('child_process');
    const lancer = (b) => new Promise((resolve) => execFile(process.execPath, [path.join(__dirname, 'demo-seed.cjs')], { env: { ...process.env, BASE: b }, timeout: 120000 }, (e, out, err) => resolve({ code: e ? e.code : 0, texte: out + err })));
    const r = await lancer('http://127.0.0.1:5170');
    assert.equal(r.code, 1); assert.match(r.texte, /5170/);
    await demarrer(dossier('demo'));
    const x = await lancer(BASE);
    assert.equal(x.code, 0, x.texte);
    for (const col of ['candidatures', 'taches', 'depenses', 'recurrentes', 'clotures', 'pieces', 'retraits', 'offres', 'inscriptions']) assert.ok(base()[col].length, col);
    assert.ok(base().paiements.some((v) => v.annule) && base().paiements.some((v) => v.type === 'remboursement'));
    const j = (await ok('', 'POST', 'login', { userId: base().users[0].id, pin: '1234' })).token;
    const types = new Set(maJournee(await ok(j, 'GET', 'all')).map((y) => y.type));
    for (const ty of ['annulation', 'billet', 'fournisseur', 'rdv', 'tache', 'candidature', 'impaye', 'documents', 'passeport', 'depart', 'cloture', 'attente']) assert.ok(types.has(ty), `« Ma journée » montre le type ${ty}`);
  });
})().catch((e) => { echecs.push(`arrêt : ${e.message}`); console.error(e); }).finally(async () => {
  try { await arreter(); } catch {}
  try { fs.rmSync(RACINE, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  console.log(`\n${reussis} test${reussis > 1 ? 's' : ''} réussi${reussis > 1 ? 's' : ''}, ${echecs.length} échec${echecs.length > 1 ? 's' : ''}.`);
  for (const n of echecs) console.log(`  - ${n}`);
  process.exit(echecs.length ? 1 : 0);
});
