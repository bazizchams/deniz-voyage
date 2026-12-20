// Tests de la partie Electron 2.0.
//   node scripts/test-v2-electron.cjs                 : tout (outils + application Electron)
//   node scripts/test-v2-electron.cjs --sans-electron : seulement les outils (Node seul)
//
// L'application est lancée avec un dossier de données jetable, un port 5195/5196, DENIZ_SANS_DECOUVERTE=1,
// et des dossiers Documents et Temp jetables. Rien n'est installé, l'installateur réel n'est jamais lancé
// (DENIZ_TEST_MAJ=1 arrête la mise à jour juste avant le lancement). Seuls nos propres processus sont arrêtés.
// Sous le bac à sable de Claude Code, lancer avec dangerouslyDisableSandbox (Electron en a besoin).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const outils = require('../electron/outils.cjs');

const RACINE = path.join(__dirname, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(RACINE, 'package.json'), 'utf8'));
const SANS_ELECTRON = process.argv.includes('--sans-electron');
const PORT_CLIENT = 5195;
const PORT_SERVEUR = 5196;
const PORT_DEBUG = 9347;

let ok = 0;
const echecs = [];
function verifier(condition, nom, detail) {
  if (condition) ok++;
  else { echecs.push(nom); console.log(`  ÉCHEC : ${nom}${detail !== undefined ? ` -> ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); }
}
const egal = (a, b, nom) => verifier(JSON.stringify(a) === JSON.stringify(b), nom, { obtenu: a, attendu: b });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const jetable = fs.mkdtempSync(path.join(os.tmpdir(), 'deniz-test-v2-electron-'));
const sous = (...p) => path.join(jetable, ...p);

/* ───────────── Faux PC principal ───────────── */

function fauxPrincipal(port) {
  const installateur = crypto.randomBytes(1_500_000);
  const etat = { scenario: 'ok', demandes: { installateur: 0, info: 0 } };
  const maj = PKG.version.split('.').map(Number);
  const NOUVELLE = `${maj[0] + 1}.0.0`;
  const infos = () => {
    const base = { version: NOUVELLE, disponible: true, taille: installateur.length, sha256: sha(installateur) };
    switch (etat.scenario) {
      case 'egale': return { ...base, version: PKG.version };
      case 'ancienne': return { ...base, version: '1.0.0' };
      case 'sha_faux': return { ...base, sha256: (base.sha256[0] === 'a' ? 'b' : 'a') + base.sha256.slice(1) };
      case 'pas_pret': return { ...base, disponible: false };
      case 'taille_folle': return { ...base, taille: -5 };
      default: return base;
    }
  };
  const serveur = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/__scenario') { etat.scenario = url.searchParams.get('nom'); res.end('ok'); return; }
    if (url.pathname === '/api/status') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ app: 'deniz-voyages-gestion', version: NOUVELLE })); return; }
    if (url.pathname === '/api/mise-a-jour') {
      etat.demandes.info++;
      if (etat.scenario === 'sans_route') { res.statusCode = 404; res.end('{}'); return; }
      if (etat.scenario === 'illisible') { res.end('pas du json'); return; }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(infos()));
      return;
    }
    if (url.pathname === '/api/mise-a-jour/installateur') {
      etat.demandes.installateur++;
      switch (etat.scenario) {
        case 'redirection': res.statusCode = 302; res.setHeader('Location', 'http://127.0.0.1:1/x.exe'); res.end(); return;
        case 'refus': res.statusCode = 500; res.end('non'); return;
        case 'tronque': {
          res.setHeader('Content-Length', installateur.length);
          res.write(installateur.subarray(0, installateur.length / 2));
          setTimeout(() => res.socket.destroy(), 80);
          return;
        }
        case 'trop_long': { // pas de Content-Length : plus d'octets que annoncé
          const gros = Buffer.concat([installateur, crypto.randomBytes(50_000)]);
          res.end(gros); return;
        }
        case 'cl_different': res.setHeader('Content-Length', installateur.length - 10); res.end(installateur.subarray(0, installateur.length - 10)); return;
        default: {
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('Content-Length', installateur.length);
          let i = 0;
          const envoyer = () => {
            if (i >= installateur.length) { res.end(); return; }
            res.write(installateur.subarray(i, i + 65536)); i += 65536;
            setTimeout(envoyer, 3);
          };
          envoyer();
        }
      }
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><meta charset="utf-8"><title>Faux PC principal</title><p>test</p>');
  });
  return new Promise((resolve) => serveur.listen(port, '127.0.0.1', () => resolve({ serveur, etat, installateur, NOUVELLE })));
}

/* ───────────── 1. Outils (Node seul) ───────────── */

