// Captures de la vraie interface 2.0, connectée à un serveur de TEST (jamais le port 5170).
//   npx electron scripts/v2-capture.cjs <dossier> [--base=http://localhost:5173] [--qui=Amine] [--js=<fichier.js>] journee clients@dark caisse@1100x700 …
// Une route est ce qui suit #/ ; {client} est remplacé par l'identifiant du client HAMDI (ou du premier client).
// --js : script joué dans la page avant la capture (clics, saisies). Il peut utiliser await et les aides
//   $(sel), $$(sel), clic('Texte du bouton'), saisir(sel, valeur), attendre(ms). Sa dernière valeur est affichée.
// Signale les débordements en largeur, les textes coupés hors de l'écran et les erreurs de la console.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'deniz-capture-')));

const args = process.argv.slice(process.argv.findIndex((a) => a.endsWith('v2-capture.cjs')) + 1);
const opt = (n, d) => (args.find((a) => a.startsWith(`--${n}=`)) || `--${n}=${d}`).slice(n.length + 3);
const BASE = opt('base', 'http://localhost:5173');
const QUI = opt('qui', 'Amine');
const JS = opt('js', '');
const [out, ...shots] = args.filter((a) => !a.startsWith('--'));
if (new URL(BASE).port === '5170' || !new URL(BASE).port) { console.error('Refusé : le port 5170 est celui de la vraie application.'); app.exit(1); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (m, p, b, t) => (await fetch(`${BASE}/api/${p}`, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t || ''}` }, body: b && JSON.stringify(b) })).json();

const AIDES = `
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
  const clic = async (t) => {
    const l = $$('button, a, [role=option], label, summary, tr').filter((x) => x.offsetParent !== null);
    const f = $$('.fenetre').pop();
    const ou = f ? l.filter((x) => f.contains(x)) : l;
    const e = ou.find((x) => x.textContent.trim() === t) || ou.find((x) => (x.getAttribute('aria-label') || '') === t) || ou.find((x) => x.textContent.includes(t));
    if (!e) throw new Error('Introuvable : ' + t);
    e.click(); await attendre(450);
  };
  const saisir = async (s, v) => {
    const e = typeof s === 'string' ? $(s) : s;
    if (!e) throw new Error('Champ introuvable : ' + s);
    const p = e.tagName === 'SELECT' ? HTMLSelectElement : e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    e.focus(); Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(e, v);
    e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); await attendre(80);
  };`;

// Peu de mémoire sur ce PC : une seule capture à la fois, les autres attendent leur tour.
const VERROU = path.join(os.tmpdir(), 'deniz-capture.verrou');
const vivant = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function prendreTour() {
  for (;;) {
    try { fs.writeFileSync(VERROU, String(process.pid), { flag: 'wx' }); break; } catch {
      let pid = 0;
      try { pid = Number(fs.readFileSync(VERROU, 'utf8')); } catch {}
      if (pid && !vivant(pid)) { try { fs.unlinkSync(VERROU); } catch {} } else await wait(700);
    }
  }
  process.on('exit', () => { try { fs.unlinkSync(VERROU); } catch {} });
}

app.whenReady().then(async () => {
  await prendreTour();
  fs.mkdirSync(out, { recursive: true });
  let bad = 0;
  const st = await api('GET', 'status');
  const u = (st.users || []).find((x) => x.nom === QUI);
  const { token } = QUI === 'personne' ? { token: '' } : await api('POST', 'login', { userId: u?.id, pin: '1234' });
  const all = token ? await api('GET', 'all', null, token) : { clients: [] };
  const client = (all.clients.find((c) => /HAMDI/i.test(c.nom)) || all.clients[0] || {}).id;
  for (const shot of shots) {
    const [route, ...opts] = shot.split('@');
    const size = opts.map((o) => /^(\d+)x(\d+)$/.exec(o)).find(Boolean);
    const [w, h] = size ? [Number(size[1]), Number(size[2])] : [1440, 900];
    const win = new BrowserWindow({ width: w, height: h, useContentSize: true, show: false, webPreferences: { offscreen: true, partition: `t${Math.random()}` } });
    win.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) { bad++; console.log(`[${shot}] console : ${msg.slice(0, 400)}`); } });
    await win.loadURL(`${BASE}/favicon.png`);
    await win.webContents.executeJavaScript(`localStorage.setItem('deniz.token', ${JSON.stringify(token || '')}); localStorage.setItem('deniz.theme', '${opts.includes('dark') ? 'dark' : 'light'}'); 0`);
    await win.loadURL(`${BASE}/#/${route.replace('{client}', client)}`);
    await wait(2600);
    if (JS) {
      try { const r = await win.webContents.executeJavaScript(`(async () => { ${AIDES}\n${fs.readFileSync(JS, 'utf8')}\n})()`); if (r !== undefined) console.log(`[${shot}] résultat :`, typeof r === 'string' ? r : JSON.stringify(r)); } catch (e) { bad++; console.log(`[${shot}] script : ${e.message}`); }
      await wait(600);
    }
    const soucis = await win.webContents.executeJavaScript(`(() => {
      const d = document.documentElement, l = [];
      if (d.scrollWidth > d.clientWidth) l.push('la fenêtre déborde de ' + (d.scrollWidth - d.clientWidth) + 'px en largeur');
      document.querySelectorAll('.page, .talons-liste, .fenetre-corps, .sections, .haut').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) l.push('.' + e.className.split(' ').join('.') + ' déborde de ' + (e.scrollWidth - e.clientWidth) + 'px'); });
      document.querySelectorAll('button, h1, h2, th, dd, .statut, .cle').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.sr, .palette ul')) return; if (r.right > innerWidth + 1) l.push('hors écran : ' + e.textContent.trim().slice(0, 40)); else if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible' && !e.matches('.ligne')) l.push('texte coupé : ' + e.textContent.trim().slice(0, 40)); });
      return l.slice(0, 12);
    })()`);
    for (const s of soucis) { bad++; console.log(`[${shot}] ${s}`); }
    const file = path.join(out, `${shot.replace('{client}', 'client').replace(/[@/:]/g, '-')}${JS ? `-${path.basename(JS, '.js')}` : ''}${QUI === 'Amine' ? '' : `-${QUI}`}.png`);
    fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG());
    console.log(`${file} ${w}x${h}`);
    win.destroy();
  }
  console.log(bad ? `${bad} problème(s)` : 'OK');
  app.exit(0);
});
app.on('window-all-closed', () => {});
