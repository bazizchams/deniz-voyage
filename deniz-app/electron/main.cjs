// Fenêtre de bureau de Deniz Voyages Gestion.
// Mode « principal » : lance le serveur local et l'affiche.
// Mode « poste » : se connecte au PC principal sur le réseau de l'agence.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const dgram = require('dgram');
const crypto = require('crypto');
const { startServer, DISCOVERY_PORT } = require('../server/server.cjs');
const outils = require('./outils.cjs');

// Hors version installée seulement : DENIZ_PORT (tests), DENIZ_SANS_DECOUVERTE, DENIZ_DOCUMENTS,
// DENIZ_INSTALLATEUR_DIR et DENIZ_TEST_MAJ sont ignorés par l'application installée.
const horsInstallee = !app.isPackaged;
const envTest = (nom) => (horsInstallee ? process.env[nom] : undefined);
// Tests : DENIZ_TEST_SHELL=<fichier journal> remplace openPath, showItemInFolder, openExternal et l'impression
// par des doublures qui notent seulement ce qu'elles reçoivent (rien ne s'ouvre à l'écran). Ignoré une fois installée.
const journalShell = envTest('DENIZ_TEST_SHELL');
function noter(action, valeur) { try { fs.appendFileSync(journalShell, JSON.stringify({ action, valeur }) + '\n'); } catch {} }
const coquille = journalShell
  ? { openPath: async (p) => { noter('openPath', p); return ''; }, showItemInFolder: (p) => noter('showItemInFolder', p), openExternal: (u) => noter('openExternal', u) }
  : { openPath: (p) => shell.openPath(p), showItemInFolder: (p) => shell.showItemInFolder(p), openExternal: (u) => shell.openExternal(u) };
const portEnv = Number(envTest('DENIZ_PORT'));
const PORT = Number.isInteger(portEnv) && portEnv >= 1024 && portEnv <= 65535 ? portEnv : 5170;
const configFile = () => path.join(app.getPath('userData'), 'config.json');
let win;
let server;
let tray;
let quitting = false;
// Lancé au démarrage de Windows : la fenêtre reste cachée, l'icône près de l'horloge suffit.
const startHidden = process.argv.includes('--hidden');
const APP_ID = 'dz.denizvoyages.gestion';

function readConfig() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')); } catch { return null; }
}
function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(cfg, null, 2));
}

// Dossier où l'installateur se copie lui-même (voir build/installer.nsh).
function installateurDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'installateur');
  return envTest('DENIZ_INSTALLATEUR_DIR') || path.join(app.getPath('userData'), 'installateur');
}