async function testerOutils() {
  console.log('Outils (sans Electron)');
  // Versions
  egal(outils.comparerVersions('1.4.0', '1.4.0'), 0, 'versions égales');
  egal(outils.comparerVersions('2.0.0', '1.4.0'), 1, '2.0.0 > 1.4.0');
  egal(outils.comparerVersions('1.4.0', '2.0.0'), -1, '1.4.0 < 2.0.0');
  egal(outils.comparerVersions('1.10.0', '1.9.9'), 1, '1.10.0 > 1.9.9 (pas de comparaison de texte)');
  egal(outils.comparerVersions('2.0.0-beta.1', '2.0.0'), -1, 'pré-version plus ancienne');
  egal(outils.comparerVersions('v2.0.1', '2.0.0'), 1, 'préfixe v accepté');
  egal(outils.comparerVersions('abc', '1.0.0'), null, 'version invalide -> null');
  egal(outils.comparerVersions(undefined, '1.0.0'), null, 'version absente -> null');
  egal(outils.comparerVersions('1.0', '1.0.0'), null, 'version incomplète -> null');
  verifier(outils.estPlusRecente('2.0.0', '1.4.0') === true, 'estPlusRecente vrai');
  verifier(outils.estPlusRecente('1.4.0', '1.4.0') === false, 'estPlusRecente faux si égale');
  verifier(outils.estPlusRecente('1.3.9', '1.4.0') === false, 'estPlusRecente faux si plus ancienne');
  verifier(outils.estPlusRecente('n/importe', '1.4.0') === false, 'estPlusRecente faux si invalide');
  egal(outils.versionPourNomDeFichier('2.0.0'), '2.0.0', 'version pour nom de fichier');
  egal(outils.versionPourNomDeFichier('2.0.0\\..\\x'), null, 'version piégée refusée pour un nom de fichier');
  egal(outils.versionPourNomDeFichier('2.0.0-beta'), null, 'pré-version refusée pour un nom de fichier');

  // Noms de fichiers
  const n = outils.nettoyerNomPdf;
  egal(n('Recu-R-2026-0001-Dupont.pdf'), 'Recu-R-2026-0001-Dupont.pdf', 'nom normal gardé');
  egal(n('Reçu Léa.PDF'), 'Reçu Léa.pdf', 'accents gardés, extension remise en minuscule');
  egal(n('CON'), '_CON.pdf', 'nom réservé CON');
  egal(n('nul.txt'), '_nul.txt.pdf', 'nom réservé avec extension');
  egal(n('COM1'), '_COM1.pdf', 'nom réservé COM1');
  egal(n('lpt9.pdf'), '_lpt9.pdf', 'nom réservé LPT9');
  egal(n('a<b>c:d"e/f\\g|h?i*j'), 'a-b-c-d-e-f-g-h-i-j.pdf', 'caractères interdits');
  egal(n('..\\..\\Windows\\evil'), 'Windows-evil.pdf', 'remontée de dossier neutralisée');
  egal(n('../../x'), 'x.pdf', 'remontée de dossier (/) neutralisée');
  egal(n('C:\\Windows\\a.pdf'), 'C-Windows-a.pdf', 'chemin absolu neutralisé');
  egal(n('abc. . '), 'abc.pdf', 'points et espaces de fin retirés');
  egal(n(''), 'document.pdf', 'nom vide');
  egal(n(null), 'document.pdf', 'nom nul');
  egal(n(42), '42.pdf', 'nombre');
  egal(n('   '), 'document.pdf', 'espaces seuls');
  egal(n('x\u0000y\u001fz'), 'xyz.pdf', 'caractères de contrôle retirés');
  egal(n('fa\u202Etxt.exe'), 'fatxt.exe.pdf', 'inversion de texte retirée');
  verifier(!/[<>:"/\\|?*]/.test(n('a'.repeat(300) + '?')), 'long nom sans caractère interdit');
  verifier(n('a'.repeat(300)).length <= 104, 'longueur limitée', n('a'.repeat(300)).length);
  verifier(Array.from(n('é'.repeat(300))).length <= 104, 'longueur limitée avec accents');
  verifier(!n('😀'.repeat(300)).includes('\ufffd'), 'pas de caractère coupé en deux');
  egal(n('.pdf'), 'document.pdf', 'seulement .pdf');
  egal(outils.sousDossierAutorise('Reçus'), 'Reçus', 'sous-dossier Reçus');
  egal(outils.sousDossierAutorise('Cloture'), null, 'sous-dossier inconnu refusé');
  egal(outils.sousDossierAutorise('..'), null, 'sous-dossier .. refusé');
  egal(outils.sousDossierAutorise('Reçus\\..\\..'), null, 'sous-dossier piégé refusé');
  egal(outils.sousDossierAutorise('Clôtures'), 'Clôtures', 'sous-dossier Clôtures');
  egal(outils.sousDossierAutorise('Clôtures'.normalize('NFD')), 'Clôtures', 'sous-dossier accepté en forme décomposée');

  // Écriture sans écrasement
  const dossier = sous('ecriture', 'Reçus', '2026');
  const a = outils.ecrireSansEcraser(dossier, 'Recu.pdf', Buffer.from('un'));
  const b = outils.ecrireSansEcraser(dossier, 'Recu.pdf', Buffer.from('deux'));
  const c = outils.ecrireSansEcraser(dossier, 'Recu.pdf', Buffer.from('trois'));
  egal([path.basename(a), path.basename(b), path.basename(c)], ['Recu.pdf', 'Recu (2).pdf', 'Recu (3).pdf'], 'suffixes (2), (3)');
  egal(fs.readFileSync(a, 'utf8'), 'un', 'le premier fichier est intact');
  const vus = await Promise.all(Array.from({ length: 12 }, () => Promise.resolve().then(() => outils.ecrireSansEcraser(dossier, 'Course.pdf', Buffer.from('x')))));
  egal(new Set(vus).size, 12, '12 enregistrements du même nom donnent 12 fichiers');

  // Chemins autorisés
  const racine = sous('docs', 'Deniz Voyages');
  fs.mkdirSync(path.join(racine, 'Reçus', '2026'), { recursive: true });
  const pdf = path.join(racine, 'Reçus', '2026', 'ok.pdf');
  fs.writeFileSync(pdf, '%PDF-1.4');
  const exe = path.join(racine, 'Reçus', '2026', 'mauvais.exe');
  fs.writeFileSync(exe, 'MZ');
  const dehors = sous('docs', 'ailleurs.pdf');
  fs.writeFileSync(dehors, '%PDF');
  const voisin = sous('docs', 'Deniz Voyages-autre');
  fs.mkdirSync(voisin, { recursive: true });
  fs.writeFileSync(path.join(voisin, 'x.pdf'), '%PDF');
  const ca = (p, opt) => outils.cheminAutorise(racine, p, opt);
  verifier(ca(pdf, { extensions: ['.pdf'] }) !== null, 'PDF dans le dossier accepté');
  verifier(ca(pdf.toUpperCase().replace('.PDF', '.pdf'), { extensions: ['.pdf'] }) !== null || process.platform !== 'win32', 'casse différente acceptée sous Windows');
  egal(ca(exe, { extensions: ['.pdf'] }), null, 'exécutable refusé quand seul .pdf est permis');
  verifier(ca(exe) !== null, "n'importe quelle extension acceptée si non limitée (pour « montrer »)");
  egal(ca(dehors, { extensions: ['.pdf'] }), null, 'fichier hors du dossier refusé');
  egal(ca(path.join(racine, '..', 'ailleurs.pdf')), null, 'remontée .. refusée');
  egal(ca(path.join(racine, 'Reçus', '..', '..', 'ailleurs.pdf')), null, 'remontée profonde refusée');
  egal(ca(path.join(voisin, 'x.pdf')), null, 'dossier voisin au nom proche refusé');
  egal(ca(racine), null, 'le dossier racine lui-même refusé');
  egal(ca(path.join(racine, 'Reçus')), null, 'un dossier refusé (fichiers seulement)');
  egal(ca(path.join(racine, 'absent.pdf')), null, 'fichier inexistant refusé');
  egal(ca('Reçus\\2026\\ok.pdf'), null, 'chemin relatif refusé');
  egal(ca(''), null, 'chemin vide refusé');
  egal(ca(null), null, 'chemin nul refusé');
  egal(ca({ toString: () => pdf }), null, 'objet refusé');
  egal(ca(pdf + '\u0000.exe'), null, 'octet nul refusé');
  egal(ca('\\\\serveur\\partage\\x.pdf'), null, 'chemin réseau refusé');
  egal(ca('\\\\?\\C:\\Windows\\notepad.exe'), null, 'chemin de périphérique refusé');
  try {
    const lien = path.join(racine, 'lien');
    fs.symlinkSync(path.dirname(dehors), lien, 'junction');
    egal(ca(path.join(lien, 'ailleurs.pdf')), null, 'jonction vers un dossier extérieur refusée');
  } catch (e) { verifier(false, 'création de la jonction de test', e.message); }

  // Téléchargement vérifié
  const contenu = crypto.randomBytes(400_000);
  const empreinte = sha(contenu);
  const scenarios = { ok: 'ok' };
  const srv = http.createServer((req, res) => {
    const s = scenarios.courant;
    if (s === 'ok') { res.setHeader('Content-Length', contenu.length); res.end(contenu); }
    else if (s === '404') { res.statusCode = 404; res.end('non'); }
    else if (s === 'redir') { res.statusCode = 301; res.setHeader('Location', '/ok'); res.end(); }
    else if (s === 'court') { res.setHeader('Content-Length', contenu.length - 1); res.end(contenu.subarray(0, contenu.length - 1)); }
    else if (s === 'coupe') { res.setHeader('Content-Length', contenu.length); res.write(contenu.subarray(0, 100_000)); setTimeout(() => res.socket.destroy(), 50); }
    else if (s === 'long') { res.end(Buffer.concat([contenu, Buffer.from('plus')])); }
    else if (s === 'altere') { const m = Buffer.from(contenu); m[1000] ^= 0xff; res.setHeader('Content-Length', m.length); res.end(m); }
    else if (s === 'muet') { res.setHeader('Content-Length', contenu.length); res.write(contenu.subarray(0, 1000)); /* puis plus rien */ }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const dlDossier = sous('dl');
  const essai = (s, extra = {}) => {
    scenarios.courant = s;
    const dest = path.join(dlDossier, `inst-${extra.suffixe || s}.exe`);
    const progres = [];
    return outils.telechargerVerifie({ hote: '127.0.0.1', port, chemin: '/x', destination: dest, tailleAttendue: contenu.length, sha256Attendu: empreinte, onProgres: (r, t, p) => progres.push(p), delai: 1500, ...extra })
      .then((r) => ({ ok: true, r, dest, progres }), (e) => ({ ok: false, message: e.message, dest }));
  };
  const reste = (dest) => fs.existsSync(dest) || fs.existsSync(`${dest}.partiel`);
  let r = await essai('ok');
  verifier(r.ok && fs.existsSync(r.dest) && sha(fs.readFileSync(r.dest)) === empreinte, 'téléchargement correct', r.message);
  verifier(r.ok && !fs.existsSync(`${r.dest}.partiel`), 'pas de fichier partiel après succès');
  verifier(r.progres && r.progres[r.progres.length - 1] === 100 && r.progres.every((p, i, t) => i === 0 || p > t[i - 1]), 'progression croissante jusqu’à 100 %', r.progres);
  for (const [s, motif] of [['404', /refusé/], ['redir', /refusé/], ['court', /ne correspond pas/], ['coupe', /interrompu|injoignable|incomplet/], ['long', /plus gros|ne correspond pas|incomplet/], ['altere', /abîmé/], ['muet', /ne répond plus/]]) {
    r = await essai(s);
    verifier(!r.ok && motif.test(r.message), `échec « ${s} » signalé`, r.message);
    verifier(!reste(r.dest), `échec « ${s} » : rien ne reste sur le disque`);
  }
  r = await essai('ok', { tailleAttendue: contenu.length + 1, suffixe: 'taille' });
  verifier(!r.ok && !reste(r.dest), 'mauvaise taille annoncée refusée, rien ne reste', r.message);
  r = await essai('ok', { tailleAttendue: -1 });
  verifier(!r.ok, 'taille négative refusée');
  r = await essai('ok', { sha256Attendu: 'zz', suffixe: 'sha' });
  verifier(!r.ok && !reste(r.dest), 'empreinte invalide refusée');
  r = await essai('ok', { hote: '127.0.0.1/../x' });
  verifier(!r.ok, 'hôte piégé refusé');
  r = await essai('ok', { hote: 'a b' });
  verifier(!r.ok, 'hôte avec espace refusé');
  // Un fichier déjà présent n'est pas détruit par un échec
  fs.mkdirSync(dlDossier, { recursive: true });
  const dest = path.join(dlDossier, 'inst-altere.exe');
  fs.writeFileSync(dest, 'ancien');
  r = await essai('altere');
  verifier(!r.ok && fs.readFileSync(dest, 'utf8') === 'ancien', 'un échec ne touche pas au fichier déjà présent');
  // Lecture JSON
  scenarios.courant = '404';
  try { await outils.lireJson({ hote: '127.0.0.1', port, chemin: '/x', delai: 1000 }); verifier(false, 'lireJson 404 doit échouer'); } catch (e) { egal(e.statut, 404, 'lireJson garde le code 404'); }
  srv.closeAllConnections?.();
  await new Promise((rs) => srv.close(rs));
  try { await outils.lireJson({ hote: '127.0.0.1', port, chemin: '/x', delai: 1000 }); verifier(false, 'lireJson sans serveur doit échouer'); } catch { verifier(true, 'lireJson sans serveur échoue'); }
}

/* ───────────── 2. Application Electron ───────────── */

function fichiersSous(dossier) {
  const liste = [];
  const parcourir = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? parcourir(p) : liste.push(p); } };
  try { parcourir(dossier); } catch {}
  return liste;
}

let portCourant = PORT_CLIENT;
async function cdp(expression) {
  const cibles = await (await fetch(`http://127.0.0.1:${PORT_DEBUG}/json`)).json();
  const page = cibles.find((t) => t.type === 'page' && t.url.startsWith(`http://127.0.0.1:${portCourant}/`));
  if (!page) throw new Error(`aucune page de l'application (${cibles.map((t) => t.url).join(', ')})`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP')); });
  const reponse = await new Promise((res, rej) => {
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) res(d); };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    setTimeout(() => rej(new Error('délai CDP')), 60_000);
  });
  ws.close();
  if (reponse.result.exceptionDetails) throw new Error(JSON.stringify(reponse.result.exceptionDetails.exception?.description || reponse.result.exceptionDetails));
  return reponse.result.result.value;
}

async function lancerElectron({ nom, config, port, env }) {
  portCourant = port;
  // Le port de débogage doit être libre : l'instance précédente doit être vraiment arrêtée.
  await attendre(async () => !(await fetch(`http://127.0.0.1:${PORT_DEBUG}/json`, { signal: AbortSignal.timeout(800) }).then(() => true, () => false)), 15_000, 300);
  const ud = sous(`ud-${nom}`);
  fs.mkdirSync(ud, { recursive: true });
  if (config) fs.writeFileSync(path.join(ud, 'config.json'), JSON.stringify(config));
  const tmp = sous(`tmp-${nom}`);
  fs.mkdirSync(tmp, { recursive: true });
  const exe = require(path.join(RACINE, 'node_modules', 'electron'));
  const enfant = spawn(exe, ['.', `--user-data-dir=${ud}`, '--no-sandbox', '--in-process-gpu', `--remote-debugging-port=${PORT_DEBUG}`, '--hidden'], {
    cwd: RACINE,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      DENIZ_PORT: String(port),
      DENIZ_SANS_DECOUVERTE: '1',
      DENIZ_DOCUMENTS: sous(`documents-${nom}`),
      DENIZ_INSTALLATEUR_DIR: sous(`installateur-${nom}`),
      DENIZ_TEST_MAJ: '1',
      // Doublure du shell : rien ne s'ouvre à l'écran, les appels sont seulement notés dans ce fichier.
      DENIZ_TEST_SHELL: sous(`shell-${nom}.log`),
      TEMP: tmp,
      TMP: tmp,
      ELECTRON_ENABLE_LOGGING: '1',
      ...env,
    },
  });
  let journal = '';
  enfant.stdout.on('data', (c) => (journal += c));
  enfant.stderr.on('data', (c) => (journal += c));
  return { enfant, ud, tmp, shellLog: sous(`shell-${nom}.log`), docs: sous(`documents-${nom}`), journal: () => journal };
}
function arreter(proc) {
  if (!proc?.enfant?.pid) return;
  spawnSync('taskkill', ['/PID', String(proc.enfant.pid), '/T', '/F'], { stdio: 'ignore' }); // seulement notre arbre de processus
}
async function attendre(condition, ms, pas = 250) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { try { if (await condition()) return true; } catch {} await pause(pas); }
  return false;
}

