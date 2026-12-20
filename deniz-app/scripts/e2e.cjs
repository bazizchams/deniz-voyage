// Test complet de l'interface : chaque page et chaque fenêtre, en admin puis en agent.
// Vérifie : erreurs JavaScript, superpositions (un élément de la page par-dessus une fenêtre ou une liste),
// débordements horizontaux, et enregistre une capture de chaque écran.
// Usage : electron scripts/e2e.cjs  (serveur de test sur BASE, comptes avec le PIN 1234)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const BASE = process.env.BASE || 'http://127.0.0.1:5196';
const OUT = path.join(__dirname, '..', 'apercu', 'e2e');
fs.mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (cond, msg) => { const line = `${cond ? 'OK   ' : 'ÉCHEC'} ${msg}`; results.push(line); console.log(line); };
setTimeout(() => { console.log('DÉLAI DÉPASSÉ, arrêt du test'); app.exit(2); }, 8 * 60 * 1000);

async function login(nom) {
  const st = await (await fetch(`${BASE}/api/status`)).json();
  const u = st.users.find((x) => x.nom === nom);
  const r = await (await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: u.id, pin: '1234' }) })).json();
  return r.token;
}

// Vérifie qu'aucun élément de la page ne passe par-dessus la fenêtre ouverte (échantillon de points).
const OVERLAP = `(() => {
  const m = document.querySelector('.modal');
  if (!m) return 'pas de fenêtre';
  const r = m.getBoundingClientRect();
  const bad = [];
  for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) {
    const x = r.left + (r.width * i) / 6, y = r.top + (r.height * j) / 6;
    if (y > innerHeight || x > innerWidth) continue;
    const e = document.elementFromPoint(x, y);
    if (e && !m.contains(e)) bad.push(e.tagName + '.' + e.className);
  }
  return bad.length ? 'recouverte par ' + [...new Set(bad)].join(', ') : 'ok';
})()`;
const HSCROLL = `(() => { const m = document.querySelector('.main'); return m ? m.scrollWidth - m.clientWidth : 0; })()`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true } });
  const errors = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) errors.push(msg); });
  win.webContents.on('render-process-gone', (_e, d) => errors.push('crash ' + d.reason));
  const js = (code) => Promise.race([win.webContents.executeJavaScript(code), wait(8000).then(() => { throw new Error('script bloqué'); })]).catch((e) => { console.log('  (erreur script : ' + e.message + ')'); return null; });
  const shot = async (name) => fs.writeFileSync(path.join(OUT, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  const go = async (route, token, theme = 'light') => {
    // Page sans application (le logo) : on règle le jeton sans qu'une application déjà lancée ne l'efface.
    await win.loadURL(`${BASE}/logo.png`).catch(() => {});
    await js(`localStorage.setItem('deniz.token','${token}'); localStorage.setItem('deniz.theme','${theme}'); localStorage.setItem('deniz.scope','all'); 1`);
    await win.loadURL(`${BASE}/?r=${Math.random()}#/${route}`).catch(() => {});
    await wait(2200);
  };
  const click = (text, scope = 'document') => js(`(() => { const b = [...${scope}.querySelectorAll('button, a')].find(x => x.textContent.trim().includes(${JSON.stringify(text)})); if (!b) return false; try { b.click(); } catch (e) { return 'ERR ' + e.message; } return true; })()`).then((r) => { if (typeof r === 'string') console.log('  clic ' + text + ' : ' + r); return r === true; });
  const modalCheck = async (label, name) => {
    await wait(700);
    const has = await js(`!!document.querySelector('.modal')`);
    ok(has, `${label} : la fenêtre s'ouvre`);
    if (!has) console.log('  console : ' + errors.slice(-3).join(' | ') + ' · url ' + win.webContents.getURL() + ' · h1 ' + (await js('document.querySelector("h1")?.textContent')));
    if (has) {
      const ov = await js(OVERLAP);
      ok(ov === 'ok', `${label} : rien ne passe par-dessus (${ov})`);
      await shot(name);
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 1`);
      await wait(400);
      ok(!(await js(`!!document.querySelector('.modal')`)), `${label} : la fenêtre se ferme avec Échap`);
    }
  };

  for (const [nom, role] of [['Amine', 'admin'], ['Karim', 'agent']]) {
    const token = await login(nom);
    const routes = role === 'admin' ? ['accueil', 'clients', 'services', 'fournisseurs', 'caisse', 'devis', 'journal', 'parametres'] : ['accueil', 'clients', 'services', 'fournisseurs', 'caisse', 'devis', 'parametres'];
    for (const r of routes) {
      for (const theme of ['light', 'dark']) {
        errors.length = 0;
        await go(r, token, theme);
        const h = await js(HSCROLL);
        ok(h <= 2, `${role} · ${r} (${theme}) : pas de débordement horizontal (${h}px)`);
        ok(errors.length === 0, `${role} · ${r} (${theme}) : aucune erreur JavaScript${errors.length ? ' → ' + errors.slice(0, 2).join(' | ') : ''}`);
        await shot(`${role}-${r}-${theme}`);
      }
    }
    // Fenêtres principales.
    await go('clients', token);
    await click('Nouveau client');
    await modalCheck(`${role} · Nouveau client`, `${role}-modal-nouveau-client`);

    // Recherche rapide : la liste doit passer au-dessus de la page.
    await go('clients', token);
    await js(`(() => { const i = document.querySelector('.quick input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; i.focus(); set.call(i, '${role === 'admin' ? 'a' : 'c'}'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await wait(500);
    const dd = await js(`(() => { const l = document.querySelector('.quick-results'); if (!l) return 'pas de liste'; const r = l.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height - 5, 60)); return l.contains(e) ? 'ok' : 'recouverte par ' + e.tagName + '.' + e.className; })()`);
    ok(dd === 'ok', `${role} · recherche rapide : la liste passe au-dessus de la page (${dd})`);
    await shot(`${role}-recherche`);

    // Fiche client et ses fenêtres.
    const all = await (await fetch(`${BASE}/api/all`, { headers: { Authorization: `Bearer ${token}` } })).json();
    const c = all.clients.find((x) => all.procedures.some((p) => p.clientId === x.id)) || all.clients[0];
    if (c) {
      await go(`clients/${c.id}`, token);
      ok(await js(`!!document.querySelector('.pass')`), `${role} · fiche client affichée`);
      for (const [btn, name] of [['Ajouter une procédure', 'procedure'], ['Enregistrer un versement', 'versement'], ['Modifier', 'modifier-client']]) {
        await go(`clients/${c.id}`, token);
        ok(await click(btn, `document.querySelector('.pass')`), `${role} · bouton « ${btn} » présent`);
        await modalCheck(`${role} · ${btn}`, `${role}-modal-${name}`);
      }
      await go(`clients/${c.id}`, token);
      await js(`document.querySelector('.check-chip')?.click(); 1`);
      await modalCheck(`${role} · checklist des documents`, `${role}-modal-checklist`);
      await go(`clients/${c.id}`, token);
      ok(await js(`[...document.querySelectorAll('.check-chip')].some(b => b.textContent.includes('Fournisseur'))`), `${role} · bouton Fournisseur visible sous les procédures`);
      await js(`[...document.querySelectorAll('.check-chip')].find(b => b.textContent.includes('Fournisseur'))?.click(); 1`);
      await modalCheck(`${role} · fournisseur de la procédure`, `${role}-modal-fournisseur`);
      // Formulaire de procédure : la partie Fournisseur s'ouvre pour un billet.
      await go(`clients/${c.id}`, token);
      await js(`[...document.querySelectorAll('button[aria-label^="Modifier Billet"]')][0]?.click(); 1`);
      await wait(700);
      ok(await js(`!!document.querySelector('.modal input[list="proc-fournisseurs"]')`), `${role} · modifier un billet : la partie Fournisseur est ouverte`);
      ok(await js(`!!document.querySelector('.modal input.pnr')`), `${role} · modifier un billet : la partie Billet (PNR, émission) est ouverte`);
      await shot(`${role}-modal-procedure-billet`);
      await go(`clients/${c.id}`, token);
      await js(`document.querySelector('.pass-delete')?.click(); 1`);
      await modalCheck(`${role} · confirmation de suppression`, `${role}-modal-supprimer`);
    }

    // Page Fournisseurs : payer un fournisseur depuis la liste.
    await go('fournisseurs', token);
    if (await click('Payer', `document.querySelector('.main')`)) {
      await wait(700);
      const ov = await js(OVERLAP);
      ok(ov === 'ok', `${role} · Fournisseurs → Payer : rien ne passe par-dessus (${ov})`);
      const before = (await (await fetch(`${BASE}/api/all`, { headers: { Authorization: `Bearer ${token}` } })).json()).procedures.reduce((s, p) => s + (p.reglementsFournisseur || []).length, 0);
      await js(`(() => { const i = document.querySelector('.supplier-add input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '5000'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await shot(`${role}-modal-payer-fournisseur`);
      await click('Enregistrer le règlement', `document.querySelector('.modal')`);
      await wait(1200);
      const after = (await (await fetch(`${BASE}/api/all`, { headers: { Authorization: `Bearer ${token}` } })).json()).procedures.reduce((s, p) => s + (p.reglementsFournisseur || []).length, 0);
      ok(after === before + 1, `${role} · règlement fournisseur enregistré depuis l'écran (${before} → ${after})`);
      ok(!(await js(`!!document.querySelector('.modal')`)), `${role} · la fenêtre se ferme après l'enregistrement`);
      await shot(`${role}-fournisseurs-apres`);
    } else ok(false, `${role} · bouton Payer présent sur la page Fournisseurs`);

    // ---------- Version 1.4 ----------
    const setVal = (sel, v) => js(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); if (!i) return false; const set = Object.getOwnPropertyDescriptor(i.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set; i.focus(); set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    const apiAll = async () => (await fetch(`${BASE}/api/all`, { headers: { Authorization: `Bearer ${token}` } })).json();
    // Caisse : noter de l'argent pris.
    await go('caisse', token);
    ok(await click('J\'ai pris de l\'argent'), `${role} · caisse : bouton « J'ai pris de l'argent »`);
    await wait(600);
    ok((await js(OVERLAP)) === 'ok', `${role} · caisse : la fenêtre de retrait est au-dessus de tout`);
    ok(await js(`document.activeElement?.classList.contains('amount-input')`), `${role} · caisse : le curseur est sur le montant`);
    const nbR = (await apiAll()).retraits.length;
    await setVal('.modal .amount-input', '1500');
    await setVal('.modal input[list="motifs"]', 'Repas');
    await shot(`${role}-modal-retrait`);
    await click('Noter le retrait', `document.querySelector('.modal')`);
    await wait(1200);
    ok((await apiAll()).retraits.length === nbR + 1, `${role} · caisse : retrait enregistré depuis l'écran`);
    await shot(`${role}-caisse-apres`);
    // Fermeture d'une fenêtre où l'on a commencé à saisir : on demande avant.
    await go('clients', token);
    await click('Nouveau client');
    await wait(600);
    await setVal('.modal input', 'TEST');
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 1`);
    await wait(300);
    ok(await js(`!!document.querySelector('.modal-foot.ask')`), `${role} · Échap après saisie : « Fermer sans enregistrer ? »`);
    await shot(`${role}-modal-fermer-sans-enregistrer`);
    await click('Continuer la saisie');
    await wait(200);
    ok(await js(`!!document.querySelector('.modal') && !document.querySelector('.modal-foot.ask')`), `${role} · « Continuer la saisie » garde la fenêtre ouverte`);
    // Nom et téléphone obligatoires.
    await setVal('.modal input', '');
    await click('Ajouter le client', `document.querySelector('.modal')`);
    await wait(300);
    ok(await js(`document.querySelectorAll('.modal .field-error').length >= 2`), `${role} · nouveau client vide : erreurs sous le nom et le téléphone`);
    await shot(`${role}-modal-client-erreurs`);
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 1`);
    await wait(250);
    await click('Fermer sans enregistrer');
    await wait(300);
    ok(!(await js(`!!document.querySelector('.modal')`)), `${role} · « Fermer sans enregistrer » ferme la fenêtre`);
    // Encaisser depuis la liste des clients.
    await go('clients', token);
    ok(await js(`(() => { const b = document.querySelector('.row-action'); if (!b) return false; b.click(); return true; })()`), `${role} · bouton « Encaisser » sur la liste des clients`);
    await wait(600);
    ok(await js(`document.querySelector('.modal h2')?.textContent.includes('versement') && document.activeElement?.classList.contains('amount-input')`), `${role} · Encaisser ouvre le versement, curseur sur le montant`);
    await shot(`${role}-modal-encaisser`);
    // Recherche : numéro au format +213 et création directe.
    await go('accueil', token);
    await js(`(() => { const i = document.querySelector('.quick input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; i.focus(); set.call(i, '+213 661 22'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await wait(400);
    ok(await js(`[...document.querySelectorAll('.quick-results li')].some(l => l.textContent.includes('HADDAD'))`), `${role} · recherche « +213 661 22 » retrouve 0661 22 33 44`);
    ok(await js(`!!document.querySelector('.quick-create')`), `${role} · recherche : ligne « Créer le client »`);
    await shot(`${role}-recherche-telephone`);
    // À relancer : actions sur les lignes, onglet Billets.
    await go('accueil', token);
    ok(await js(`[...document.querySelectorAll('.relance-tabs .pill')].some(p => p.textContent.includes('Billets à émettre'))`), `${role} · onglet « Billets à émettre »`);
    await js(`[...document.querySelectorAll('.relance-tabs .pill')].find(p => p.textContent.includes('Impayés'))?.click(); 1`);
    await wait(300);
    ok(await js(`!!document.querySelector('.relance-list .icon-btn.wa')`), `${role} · impayés : bouton WhatsApp sur la ligne`);
    await js(`document.querySelector('.relance-list .icon-btn.wa')?.click(); 1`);
    await wait(600);
    ok(await js(`(document.querySelector('.modal .wa-text')?.value || '').includes('Il reste')`), `${role} · WhatsApp : message « reste à payer » prérempli`);
    ok((await js(OVERLAP)) === 'ok', `${role} · WhatsApp : rien ne passe par-dessus`);
    await shot(`${role}-modal-whatsapp`);
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 1`);
    await wait(300);
    // Aide des raccourcis.
    await js(`document.body.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })); 1`);
    await wait(500);
    ok(await js(`document.querySelector('.modal h2')?.textContent === 'Raccourcis clavier'`), `${role} · « ? » affiche les raccourcis clavier`);
    await shot(`${role}-modal-raccourcis`);

    // Services.
    await go('services', token);
    if (await click('Nouveau service')) await modalCheck(`${role} · Nouveau service`, `${role}-modal-service`);

    if (role === 'admin') {
      await go('parametres', token);
      await click('Équipe');
      await wait(900);
      await click('Ajouter un collègue');
      await modalCheck('admin · Ajouter un collègue', 'admin-modal-collegue');
      // Vue d'un agent depuis le sélecteur.
      await go('accueil', token);
      await js(`(() => { const s = document.querySelector('.scope select'); const v = [...s.options].find(o => o.text.startsWith('Karim')).value; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, v); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      await wait(1200);
      ok((await js(`document.querySelector('h1').textContent`)).includes('Karim'), 'admin · sélecteur de vue : vue de Karim');
      await shot('admin-vue-karim');
      await js(`localStorage.setItem('deniz.scope','all'); 1`);
    }
  }

  fs.writeFileSync(path.join(OUT, 'resultats.txt'), results.join('\n'));
  console.log(`\n${results.filter((r) => r.startsWith('ÉCHEC')).length} échec(s) sur ${results.length} vérifications`);
  app.quit();
});
