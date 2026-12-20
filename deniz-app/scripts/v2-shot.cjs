// Captures des maquettes 2.0.
// electron scripts/v2-shot.cjs <page.html> <dossier> journee dossier@dark journee@1100x700 ...
// Signale aussi les débordements horizontaux et les erreurs de la console.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');
// Dossier jetable : ne jamais partager celui de l'application installée.
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'deniz-shot-')));

const args = process.argv.slice(process.argv.findIndex((a) => a.endsWith('v2-shot.cjs')) + 1);
const [page, out, ...shots] = args;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  let bad = 0;
  for (const shot of shots) {
    const [screen, ...opts] = shot.split('@');
    const size = opts.map((o) => /^(\d+)x(\d+)$/.exec(o)).find(Boolean);
    const [w, h] = size ? [Number(size[1]), Number(size[2])] : [1440, 900];
    const win = new BrowserWindow({ width: w, height: h, useContentSize: true, show: false, webPreferences: { offscreen: true } });
    win.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) { bad++; console.log(`[${shot}] console : ${msg}`); } });
    await win.loadFile(path.resolve(page), { hash: screen, query: opts.includes('dark') ? { theme: 'dark' } : {} });
    await wait(2600);
    const over = await win.webContents.executeJavaScript(`(() => { const d = document.documentElement; return d.scrollWidth - d.clientWidth; })()`);
    if (over > 0) { bad++; console.log(`[${shot}] déborde de ${over}px en largeur`); }
    const file = path.join(out, `${shot.replace(/@/g, '-')}.png`);
    fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG());
    console.log(`${file} ${w}x${h}`);
    win.destroy();
  }
  console.log(bad ? `${bad} problème(s)` : 'OK');
  app.exit(0);
});
app.on('window-all-closed', () => {});
