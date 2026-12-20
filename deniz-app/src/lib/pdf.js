import { money, fmtDate, fullName, todayISO, num } from './format.js';
import { procTotals } from './calc.js';

let logoData = '';
async function logo() {
  if (logoData) return logoData;
  try {
    const blob = await (await fetch('/logo-pdf.png')).blob();
    logoData = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  } catch { logoData = ''; }
  return logoData;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BASE_CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 13px/1.5 "Segoe UI", Arial, sans-serif; color: #0f2a3f; }
  .page { padding: 40px 48px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1c6e9e; padding-bottom: 18px; }
  .head img { width: 170px; }
  .agence { text-align: right; font-size: 12px; color: #3c5366; }
  .agence b { font-size: 15px; color: #0f2a3f; }
  h1 { font-size: 24px; margin: 26px 0 4px; letter-spacing: -0.01em; }
  .meta { color: #647789; margin-bottom: 22px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px; }
  .box { border: 1px solid #dce3ea; border-radius: 10px; padding: 12px 14px; }
  .box .lab { font-size: 11px; color: #647789; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th { text-align: left; font-size: 11px; color: #647789; border-bottom: 1px solid #dce3ea; padding: 8px 6px; }
  td { padding: 9px 6px; border-bottom: 1px solid #eef2f5; }
  .r { text-align: right; white-space: nowrap; }
  .total { margin-top: 18px; margin-left: auto; width: 300px; }
  .total div { display: flex; justify-content: space-between; padding: 4px 0; }
  .total .big { font-size: 18px; font-weight: 800; border-top: 2px solid #0f2a3f; margin-top: 6px; padding-top: 8px; }
  .stamp { display: inline-block; border: 3px solid #1e7a4c; color: #1e7a4c; font-weight: 900; font-size: 20px; padding: 4px 14px; border-radius: 8px; transform: rotate(-8deg); letter-spacing: .06em; }
  .sign { display: flex; justify-content: space-between; margin-top: 46px; color: #647789; }
  .sign div { width: 40%; border-top: 1px solid #b8c4cf; padding-top: 6px; }
  .foot { margin-top: 30px; font-size: 11px; color: #8a9aa8; text-align: center; }
  .cut { border-top: 1.5px dashed #b8c4cf; margin: 28px 0; }
`;

function header(agence, logoUrl) {
  const lines = [agence.adresse, agence.telephone && `Tél. ${agence.telephone}`, agence.email, agence.rc && `RC ${agence.rc}`, agence.nif && `NIF ${agence.nif}`]
    .filter(Boolean).map(esc).join('<br>');
  return `<div class="head">${logoUrl ? `<img src="${logoUrl}">` : `<b>${esc(agence.nom)}</b>`}<div class="agence"><b>${esc(agence.nom || 'Deniz Voyages')}</b><br>${lines}</div></div>`;
}

export async function receiptHtml({ paiement, data, user }) {
  const agence = data.settings.agence;
  const client = data.clients.find((c) => c.id === paiement.clientId);
  const proc = data.procedures.find((p) => p.id === paiement.procedureId);
  const t = proc ? procTotals(proc, data.paiements.filter((v) => v.date < paiement.date || (v.date === paiement.date && v.createdAt <= paiement.createdAt))) : null;
  const l = await logo();
  const one = (copy) => `
    ${header(agence, l)}
    <h1>Reçu de paiement ${copy ? `<span style="font-size:13px;color:#647789;font-weight:600">· ${copy}</span>` : ''}</h1>
    <div class="meta">N° ${esc(paiement.recu)} · ${fmtDate(paiement.date)} · ${esc(paiement.mode)}</div>
    <div class="grid">
      <div class="box"><div class="lab">Client</div><b>${esc(fullName(client))}</b><br>${esc(client?.numero || '')}${client?.telephone ? ` · ${esc(client.telephone)}` : ''}</div>
      <div class="box"><div class="lab">Procédure</div><b>${esc(proc?.nom || '')}</b><br>${esc(proc?.categorie || '')}</div>
    </div>
    <table>
      <tr><th>Désignation</th><th class="r">Montant</th></tr>
      <tr><td>Versement pour « ${esc(proc?.nom || '')} »${paiement.note ? `<br><span style="color:#647789">${esc(paiement.note)}</span>` : ''}</td><td class="r"><b>${money(paiement.montant, paiement.devise)}</b></td></tr>
    </table>
    ${t ? `<div class="total">
      <div><span>Prix de la procédure</span><span>${money(t.du, paiement.devise)}</span></div>
      <div><span>Total versé à ce jour</span><span>${money(t.paye, paiement.devise)}</span></div>
      <div class="big"><span>Reste à payer</span><span>${money(Math.max(0, t.reste), paiement.devise)}</span></div>
    </div>` : ''}
    ${t && t.reste <= 0 ? '<div style="margin-top:10px"><span class="stamp">SOLDÉ</span></div>' : ''}
    <div class="sign"><div>Signature du client</div><div>Pour l'agence : ${esc(paiement.createdBy || user?.nom || '')}</div></div>`;
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${esc(paiement.recu)}</title><style>${BASE_CSS}</style></head>
    <body><div class="page">${one('Exemplaire client')}<div class="cut"></div>${one("Exemplaire agence")}</div></body></html>`;
}

export async function devisHtml({ lines, remisePct, clientName, data, user }) {
  const agence = data.settings.agence;
  const l = await logo();
  const sub = { DA: 0, '€': 0 };
  lines.forEach((x) => { sub[x.devise] += num(x.prix) * (num(x.qte) || 1); });
  const r = num(remisePct) / 100;
  const rows = lines.map((x) => `<tr><td>${esc(x.nom)}${x.details ? `<br><span style="color:#647789;font-size:12px">${esc(x.details)}</span>` : ''}</td><td class="r">${num(x.qte) || 1}</td><td class="r">${money(x.prix, x.devise)}</td><td class="r"><b>${money(num(x.prix) * (num(x.qte) || 1), x.devise)}</b></td></tr>`).join('');
  const tot = (d) => sub[d] ? `
      <div><span>Sous-total (${d})</span><span>${money(sub[d], d)}</span></div>
      ${r ? `<div><span>Remise ${num(remisePct)} %</span><span>− ${money(sub[d] * r, d)}</span></div>` : ''}
      <div class="big"><span>Total à payer (${d})</span><span>${money(sub[d] * (1 - r), d)}</span></div>` : '';
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Devis</title><style>${BASE_CSS}</style></head><body><div class="page">
    ${header(agence, l)}
    <h1>Devis</h1>
    <div class="meta">Établi le ${fmtDate(todayISO())} par ${esc(user?.nom || '')}${clientName ? ` · pour ${esc(clientName)}` : ''} · valable 30 jours</div>
    <table><tr><th>Procédure</th><th class="r">Qté</th><th class="r">Prix unitaire</th><th class="r">Total</th></tr>${rows}</table>
    <div class="total">${tot('DA')}${tot('€')}</div>
    <div class="foot">Ce devis ne vaut pas facture. Les frais consulaires, de test ou d'établissement ne sont pas inclus sauf mention contraire.</div>
  </div></body></html>`;
}

// Checklist imprimable : version client (ce qu'il doit apporter) ou version agence (état du dossier).
export async function checklistHtml({ client, procedure, mode, data, user }) {
  const agence = data.settings.agence;
  const l = await logo();
  const list = procedure.checklist || [];
  const faits = list.filter((x) => x.fait).length;
  const rows = list.map((x, i) => mode === 'client'
    ? `<tr><td style="width:34px"><span class="box">${x.fait ? '✓' : ''}</span></td><td>${i + 1}. ${esc(x.label)}</td><td class="r" style="color:${x.fait ? '#1e7a4c' : '#a35c08'};font-weight:700">${x.fait ? 'Déjà fourni' : 'À apporter'}</td></tr>`
    : `<tr><td>${i + 1}. ${esc(x.label)}</td><td class="r" style="font-weight:700;color:${x.fait ? '#1e7a4c' : '#b42318'}">${x.fait ? `Fourni${x.le ? ` le ${fmtDate(x.le)}` : ''}` : 'MANQUANT'}</td></tr>`).join('');
  const extra = `.box{display:inline-block;width:18px;height:18px;border:2px solid #0f2a3f;border-radius:4px;text-align:center;line-height:16px;font-weight:900;color:#1e7a4c}`;
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Checklist</title><style>${BASE_CSS}${extra}</style></head><body><div class="page">
    ${header(agence, l)}
    <h1>${mode === 'client' ? 'Documents à fournir' : 'Suivi du dossier'}</h1>
    <div class="meta">${esc(procedure.nom)} · ${esc(fullName(client))}${client.numero ? ` (${esc(client.numero)})` : ''} · ${fmtDate(todayISO())}</div>
    <div class="grid">
      <div class="box2" style="border:1px solid #dce3ea;border-radius:10px;padding:12px 14px"><div style="font-size:11px;color:#647789;font-weight:700">Client</div><b>${esc(fullName(client))}</b><br>${esc(client.telephone || '')}${client.passeport ? ` · passeport ${esc(client.passeport)}` : ''}</div>
      <div style="border:1px solid #dce3ea;border-radius:10px;padding:12px 14px"><div style="font-size:11px;color:#647789;font-weight:700">Avancement</div><b>${faits} sur ${list.length} documents fournis</b><br>${list.length - faits ? `${list.length - faits} encore à apporter` : 'Dossier complet'}</div>
    </div>
    <table>${mode === 'client' ? '<tr><th></th><th>Document</th><th class="r">État</th></tr>' : '<tr><th>Document</th><th class="r">État</th></tr>'}${rows}</table>
    ${mode === 'client'
      ? `<div class="foot" style="text-align:left;font-size:12.5px;color:#3c5366">Apportez les originaux et une copie de chaque document. Pour toute question : ${esc(agence.telephone || agence.nom || 'Deniz Voyages')}.</div>`
      : `<div class="sign"><div>Vérifié par : ${esc(user?.nom || '')}</div><div>Date : ${fmtDate(todayISO())}</div></div>`}
  </div></body></html>`;
}

export async function savePdf(html, filename) {
  if (window.deniz?.savePdf) return window.deniz.savePdf(html, filename);
  const w = window.open('', '_blank');
  if (!w) throw new Error("Autorisez les fenêtres pop-up pour imprimer le reçu ou le devis.");
  w.document.write(html);
  w.document.close();
  w.onload = () => w.print();
  setTimeout(() => w.print(), 600);
  return { ok: true };
}

// 2.0 : range le PDF dans Documents\Deniz Voyages\<dossier>\<année>\ sans fenêtre, et renvoie le chemin.
// Repli (navigateur, poste resté en 1.4) : l'ancienne fenêtre d'enregistrement ou l'impression.
export async function rangerPdf({ html, nom, dossier }) {
  if (window.deniz?.enregistrerPdf) return window.deniz.enregistrerPdf(html, nom, dossier);
  return savePdf(html, nom);
}
export async function imprimer(html) {
  if (window.deniz?.imprimerPdf) return window.deniz.imprimerPdf(html);
  return savePdf(html, 'impression.pdf');
}

// Feuille de clôture de caisse, rangée dans Documents\Deniz Voyages\Clôtures.
// cloture : { date, fond, lignes: [{ mode, devise, attendu, fond, compte, ecart }], note, createdBy, updatedBy }.
export async function clotureHtml({ cloture, nom, data }) {
  const agence = data.settings.agence;
  const l = await logo();
  const ligne = (x) => {
    const attendu = num(x.attendu) + num(x.fond);
    const e = num(x.ecart);
    return `<tr><td>${esc(x.mode)}${x.devise === '€' ? ' (€)' : ''}${x.fond ? `<br><small style="color:#647789">fond compris : ${money(x.fond, x.devise)}</small>` : ''}</td><td class="r">${money(attendu, x.devise)}</td><td class="r">${money(x.compte, x.devise)}</td><td class="r" style="font-weight:700;color:${e < 0 ? '#b42318' : e > 0 ? '#a35c08' : '#1e7a4c'}">${e > 0 ? '+' : ''}${money(e, x.devise)}</td></tr>`;
  };
  const ecarts = cloture.lignes.filter((x) => num(x.ecart));
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Clôture de caisse</title><style>${BASE_CSS}</style></head><body><div class="page">
    ${header(agence, l)}
    <h1>Clôture de caisse</h1>
    <div class="meta">${esc(nom)} · ${fmtDate(cloture.date)} · fond de caisse ${money(num(cloture.fond?.DA), 'DA')}${num(cloture.fond?.['€']) ? ` et ${money(cloture.fond['€'], '€')}` : ''}</div>
    <table><tr><th>Mode</th><th class="r">Attendu</th><th class="r">Compté</th><th class="r">Écart</th></tr>${cloture.lignes.map(ligne).join('')}</table>
    <p style="margin-top:22px"><b>${ecarts.length ? `Écart : ${ecarts.map((x) => `${esc(x.mode)} ${num(x.ecart) > 0 ? '+' : ''}${money(x.ecart, x.devise)}`).join(', ')}` : 'La caisse tombe juste.'}</b></p>
    ${cloture.note ? `<p>Raison de l'écart : ${esc(cloture.note)}</p>` : ''}
    <div class="sign"><div>Fermée par : ${esc(cloture.updatedBy || cloture.createdBy || nom)}</div><div>Vérifiée par :</div></div>
  </div></body></html>`;
}
