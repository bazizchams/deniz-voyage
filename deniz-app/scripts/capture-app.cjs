// Capture les écrans de l'application (serveur de test sur 127.0.0.1:5170) en PNG.
// Usage : electron scripts/capture-app.cjs [dossier-de-sortie]
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://127.0.0.1:5170';
const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'apercu', 'ecrans'));
fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.whenReady().then(async () => {
  const st = await (await fetch(`${BASE}/api/status`)).json();
  const login = await (await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: st.users[0].id, pin: '1234' }) })).json();
  const all = await (await fetch(`${BASE}/api/all`, { headers: { Authorization: `Bearer ${login.token}` } })).json();
  const rich = all.clients.find((c) => c.nom === 'BENALI') || all.clients[0];
  const soldé = all.clients.find((c) => c.nom === 'BOUDJEMAA') || all.clients[1];

  const win = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true } });
  const shots = [
    ['00-connexion', '', 'light', false],
    ['01-tableau-de-bord', 'accueil', 'light', true],
    ['02-clients', 'clients', 'light', true],
    ['03-fiche-client', `clients/${rich.id}`, 'light', true],
    ['04-fiche-client-soldee', `clients/${soldé.id}`, 'light', true],
    ['05-services', 'services', 'light', true],
    ['06-devis', 'devis', 'light', true],
    ['07-journal', 'journal', 'light', true],
    ['08-parametres', 'parametres', 'light', true],
    ['09-tableau-de-bord-sombre', 'accueil', 'dark', true],
    ['10-fiche-client-sombre', `clients/${rich.id}`, 'dark', true],
  ];
  await win.loadURL(`${BASE}/`);
  for (const [name, route, theme, logged] of shots) {
    await win.webContents.executeJavaScript(`
      localStorage.setItem('deniz.theme', '${theme}');
      ${logged ? `localStorage.setItem('deniz.token', '${login.token}');` : `localStorage.removeItem('deniz.token');`}
      1`);
    await win.loadURL(`${BASE}/?r=${Math.random()}#/${route}`).catch(() => {});
    await wait(3200);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(out, `${name}.png`), img.toPNG());
  }
  // Fenêtre d'ajout de procédure (modale).
  await win.webContents.executeJavaScript(`localStorage.setItem('deniz.theme','light'); localStorage.setItem('deniz.token','${login.token}'); 1`);
  await win.loadURL(`${BASE}/?r=2#/clients/${rich.id}`).catch(() => {});
  await wait(2500);
  await win.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer un versement')).click(); 1`);
  await wait(900);
  fs.writeFileSync(path.join(out, '11-versement.png'), (await win.webContents.capturePage()).toPNG());
  console.log(`Captures dans ${out}`);
  app.quit();
});