function ping(host, port = PORT, timeout = 3000) {
  return new Promise((resolve) => {
    const req = http.get({ host, port, path: '/api/status', timeout }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try { resolve(JSON.parse(body).app === 'deniz-voyages-gestion'); } catch { resolve(false); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

function discover(wait = 2500) {
  return new Promise((resolve) => {
    const found = new Map();
    const sock = dgram.createSocket('udp4');
    sock.on('message', (msg, rinfo) => {
      try {
        const info = JSON.parse(msg.toString());
        if (info.app === 'deniz-voyages-gestion') found.set(rinfo.address, { host: rinfo.address, hostname: info.hostname });
      } catch {}
    });
    sock.on('error', () => {});
    sock.bind(() => {
      sock.setBroadcast(true);
      const m = Buffer.from('DENIZ_DISCOVER');
      sock.send(m, DISCOVERY_PORT, '255.255.255.255');
      setTimeout(() => sock.send(m, DISCOVERY_PORT, '255.255.255.255'), 600);
    });
    setTimeout(() => { try { sock.close(); } catch {} resolve([...found.values()]); }, wait);
  });
}

function showLauncher(message = '') {
  win.loadFile(path.join(__dirname, 'launcher.html'), { query: { message } });
}

async function boot() {
  const cfg = readConfig();
  if (!cfg) return showLauncher();
  if (cfg.mode === 'server') {
    try {
      if (!server) {
        server = await startServer({
          dataDir: path.join(app.getPath('userData'), 'donnees'),
          staticDir: path.join(__dirname, '..', 'dist', 'renderer'),
          port: PORT,
          // Pour la mise à jour des autres postes (routes /api/mise-a-jour du serveur).
          version: app.getVersion(),
          installateurDir: installateurDir(),
          // Les postes retrouvent le PC principal par diffusion UDP ; coupé pour les serveurs de test.
          decouverte: envTest('DENIZ_SANS_DECOUVERTE') !== '1',
        });
      }
      return win.loadURL(`http://127.0.0.1:${PORT}/`);
    } catch (e) {
      const msg = e.code === 'EADDRINUSE'
        ? `Le port ${PORT} est déjà utilisé : l'application est peut-être déjà ouverte sur ce PC.`
        : `Le serveur n'a pas pu démarrer : ${e.message}`;
      return showLauncher(msg);
    }
  }
  if (cfg.mode === 'client') {
    if (await ping(cfg.host)) return win.loadURL(`http://${cfg.host}:${PORT}/`);
    return showLauncher(`Le PC principal (${cfg.host}) ne répond pas. Vérifiez qu'il est allumé, que l'application y est ouverte et que vous êtes sur le même réseau.`);
  }
  return showLauncher();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Deniz Voyages Gestion',
    backgroundColor: '#F3F6F9',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // Les rappels d'annulation doivent tourner même fenêtre cachée.
      backgroundThrottling: false,
    },
  });
  win.once('ready-to-show', () => { if (!startHidden) { win.maximize(); win.show(); } });
  // Fermer la fenêtre la cache : l'application reste près de l'horloge pour les notifications.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!app.__trayHintShown && tray) {
      app.__trayHintShown = true;
      tray.displayBalloon?.({ title: 'Deniz Voyages Gestion', content: 'L\'application reste ouverte près de l\'horloge pour les rappels. Clic droit sur l\'icône puis « Quitter » pour la fermer.', iconType: 'info' });
    }
  });
  win.webContents.on('will-navigate', (e, url) => {
    const ok = url.startsWith('file:') || new RegExp(`^http://[^/]+:${PORT}/`).test(url);
    if (!ok) { e.preventDefault(); if (/^https?:/.test(url)) coquille.openExternal(url); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url) && !url.includes(`:${PORT}/`)) coquille.openExternal(url);
    return { action: 'deny' };
  });
  // Téléchargements (export Excel) : proposer l'emplacement.
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), item.getFilename()) });
    item.once('done', (_ev, state) => { if (state === 'completed') coquille.showItemInFolder(item.getSavePath()); });
  });
  boot();
}

ipcMain.handle('config:get', () => ({ config: readConfig(), dataDir: path.join(app.getPath('userData'), 'donnees') }));
ipcMain.handle('config:set', async (_e, cfg) => {
  if (cfg.mode === 'client') {
    const host = String(cfg.host || '').trim();
    if (!host) return { ok: false, error: "Indiquez l'adresse du PC principal." };
    if (!(await ping(host))) return { ok: false, error: `Aucune application Deniz Voyages ne répond à l'adresse ${host}.` };
    writeConfig({ mode: 'client', host });
  } else {
    writeConfig({ mode: 'server' });
  }
  boot();
  return { ok: true };
});
ipcMain.handle('config:reset', () => {
  try { fs.unlinkSync(configFile()); } catch {}
  if (server) { server.close(); server = null; }
  showLauncher();
  return { ok: true };
});
ipcMain.handle('net:discover', () => discover());
ipcMain.handle('app:mode', () => readConfig()?.mode || null);
ipcMain.handle('app:version', () => app.getVersion());

ipcMain.handle('pdf:save', async (_e, { html, filename }) => {
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  const tmp = path.join(app.getPath('temp'), `deniz-pdf-${Date.now()}.html`);
  try {
    fs.writeFileSync(tmp, html, 'utf8');
    await pdfWin.loadFile(tmp);
    const data = await pdfWin.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'none' } });
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Enregistrer le PDF',
      defaultPath: path.join(app.getPath('documents'), filename),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    fs.writeFileSync(filePath, data);
    coquille.openPath(filePath);
    return { ok: true, filePath };
  } finally {
    pdfWin.destroy();
    try { fs.unlinkSync(tmp); } catch {}
  }
});
/* ───────────── Fonctions 2.0 : PDF rangés, fichiers, mise à jour des postes ───────────── */

