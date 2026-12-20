// Capture chaque écran de l'aperçu en image PNG (lancé avec Electron).
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '..', 'apercu');
const names = ['1-tableau-de-bord', '2-fiche-client', '3-liste-clients', '4-connexion', '5-mode-sombre'];

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1520, height: 1000, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('http://127.0.0.1:5180/apercu/apercu.html');
  await new Promise((r) => setTimeout(r, 1200));
  const rects = await win.webContents.executeJavaScript(
    `[...document.querySelectorAll('.frame')].map(f => { const r = f.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height }; })`
  );
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    await win.webContents.executeJavaScript(`scrollTo(0, ${r.y - 10}); 1`);
    await new Promise((res) => setTimeout(res, 300));
    win.setContentSize(1520, Math.ceil(r.h) + 20);
    await new Promise((res) => setTimeout(res, 300));
    await win.webContents.executeJavaScript(`scrollTo(0, ${r.y - 10}); 1`);
    await new Promise((res) => setTimeout(res, 300));
    const img = await win.webContents.capturePage({ x: Math.round(r.x), y: 10, width: Math.round(r.w), height: Math.round(r.h) });
    fs.writeFileSync(path.join(out, `${names[i]}.png`), img.toPNG());
  }
  app.quit();
});