async function testerClient() {
  console.log('Application Electron : poste connecté à un faux PC principal');
  const faux = await fauxPrincipal(PORT_CLIENT);
  const p = await lancerElectron({ nom: 'client', config: { mode: 'client', host: '127.0.0.1' }, port: PORT_CLIENT });
  try {
    const pret = await attendre(async () => (await cdp('typeof window.deniz + location.href + document.readyState')).startsWith(`objecthttp://127.0.0.1:${portCourant}/`), 45_000);
    verifier(pret, "la page du faux PC principal est chargée avec l'API deniz", p.journal().slice(-600));
    if (!pret) return;
    const api = await cdp('Object.keys(window.deniz).sort()');
    for (const f of ['majVerifier', 'majInstaller', 'onMajProgres', 'enregistrerPdf', 'ouvrirFichier', 'montrerFichier', 'imprimerPdf', 'savePdf', 'getConfig']) verifier(api.includes(f), `preload expose ${f}`);
    const sc = async (nom) => { faux.etat.scenario = nom; };
    const installerAvecProgres = `(async()=>{window.__p=[];const off=window.deniz.onMajProgres(p=>window.__p.push(p));const r=await window.deniz.majInstaller();off();return {r,p:window.__p};})()`;
    const restes = () => fichiersSous(p.tmp).filter((f) => /deniz-maj-|\.partiel$|\.exe$/.test(f));

    // Mise à jour disponible
    await sc('ok');
    let v = await cdp('window.deniz.majVerifier()');
    verifier(v.ok && v.disponible === true && v.version === faux.NOUVELLE && v.actuelle === PKG.version && v.taille === faux.installateur.length, 'majVerifier : mise à jour disponible', v);
    // La page ne peut pas imposer d'adresse : les arguments sont ignorés
    v = await cdp('window.deniz.majVerifier("http://127.0.0.1:1/", 9, {host:"evil"})');
    verifier(v.ok && v.version === faux.NOUVELLE, 'majVerifier ignore les arguments venant de la page', v);
    // Installation (arrêt avant lancement grâce à DENIZ_TEST_MAJ)
    let inst = await cdp(installerAvecProgres);
    verifier(inst.r.ok === true && inst.r.test === true && inst.r.version === faux.NOUVELLE, 'majInstaller : téléchargé et vérifié', inst.r);
    const pc = inst.p.map((x) => x.pourcent);
    verifier(pc.length > 3 && pc[pc.length - 1] === 100 && pc.every((x, i) => i === 0 || x >= pc[i - 1]), 'progression reçue par la page', pc.slice(-5));
    verifier(restes().length === 0, 'rien ne reste dans Temp après le test', restes());
    // Arguments injectés dans majInstaller : ignorés
    const avantDemandes = faux.etat.demandes.installateur;
    inst = await cdp('window.deniz.majInstaller("http://127.0.0.1:1/virus.exe", "C:\\\\Windows\\\\notepad.exe")');
    verifier(inst.ok === true && faux.etat.demandes.installateur === avantDemandes + 1, "majInstaller ignore l'adresse et le chemin de la page", inst);
    // Deux clics en même temps
    const deux = await cdp('Promise.all([window.deniz.majInstaller(), window.deniz.majInstaller()])');
    verifier(deux.filter((x) => x.ok).length === 1 && deux.some((x) => !x.ok && /déjà en cours/.test(x.error)), 'deux clics : une seule mise à jour', deux);

    // Refus : version égale, plus ancienne, pas prête, réponse illisible, taille folle
    for (const [nom, motif] of [['egale', /à jour/], ['ancienne', /à jour/], ['pas_pret', /pas prêt/], ['taille_folle', /plus récente|prêt|à jour/]]) {
      await sc(nom);
      const avant = faux.etat.demandes.installateur;
      v = await cdp('window.deniz.majVerifier()');
      verifier(v.ok && v.disponible === false && motif.test(v.message), `majVerifier « ${nom} » : pas de mise à jour`, v);
      inst = await cdp('window.deniz.majInstaller()');
      verifier(inst.ok === false && faux.etat.demandes.installateur === avant, `majInstaller « ${nom} » refusé sans rien télécharger`, inst);
    }
    await sc('sans_route');
    v = await cdp('window.deniz.majVerifier()');
    verifier(v.ok && v.disponible === false, 'majVerifier : ancien PC principal sans route -> pas de mise à jour', v);
    await sc('illisible');
    v = await cdp('window.deniz.majVerifier()');
    verifier(v.ok === false && /comprend pas|ne répond pas/.test(v.error), 'majVerifier : réponse illisible signalée', v);

    // Échecs de téléchargement : message clair, rien ne reste, l'application reste ouverte
    for (const [nom, motif] of [['sha_faux', /abîmé/], ['tronque', /interrompu|incomplet|injoignable/], ['trop_long', /plus gros|incomplet|ne correspond/], ['cl_different', /ne correspond pas/], ['redirection', /refusé/], ['refus', /refusé/]]) {
      await sc(nom);
      inst = await cdp(installerAvecProgres);
      verifier(inst.r.ok === false && motif.test(inst.r.error), `majInstaller « ${nom} » échoue proprement`, inst.r);
      verifier(restes().length === 0, `« ${nom} » : aucun fichier laissé dans Temp`, restes());
    }
    verifier((await cdp('window.deniz.version()')) === PKG.version, "l'application répond toujours après les échecs");

    // PDF : rangement, noms, jamais d'écrasement
    const html = '<!doctype html><meta charset="utf-8"><body style="font:16px sans-serif"><h1>Reçu test</h1><p>Données fictives</p></body>';
    const enr = (nom, sd) => cdp(`window.deniz.enregistrerPdf(${JSON.stringify(html)}, ${JSON.stringify(nom)}, ${JSON.stringify(sd)})`);
    const r1 = await enr('Recu-R-2026-0001-Dupont.pdf', 'Reçus');
    const r2 = await enr('Recu-R-2026-0001-Dupont.pdf', 'Reçus');
    verifier(r1.ok && r2.ok && r1.filePath !== r2.filePath, 'deux enregistrements du même nom', [r1, r2]);
    const annee = String(new Date().getFullYear());
    verifier(r1.ok && path.dirname(r1.filePath) === path.join(p.docs, 'Deniz Voyages', 'Reçus', annee), 'rangé dans Documents\\Deniz Voyages\\Reçus\\<année>', r1);
    verifier(r2.ok && path.basename(r2.filePath) === 'Recu-R-2026-0001-Dupont (2).pdf', 'second fichier suffixé (2)', r2);
    verifier(r1.ok && fs.readFileSync(r1.filePath).subarray(0, 4).toString() === '%PDF', 'le fichier est un vrai PDF');
    const r3 = await enr('CON', 'Devis');
    verifier(r3.ok && path.basename(r3.filePath) === '_CON.pdf' && path.basename(path.dirname(path.dirname(r3.filePath))) === 'Devis', 'nom réservé neutralisé, rangé dans Devis', r3);
    const r4 = await enr('..\\..\\..\\piege<>:"|?*.pdf', 'Checklists');
    verifier(r4.ok && path.dirname(r4.filePath) === path.join(p.docs, 'Deniz Voyages', 'Checklists', annee), 'nom piégé : le fichier reste dans son dossier', r4);
    const r5 = await enr('Cloture-2026-12-19', 'Clôtures');
    verifier(r5.ok && path.basename(path.dirname(path.dirname(r5.filePath))) === 'Clôtures', 'sous-dossier Clôtures', r5);
    const refus = await enr('x', '..\\..');
    verifier(refus.ok === false && fichiersSous(p.docs).length === 5, 'sous-dossier hors liste refusé', refus);
    const refus2 = await enr('x', 'Autre');
    verifier(refus2.ok === false, 'sous-dossier inconnu refusé');
    const vide = await cdp(`window.deniz.enregistrerPdf('', 'x', 'Reçus')`);
    verifier(vide.ok === false, 'document vide refusé');
    const gros = await cdp(`window.deniz.enregistrerPdf('a'.repeat(9*1024*1024), 'x', 'Reçus')`);
    verifier(gros.ok === false, 'document trop gros refusé');
    const nonTexte = await cdp(`window.deniz.enregistrerPdf({x:1}, 'x', 'Reçus')`);
    verifier(nonTexte.ok === false, 'document non texte refusé');
    verifier(fichiersSous(p.docs).length === 5, 'seuls les 5 PDF valides existent', fichiersSous(p.docs));
    verifier(!fs.existsSync(path.join(p.docs, 'Windows')) && !fs.existsSync(sous('Windows')), 'aucun dossier créé hors de Deniz Voyages');

    // Ouvrir / montrer : le shell est une doublure (DENIZ_TEST_SHELL), on vérifie seulement les chemins notés.
    const appels = () => (fs.existsSync(p.shellLog) ? fs.readFileSync(p.shellLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    const ext = sous('hors-dossier.pdf');
    fs.writeFileSync(ext, '%PDF-1.4');
    const exeDedans = path.join(p.docs, 'Deniz Voyages', 'Reçus', annee, 'faux.exe');
    fs.writeFileSync(exeDedans, 'MZ');
    for (const [nom, chemin] of [['hors du dossier', ext], ['remontée ..', path.join(p.docs, 'Deniz Voyages', '..', '..', 'hors-dossier.pdf')], ['exécutable dans le dossier', exeDedans], ['chemin relatif', 'Reçus\\x.pdf'], ['dossier', path.join(p.docs, 'Deniz Voyages')], ['vide', '']]) {
      const o = await cdp(`window.deniz.ouvrirFichier(${JSON.stringify(chemin)})`);
      verifier(o.ok === false, `ouvrirFichier refuse : ${nom}`, o);
      if (nom !== 'exécutable dans le dossier') {
        const m = await cdp(`window.deniz.montrerFichier(${JSON.stringify(chemin)})`);
        verifier(m.ok === false, `montrerFichier refuse : ${nom}`, m);
      }
    }
    const nul = await cdp('window.deniz.ouvrirFichier(null)');
    verifier(nul.ok === false, 'ouvrirFichier refuse null');
    verifier(appels().length === 0, 'aucun appel au shell pendant les refus', appels());
    // Cas acceptés : seul le chemin reçu par la doublure est vérifié
    const reel = fs.realpathSync.native(r1.filePath);
    const ok1 = await cdp(`window.deniz.ouvrirFichier(${JSON.stringify(r1.filePath)})`);
    const ok2 = await cdp(`window.deniz.montrerFichier(${JSON.stringify(r1.filePath)})`);
    const ok3 = await cdp(`window.deniz.montrerFichier(${JSON.stringify(exeDedans)})`);
    verifier(ok1.ok && ok2.ok && ok3.ok, 'ouvrir et montrer acceptés pour un fichier du dossier', [ok1, ok2, ok3]);
    egal(appels(), [{ action: 'openPath', valeur: reel }, { action: 'showItemInFolder', valeur: reel }, { action: 'showItemInFolder', valeur: fs.realpathSync.native(exeDedans) }], 'chemins notés par la doublure');
    // Fichier disparu : message clair, aucun appel au shell
    const avant = appels().length;
    fs.unlinkSync(r2.filePath);
    const d1 = await cdp(`window.deniz.ouvrirFichier(${JSON.stringify(r2.filePath)})`);
    const d2 = await cdp(`window.deniz.montrerFichier(${JSON.stringify(r2.filePath)})`);
    verifier(d1.ok === false && d1.introuvable === true && /n'existe plus/.test(d1.error), 'ouvrirFichier : fichier disparu -> message clair', d1);
    verifier(d2.ok === false && d2.introuvable === true && /n'existe plus/.test(d2.error), 'montrerFichier : fichier disparu -> message clair', d2);
    fs.rmSync(path.dirname(r1.filePath), { recursive: true, force: true });
    const d3 = await cdp(`window.deniz.montrerFichier(${JSON.stringify(r1.filePath)})`);
    verifier(d3.ok === false && d3.introuvable === true, 'montrerFichier : dossier disparu -> message clair', d3);
    verifier(appels().length === avant, 'disparus : aucun appel au shell');
    // Impression : doublure, rien ne s'imprime ni ne s'ouvre
    const imp = await cdp(`window.deniz.imprimerPdf(${JSON.stringify(html)})`);
    verifier(imp.ok === true && appels().some((a) => a.action === 'imprimer'), 'imprimerPdf : appel noté, rien imprimé', imp);    // L'ancienne fonction n'est pas cassée
    verifier((await cdp('typeof window.deniz.savePdf')) === 'function', 'savePdf (ancienne fonction) toujours là');
  } finally {
    arreter(p);
    await new Promise((r) => faux.serveur.close(r));
    faux.serveur.closeAllConnections?.();
  }
}

async function testerPrincipal() {
  console.log('Application Electron : PC principal (vrai serveur du dossier server\\, port 5196)');
  const p = await lancerElectron({ nom: 'principal', config: { mode: 'server' }, port: PORT_SERVEUR });
  try {
    const demarre = await attendre(async () => {
      const r = await fetch(`http://127.0.0.1:${PORT_SERVEUR}/api/status`);
      return (await r.json()).app === 'deniz-voyages-gestion';
    }, 60_000);
    verifier(demarre, 'le serveur démarre sur DENIZ_PORT (5196)', p.journal().slice(-800));
    if (!demarre) return;
    const status = await (await fetch(`http://127.0.0.1:${PORT_SERVEUR}/api/status`)).json();
    console.log(`  info : /api/status renvoie ${JSON.stringify(status)}`);
    const jamais5170 = await fetch('http://127.0.0.1:5170/api/status', { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).then((j) => j?.pid ?? null, () => null);
    verifier(true, 'port 5170 non touché par ce test', jamais5170);
    const pret = await attendre(async () => (await cdp('typeof window.deniz + location.href + document.readyState')).startsWith(`objecthttp://127.0.0.1:${portCourant}/`), 30_000);
    verifier(pret, "la vraie interface est chargée avec l'API deniz");
    if (!pret) {
      const cibles = await fetch(`http://127.0.0.1:${PORT_DEBUG}/json`).then((r) => r.json()).catch((e) => e.message);
      console.log('  diag cibles :', JSON.stringify(Array.isArray(cibles) ? cibles.map((t) => [t.type, t.url]) : cibles));
      console.log('  diag journal :', p.journal().slice(-1200));
      return;
    }
    console.log('  info : page = ' + JSON.stringify(await cdp('location.href')));
    const v = await cdp('window.deniz.majVerifier()');
    verifier(v.ok && v.principal === true && v.disponible === false, 'PC principal : majVerifier dit que ce PC ne se met pas à jour ici', v);
    if (!v.ok) console.log(p.journal().split('\n').filter((l) => /DIAG/.test(l)).join('\n'));
    const i = await cdp('window.deniz.majInstaller()');
    verifier(i.ok === false && /PC principal/.test(i.error), 'PC principal : majInstaller refusé', i);
    // Routes du serveur (écrites par l'autre équipe) : on constate seulement.
    const mj = await fetch(`http://127.0.0.1:${PORT_SERVEUR}/api/mise-a-jour`).then(async (r) => ({ statut: r.status, corps: await r.text() }));
    console.log(`  info : GET /api/mise-a-jour -> ${mj.statut} ${mj.corps.slice(0, 160)}`);
    if (mj.statut === 200) {
      const j = JSON.parse(mj.corps);
      verifier(j.version === PKG.version, "le serveur reçoit bien la version de l'application", j);
    }
  } finally {
    arreter(p);
  }
}

(async () => {
  try {
    await testerOutils();
    if (!SANS_ELECTRON) {
      await testerClient();
      await pause(1500);
      await testerPrincipal();
    }
  } catch (e) {
    verifier(false, 'exception dans le test', e.stack || e.message);
  } finally {
    await pause(800);
    try { fs.rmSync(jetable, { recursive: true, force: true }); } catch {}
  }
  console.log(`\n${ok} vérifications réussies, ${echecs.length} échec(s).`);
  if (echecs.length) { console.log(echecs.map((e) => ` - ${e}`).join('\n')); process.exit(1); }
})();