// Seule la page affichée dans la fenêtre principale (PC principal ou ce PC) peut appeler ces fonctions.
function expediteurAutorise(e) {
  try {
    if (!win || e.sender !== win.webContents) return false;
    const frame = e.senderFrame;
    if (!frame || frame !== e.sender.mainFrame) return false;
    const u = new URL(frame.url);
    if (u.protocol !== 'http:' || Number(u.port || 80) !== PORT) return false;
    const cfg = readConfig();
    const hotes = cfg?.mode === 'client' ? [String(cfg.host || '').trim().toLowerCase()] : ['127.0.0.1', 'localhost'];
    return hotes.includes(u.hostname.toLowerCase());
  } catch { return false; }
}
const REFUSE = { ok: false, error: 'Action refusée.' };
const TAILLE_HTML_MAX = 8 * 1024 * 1024;

function racineDocuments() {
  return path.join(envTest('DENIZ_DOCUMENTS') || app.getPath('documents'), 'Deniz Voyages');
}

// Charge du HTML dans une fenêtre invisible (sans JavaScript) et rend la main à `travail(fenetre)`.
async function avecFenetreHtml(html, travail) {
  const fen = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  fen.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const tmp = path.join(app.getPath('temp'), `deniz-pdf-${crypto.randomUUID()}.html`);
  try {
    fs.writeFileSync(tmp, html, 'utf8');
    await fen.loadFile(tmp);
    return await travail(fen);
  } finally {
    fen.destroy();
    try { fs.unlinkSync(tmp); } catch {}
  }
}
const htmlValide = (html) => typeof html === 'string' && html.length > 0 && html.length <= TAILLE_HTML_MAX;
const PDF_OPTIONS = { printBackground: true, pageSize: 'A4', margins: { marginType: 'none' } };

// Range le PDF dans Documents\Deniz Voyages\<sousDossier>\<année>\ sans ouvrir de fenêtre, sans jamais écraser.
ipcMain.handle('pdf:enregistrer', async (e, arg) => {
  if (!expediteurAutorise(e)) return REFUSE;
  const { html, nom, sousDossier } = arg && typeof arg === 'object' ? arg : {};
  const sous = outils.sousDossierAutorise(sousDossier);
  if (!sous) return { ok: false, error: 'Dossier de rangement inconnu.' };
  if (!htmlValide(html)) return { ok: false, error: 'Document vide ou trop volumineux.' };
  try {
    const data = await avecFenetreHtml(html, (fen) => fen.webContents.printToPDF(PDF_OPTIONS));
    const dossier = path.join(racineDocuments(), sous, String(new Date().getFullYear()));
    const filePath = outils.ecrireSansEcraser(dossier, outils.nettoyerNomPdf(nom), data);
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: `Le PDF n'a pas pu être enregistré : ${err.message}` };
  }
});

// Impression directe : la fenêtre d'impression de Windows s'ouvre, rien n'est enregistré.
ipcMain.handle('pdf:imprimer', async (e, html) => {
  if (!expediteurAutorise(e)) return REFUSE;
  if (!htmlValide(html)) return { ok: false, error: 'Document vide ou trop volumineux.' };
  if (journalShell) { noter('imprimer', html.length); return { ok: true }; }
  try {
    return await avecFenetreHtml(html, (fen) => new Promise((resolve) => {
      fen.webContents.print({ silent: false, printBackground: true }, (ok, raison) => {
        resolve(ok ? { ok: true } : { ok: false, annule: /cancel/i.test(String(raison)), error: raison ? `Impression impossible : ${raison}` : "L'impression a été annulée." });
      });
    }));
  } catch (err) {
    return { ok: false, error: `Impression impossible : ${err.message}` };
  }
});

// Message clair quand le chemin est refusé : fichier disparu (déplacé, supprimé) ou vraiment hors du dossier.
function erreurFichier(chemin, extensions) {
  const dansLeDossier = outils.cheminAutorise(racineDocuments(), chemin, { extensions, fichierExistant: false });
  if (dansLeDossier && !fs.existsSync(dansLeDossier)) return { ok: false, introuvable: true, error: "Ce fichier n'existe plus : il a été déplacé ou supprimé." };
  return { ok: false, error: "Ce fichier n'est pas dans le dossier Deniz Voyages." };
}
// Ouvrir ou montrer un fichier : seulement dans Documents\Deniz Voyages. Ouvrir = PDF uniquement,
// pour qu'un exécutable déposé là ne puisse jamais être lancé par cette voie.
ipcMain.handle('fichier:ouvrir', async (e, chemin) => {
  if (!expediteurAutorise(e)) return REFUSE;
  const p = outils.cheminAutorise(racineDocuments(), chemin, { extensions: ['.pdf'] });
  if (!p) return erreurFichier(chemin, ['.pdf']);
  const erreur = await coquille.openPath(p);
  return erreur ? { ok: false, error: erreur } : { ok: true };
});
ipcMain.handle('fichier:montrer', (e, chemin) => {
  if (!expediteurAutorise(e)) return REFUSE;
  const p = outils.cheminAutorise(racineDocuments(), chemin);
  if (!p) return erreurFichier(chemin, null);
  coquille.showItemInFolder(p);
  return { ok: true };
});

// Mise à jour d'un poste depuis le PC principal. Aucune adresse ni aucun chemin ne vient de la page :
// tout est lu dans la configuration de ce poste.
let majEnCours = false;
const MSG_PRINCIPAL = "Ce PC est le PC principal : il ne se met pas à jour par ce bouton. Lancez l'installateur sur ce PC.";

async function infosMiseAJour() {
  const cfg = readConfig();
  if (cfg?.mode === 'server') return { ok: true, principal: true, actuelle: app.getVersion(), disponible: false, message: MSG_PRINCIPAL };
  if (cfg?.mode !== 'client' || !outils.hoteValide(String(cfg.host || '').trim())) return { ok: false, error: "Ce poste n'est pas encore relié à un PC principal." };
  const hote = String(cfg.host).trim();
  const actuelle = app.getVersion();
  let r;
  try {
    r = await outils.lireJson({ hote, port: PORT, chemin: '/api/mise-a-jour' });
  } catch (err) {
    if (err.statut === 404) return { ok: true, actuelle, disponible: false, message: "Le PC principal n'a pas de mise à jour à proposer pour le moment." };
    return { ok: false, error: `Le PC principal (${hote}) ne répond pas. Vérifiez qu'il est allumé et que l'application y est ouverte.` };
  }
  if (!r || typeof r !== 'object' || outils.comparerVersions(r.version, actuelle) === null) {
    return { ok: false, error: 'Le PC principal a donné une réponse que ce poste ne comprend pas.' };
  }
  const plusRecente = outils.estPlusRecente(r.version, actuelle);
  const empreinteOk = typeof r.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(r.sha256) && Number.isSafeInteger(r.taille) && r.taille > 0;
  const disponible = plusRecente && r.disponible === true && empreinteOk;
  return {
    ok: true,
    actuelle,
    version: r.version,
    disponible,
    taille: empreinteOk ? r.taille : 0,
    sha256: empreinteOk ? r.sha256.toLowerCase() : '',
    message: disponible ? '' : plusRecente ? "Une version plus récente existe, mais l'installateur n'est pas prêt sur le PC principal." : 'Ce poste est à jour.',
  };
}

ipcMain.handle('maj:verifier', async (e) => {
  if (!expediteurAutorise(e)) return REFUSE;
  return infosMiseAJour();
});

ipcMain.handle('maj:installer', async (e) => {
  if (!expediteurAutorise(e)) return REFUSE;
  if (majEnCours) return { ok: false, error: 'Une mise à jour est déjà en cours.' };
  majEnCours = true;
  let dossier = null;
  try {
    const cfg = readConfig();
    if (cfg?.mode === 'server') return { ok: false, error: MSG_PRINCIPAL };
    const info = await infosMiseAJour();
    if (!info.ok) return info;
    if (!info.disponible) return { ok: false, error: info.message || 'Aucune mise à jour à installer.' };
    const versionFichier = outils.versionPourNomDeFichier(info.version);
    if (!versionFichier) return { ok: false, error: 'Numéro de version inattendu : mise à jour refusée.' };
    const modeTest = envTest('DENIZ_TEST_MAJ') === '1';
    if (!modeTest) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['Installer maintenant', 'Plus tard'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
        title: 'Mise à jour',
        message: `Installer la version ${versionFichier} ?`,
        detail: "L'application va se fermer puis Windows demandera l'autorisation d'installer. Vos données sont conservées.",
      });
      if (response !== 0) return { ok: false, annule: true, error: 'Mise à jour reportée.' };
    }
    // Dossier jetable à nous seuls ; les restes d'une tentative précédente sont effacés.
    const temp = app.getPath('temp');
    try {
      for (const n of fs.readdirSync(temp)) if (/^deniz-maj-/.test(n)) fs.rmSync(path.join(temp, n), { recursive: true, force: true });
    } catch {}
    dossier = fs.mkdtempSync(path.join(temp, 'deniz-maj-'));
    const fichier = path.join(dossier, `Installer-Deniz-Voyages-Gestion-${versionFichier}.exe`);
    const envoyer = (p) => { try { if (win && !win.isDestroyed()) win.webContents.send('maj:progres', p); } catch {} };
    envoyer({ etape: 'telechargement', recu: 0, total: info.taille, pourcent: 0 });
    await outils.telechargerVerifie({
      hote: String(cfg.host).trim(),
      port: PORT,
      chemin: '/api/mise-a-jour/installateur',
      destination: fichier,
      tailleAttendue: info.taille,
      sha256Attendu: info.sha256,
      onProgres: (recu, total, pourcent) => envoyer({ etape: 'telechargement', recu, total, pourcent }),
    });
    // Dernier contrôle juste avant le lancement : le fichier n'a pas été remplacé entre-temps.
    const h = await outils.hashFichier(fichier);
    if (h.taille !== info.taille || h.sha256 !== info.sha256) throw new Error("L'installateur a changé après le téléchargement : mise à jour annulée.");
    envoyer({ etape: 'verifie', recu: info.taille, total: info.taille, pourcent: 100 });
    if (modeTest) return { ok: true, test: true, version: versionFichier, fichier };
    const erreur = await coquille.openPath(fichier);
    if (erreur) throw new Error(`Windows n'a pas lancé l'installateur : ${erreur}`);
    dossier = null; // l'installateur en cours d'exécution garde le fichier
    quitting = true;
    setTimeout(() => app.quit(), 800);
    return { ok: true, version: versionFichier };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    majEnCours = false;
    if (dossier) { try { fs.rmSync(dossier, { recursive: true, force: true }); } catch {} }
  }
});

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) { win.maximize(); win.show(); }
  win.focus();
}
ipcMain.handle('win:show', () => showWindow());

function createTray() {
  const iconPath = path.join(__dirname, 'icon.png');
  const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Deniz Voyages Gestion');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ouvrir Deniz Voyages Gestion', click: showWindow },
    { type: 'separator' },
    { label: 'Quitter', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
}

ipcMain.handle('shell:open', (_e, p) => {
  if (!server) return 'refusé';
  const s = server.store.db.settings;
  const allowed = path.resolve(s.backupDir || path.join(server.store.dataDir, 'sauvegardes'));
  if (path.resolve(String(p)) !== allowed) return 'refusé';
  return coquille.openPath(allowed);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.setAppUserModelId(APP_ID);
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    // Démarrage automatique avec Windows (seulement pour l'application installée).
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
    createTray();
    createWindow();
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { if (server) server.close(); app.quit(); });
}
