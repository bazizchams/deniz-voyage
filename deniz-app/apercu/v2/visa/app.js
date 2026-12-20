/* Maquette « Visa » : données fictives du brief, navigation, palette, tampons. */
(() => {
  const G = window.Guilloche;
  const $ = (s, p = document) => p.querySelector(s);
  const $$ = (s, p = document) => [...p.querySelectorAll(s)];
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = '\u00a0';
  const nb = (n) => String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, N);
  const signe = (n) => (n < 0 ? '−' : '');
  const DA = (n) => `${signe(n)}${nb(n)}${N}DA`;
  const EUR = (n) => `${signe(n)}${nb(n)}${N}€`;

  /* ---------------------------------------------------------------- Données */
  // lobes : la rosace d'un agent se reconnaît à son nombre de lobes
  const AGENTS = { Amine: 8, Sonia: 6, Karim: 4, Nadia: 3 };
  const MOTIFS = { france: 5, italie: 7, turquie: 4, belgique: 6, canada: 3, agence: 2 };

  const CLIENTS = [
    { id: 'hamdi', nom: 'HAMDI', prenom: 'Amel', pays: 'france', agent: 'Sonia', sujet: 'Visa France, rendez-vous à 15 h 30', reste: 84000 },
    { id: 'meziani', nom: 'MEZIANI', prenom: 'Ilyes', pays: 'turquie', agent: 'Karim', sujet: 'Billet à émettre avant 14 h 00' },
    { id: 'khelifi', nom: 'KHELIFI', prenom: 'Rayan', pays: 'turquie', agent: 'Nadia', sujet: 'Istanbul, départ lundi 21' },
    { id: 'benali', nom: 'BENALI', prenom: 'Yasmine', pays: 'agence', agent: 'Karim', sujet: 'Billet Air Algérie' },
    { id: 'zerrouki', nom: 'ZERROUKI', prenom: 'Sarah', pays: 'france', agent: 'Amine', sujet: 'Candidature Lille, demain' },
    { id: 'amrani', nom: 'AMRANI', prenom: 'Lina', pays: 'italie', agent: 'Sonia', sujet: 'Visa Italie, 2 documents manquants' },
    { id: 'boudjemaa', nom: 'BOUDJEMAA', prenom: 'Walid', pays: 'belgique', agent: 'Amine', sujet: 'Bruxelles, départ vendredi 25', reste: 28500 },
    { id: 'hammouche', nom: 'HAMMOUCHE', prenom: 'Reda', pays: 'canada', agent: 'Nadia', sujet: '', reste: 12000 },
  ];
  const client = (id) => CLIENTS.find((c) => c.id === id);

  const JOUR = [
    { id: 'fournisseur', g: 'retard', quand: 'Hier', titre: 'Payer Air Algérie', qui: 'Billet de BENALI Yasmine', client: 'benali',
      etat: 'En retard d’un jour', h: 'Payer Air Algérie', cle: DA(42000), sous: 'à régler au fournisseur', fiche: [['Client', 'BENALI Yasmine'], ['Pour', 'Billet d’avion'], ['Était dû', 'Vendredi 18 décembre']],
      geste: 'Marquer comme payé', tampon: ['FOURNISSEUR', 'PAYÉ', 'coin'], aide: 'Posez le tampon quand le fournisseur est réglé.' },
    { id: 'billet', g: 'jour', quand: '14 h 00', titre: 'Émettre le billet QX7R2L', qui: 'MEZIANI Ilyes, Turkish Airlines', client: 'meziani',
      etat: 'Aujourd’hui', h: 'Émettre le billet de MEZIANI Ilyes', cle: '14 h 00', sous: 'dernière heure pour émettre', fiche: [['PNR', 'QX7R2L'], ['Compagnie', 'Turkish Airlines']],
      geste: 'Marquer comme émis', tampon: ['BILLET', 'ÉMIS', 'ovale'], aide: 'Posez le tampon quand le billet est émis.' },
    { id: 'tls', g: 'jour', quand: '15 h 30', titre: 'Rendez-vous visa France', qui: 'Famille HAMDI, 4 personnes, TLS', client: 'hamdi',
      etat: 'Aujourd’hui', h: 'Rendez-vous de la famille HAMDI', cle: '15 h 30', sous: 'chez TLS, pour le visa France', fiche: [['Voyageurs', '4 personnes'], ['Documents', '9 sur 12'], ['Dossier visa', 'ALG-26-118204'], ['Agent', 'Sonia']],
      geste: 'Rendez-vous honoré', tampon: ['RENDEZ-VOUS', 'VU', 'rond'], aide: 'Le passeport de Lyna n’est pas accepté : à traiter avant de partir.', alerte: true },
    { id: 'hotel', g: 'jour', quand: '18 h 00', titre: 'Annuler l’hôtel à Istanbul', qui: 'KHELIFI, sinon 180\u00a0€ de frais', client: 'khelifi',
      etat: 'Aujourd’hui', h: 'Annuler l’hôtel de KHELIFI Rayan', cle: '18 h 00', sous: `sinon ${EUR(180)} de frais`, fiche: [['Hôtel', 'Istanbul'], ['Départ prévu', 'Lundi 21 décembre']],
      geste: 'Marquer comme annulé', tampon: ['HÔTEL', 'ANNULÉ', 'coin'], aide: 'Posez le tampon quand l’hôtel confirme l’annulation.' },
    { id: 'saidi', g: 'jour', quand: 'Ce jour', titre: 'Rappeler Mme SAIDI', qui: 'Relevé de notes',
      etat: 'Aujourd’hui', h: 'Rappeler Mme SAIDI', cle: 'Appel', sous: 'pour le relevé de notes', fiche: [['Type', 'Tâche'], ['Pour', 'Amine']],
      geste: 'Marquer comme fait', tampon: ['APPEL', 'FAIT', 'hexa'], aide: 'Posez le tampon une fois l’appel passé.' },
    { id: 'caisse', g: 'jour', quand: 'Ce soir', titre: 'Fermer la caisse', qui: 'Nadia n’a pas encore fermé',
      etat: 'Aujourd’hui', h: 'Fermer la caisse', cle: DA(88700), sous: `et ${EUR(450)} encaissés aujourd’hui`, fiche: [['Karim', 'Fermée, écart 0'], ['Nadia', 'Pas encore fermée'], ['Sonia', `Écart de ${DA(-500)}`]],
      geste: 'Ouvrir la caisse', va: 'caisse', tampon: ['CAISSE', 'FERMÉE', 'rect'], aide: 'Comptez, puis fermez la caisse de chacun.' },
    { id: 'lille', g: 'suite', quand: 'Demain', titre: 'Candidature à Lille', qui: 'ZERROUKI Sarah, Master Informatique', client: 'zerrouki',
      etat: 'Demain', h: 'Candidature de ZERROUKI Sarah', cle: 'Demain', sous: 'date limite, dimanche 20 décembre', fiche: [['Université', 'Université de Lille'], ['Formation', 'Master Informatique']],
      geste: 'Marquer comme envoyée', tampon: ['CANDIDATURE', 'ENVOYÉE', 'ovale'], aide: 'Posez le tampon quand la candidature est partie.' },
    { id: 'amrani', g: 'suite', quand: '3 jours', titre: '2 documents manquants', qui: 'AMRANI Lina, visa Italie', client: 'amrani',
      etat: 'Dans 3 jours', h: '2 documents manquent à AMRANI Lina', cle: '3 jours', sous: 'avant le rendez-vous du mardi 22', fiche: [['Pour', 'Visa Italie'], ['Rendez-vous', 'Mardi 22 décembre']],
      geste: 'Documents reçus', tampon: ['DOCUMENTS', 'REÇUS', 'hexa'], aide: 'Posez le tampon quand les 2 documents sont là.' },
    { id: 'walid', g: 'suite', quand: '41 jours', titre: `Impayé de ${DA(28500)}`, qui: 'BOUDJEMAA Walid', client: 'boudjemaa',
      etat: 'Impayé depuis 41 jours', h: 'Relancer BOUDJEMAA Walid', cle: DA(28500), sous: 'reste à payer', fiche: [['Impayé depuis', '41 jours'], ['Départ', 'Vendredi 25 décembre, Bruxelles']],
      geste: 'Marquer comme relancé', tampon: ['CLIENT', 'RELANCÉ', 'rond'], aide: 'Son départ est dans 6 jours.' },
  ];
  const MOIS = [['juil.', 702000], ['août', 815500], ['sept.', 934000], ['oct.', 1102000], ['nov.', 1190500], ['déc.', 1284500]];
  const SEPT = [['lun. 21', 'Départ de KHELIFI pour Istanbul'], ['mar. 22', 'Rendez-vous visa Italie, AMRANI'], ['mer. 23', 'Payer le fournisseur Booking', EUR(310)], ['ven. 25', 'Départ de BOUDJEMAA pour Bruxelles']];

  const VOYAGEURS = [
    { nom: 'HAMDI Amel', lien: 'Cliente', exp: '09/2031' },
    { nom: 'HAMDI Samir', lien: 'Conjoint', exp: '03/2030' },
    { nom: 'HAMDI Lyna', lien: 'Fille, 12 ans', exp: '02/06/2027', refus: 'moins de 6 mois au départ' },
    { nom: 'HAMDI Adam', lien: 'Fils, 8 ans', exp: '11/2029' },
  ];
  const ETAPES = [
    { nom: 'Rendez-vous obtenu', forme: 'coin', haut: 'OBTENU LE', mil: '2 DÉC. 2026', rot: -6 },
    { nom: 'Rendez-vous', forme: 'rond', haut: 'TLS', mil: '15 h 30', rot: 5 },
    { nom: 'Biométrie', forme: 'ovale', haut: 'BIOMÉTRIE', rot: -4 },
    { nom: 'Passeports déposés', forme: 'hexa', haut: 'DÉPOSÉS', rot: 3 },
    { nom: 'Décision', forme: 'rect', haut: 'DÉCISION', rot: -5 },
    { nom: 'Passeports rendus', forme: 'arche', haut: 'RENDUS', rot: 4 },
  ];
  const MODES = [
    { id: 'da', nom: 'Espèces DA', note: 'fond compris', attendu: 47000, compte: 46500, f: DA },
    { id: 'eur', nom: 'Espèces €', attendu: 450, compte: 450, f: EUR },
    { id: 'ccp', nom: 'BaridiMob / CCP', attendu: 26000, compte: 26000, f: DA },
    { id: 'vir', nom: 'Virement', attendu: 0, compte: 0, f: DA },
  ];

  const etat = {
    ecran: '', onglet: 'voyage', item: 'fournisseur', faits: new Set(), docs: new Set(), franchies: 1,
    reste: 84000, paye: 260000, recu: null, caisseFermee: false, caissier: 'Sonia', compte: Object.fromEntries(MODES.map((m) => [m.id, m.compte])),
    moi: 'Amine', dossier: 'hamdi',
  };

  /* ---------------------------------------------------------------- Petites fabriques */
  const ICONES = {
    encaisser: '<rect x="3" y="7" width="18" height="11" rx="1.5"/><circle cx="12" cy="12.5" r="2.4"/><path d="M6.5 12.5h.01M17.5 12.5h.01"/>',
    fiche: '<path d="M12 5v15M12 5c-2-1.4-5-1.6-8-1v14.500c3-.6 6-.4 8 1.500 2-1.900 5-2.100 8-1.500V4c-3-.6-6-.4-8 1Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', page: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
    uv: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z"/>', jour: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>',
    sortir: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9"/>',
  };
  const icone = (n) => `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`;
  const sceau = (agent, taille) => G.rosace({ cle: agent, lobes: AGENTS[agent], taille, finesse: taille > 90 ? 2 : 1 });
  const rosaceDossier = (c, taille, finesse) => `<span class="p-${c.pays}" style="display:contents">${G.rosace({ cle: c.id, lobes: AGENTS[c.agent], taille, finesse: finesse || 1 })}</span>`;

  /* Un tampon : le contour existe avant, l'encre vient avec le geste. */
  const FORMES = {
    coin: (w, h) => `M12 2H${w - 12}L${w - 2} 12V${h - 12}L${w - 12} ${h - 2}H12L2 ${h - 12}V12Z`,
    rect: (w, h) => `M2 10H${w - 2}V${h - 10}H2Z`,
    ovale: (w, h) => `M2 ${h / 2}A${w / 2 - 2} ${h / 2 - 3} 0 1 1 ${w - 2} ${h / 2}A${w / 2 - 2} ${h / 2 - 3} 0 1 1 2 ${h / 2}Z`,
    rond: (w, h) => { const r = h / 2 - 1, x = w / 2, y = h / 2; return `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`; },
    hexa: (w, h) => `M22 3H${w - 22}L${w - 2} ${h / 2}L${w - 22} ${h - 3}H22L2 ${h / 2}Z`,
    arche: (w, h) => `M8 ${h - 3}V${h * 0.46}C8 ${h * 0.1} ${w * 0.3} 2 ${w / 2} 2S${w - 8} ${h * 0.1} ${w - 8} ${h * 0.46}V${h - 3}Z`,
  };
  function tampon({ forme, haut, mil, sur = '', bas = '', rot = 0, l = 130, encre = false, classe = '' }) {
    const w = 130, h = 94, cx = w / 2;
    const c = FORMES[forme](w, h);
    const dedans = `<g transform="translate(${cx} ${h / 2}) scale(${forme === 'rond' ? 0.9 : 0.925} ${0.9}) translate(${-cx} ${-h / 2})"><path class="cadre" d="${c}" stroke-width="1"/></g>`;
    const taille = !mil ? 0 : mil.length > 10 ? 17 : mil.length > 6 ? (forme === 'rond' ? 18 : 21) : 27;
    return `<svg class="tampon ${classe}" width="${l}" height="${(l * h) / w}" viewBox="0 0 ${w} ${h}" style="transform:rotate(${rot}deg)" aria-hidden="true"><g class="${encre ? 'empreinte' : ''}">
      <path class="cadre" d="${c}" stroke-width="${encre ? 2.6 : 1.2}" ${encre ? '' : 'stroke-dasharray="4 4"'}/>${encre ? dedans : ''}
      ${encre ? `<text x="${cx}" y="30" font-size="11.500" letter-spacing=".8">${haut}</text>
      <text x="${cx}" y="${bas ? 56 : 60}" font-size="${taille}">${mil}</text>${bas ? `<text x="${cx}" y="74" font-size="11.500" letter-spacing=".5">${bas}</text>` : ''}`
        : mil ? `<text x="${cx}" y="36" font-size="14" style="font-family:var(--texte);stroke-width:.2">${sur}</text><text x="${cx}" y="${h / 2 + (sur ? 15 : 8)}" font-size="${forme === 'rond' ? 19 : 22}">${mil}</text>` : ''}
    </g></svg>`;
  }
  function poser(el) {
    if (calme || !el) return;
    el.animate([{ opacity: 0, transform: `${el.style.transform} scale(1.55)` }, { opacity: 1, transform: `${el.style.transform} scale(.97)`, offset: 0.72 }, { opacity: 1, transform: el.style.transform }], { duration: 190, easing: 'cubic-bezier(.5,0,.8,.4)' });
  }

  function rubanJauge(part, l = 420, h = 30) {
    const d = G.ruban({ l, h, fils: 8, tours: 18, de: 0, a: part, amplitude: (u) => (h / 2 - 2) * Math.min(1, u * 16, (part - u) * 16 + 0.0001) });
    return `<svg class="ruban" viewBox="0 0 ${l} ${h}" height="${h}" preserveAspectRatio="none" role="img" aria-label="${Math.round(part * 100)} % payé">
      <defs><linearGradient id="gj" x1="0" x2="1"><stop offset="0" stop-color="var(--iris-a)"/><stop offset=".5" stop-color="var(--iris-b)"/><stop offset="1" stop-color="var(--iris-c)"/></linearGradient></defs>
      <path d="M${part * l} ${h / 2}H${l}" stroke="var(--rouge)" stroke-width="1.600" stroke-dasharray="5 5"/><path d="${d}" stroke="url(#gj)"/></svg>`;
  }

  function rubanMois(l = 470, h = 150) {
    const max = 1284500, n = MOIS.length;
    // amplitude exacte au centre de chaque mois, raccord lisse entre deux mois
    const amp = (u) => {
      const p = Math.max(0, Math.min(n - 1, u * n - 0.5)), i = Math.floor(p), f = p - i, s = f * f * (3 - 2 * f);
      const a = MOIS[i][1], b = MOIS[Math.min(n - 1, i + 1)][1];
      // resserré entre deux mois : chaque mois est un maillon dont la hauteur exacte est le montant
      return ((a + (b - a) * s) / max) * (h / 2 - 1) * (0.56 + 0.44 * Math.cos(Math.PI * 2 * (u * n - 0.5)));
    };
    const d = G.ruban({ l, h, fils: 16, tours: 15, amplitude: amp });
    return `<svg class="ruban annee" viewBox="0 0 ${l} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="gm" x1="0" x2="1"><stop offset="0" stop-color="var(--iris-a)"/><stop offset=".55" stop-color="var(--iris-b)"/><stop offset="1" stop-color="var(--iris-c)"/></linearGradient></defs><path d="${d}" stroke="url(#gm)"/></svg>`;
  }

  /* ---------------------------------------------------------------- Écrans */
  const SECTIONS = [['journee', 'Ma journée'], ['dossier', 'Dossiers'], ['fournisseurs', 'Fournisseurs'], ['caisse', 'Caisse'], ['devis', 'Devis'], ['journal', 'Journal'], ['parametres', 'Paramètres']];

  function talonJour(i) {
    const fait = etat.faits.has(i.id);
    return `<li><button class="talon ${fait ? 'fait' : i.g === 'retard' ? 'retard' : ''}" data-item="${i.id}" ${etat.item === i.id ? 'aria-current="true"' : ''}>
      <span class="quand">${fait ? 'Fait' : i.quand}</span><span><span class="titre">${i.titre}</span><span class="qui">${i.qui}</span></span></button></li>`;
  }

  function ecranJournee() {
    const it = JOUR.find((i) => i.id === etat.item), c = it.client && client(it.client);
    const faits = etat.faits.size, restants = JOUR.length - faits, retard = etat.faits.has('fournisseur') ? 0 : 1;
    const groupe = (g, t) => `<li class="talons-groupe">${t}</li>` + JOUR.filter((i) => i.g === g).map(talonJour).join('');
    const fait = etat.faits.has(it.id);
    const [th, tm, tf] = it.tampon;
    const t = (encre) => tampon({ forme: tf, haut: encre ? th : '', mil: encre ? tm : '', bas: encre ? `19 DÉC. ${etat.moi.toUpperCase()}` : '', rot: -5, l: 216, encre, classe: encre ? 'pose' : 'ombre-tampon' });
    return {
      motif: MOTIFS[c ? c.pays : 'agence'],
      ligne: `191226<<${etat.moi.toUpperCase()}<<${restants}<A<FAIRE<<${retard}<EN<RETARD`,
      talons: `<div class="talons-tete"><h1>Samedi 19 décembre</h1><p>${restants} choses à faire${retard ? `, <b class="rouge">1 en retard</b>` : ''}</p></div>
        <ul class="talons-liste">${groupe('retard', 'En retard')}${groupe('jour', 'Aujourd’hui')}${groupe('suite', 'Ensuite')}</ul>`,
      gauche: `<article class="vignette p-${c ? c.pays : 'agence'}">
          <span class="seau">${G.rosace({ cle: it.id, lobes: AGENTS[c ? c.agent : etat.moi], taille: 236, finesse: 3 })}</span>
          <p class="etat statut plein ${fait ? 'vert' : it.g === 'retard' || it.id === 'walid' ? 'rouge' : ''}">${fait ? 'Fait aujourd’hui' : it.etat}</p>
          <h2>${it.h}</h2>
          <div><p class="cle ${it.g === 'retard' && !fait ? 'rouge' : ''}">${it.cle}</p><p>${it.sous}</p></div>
          <dl class="fiche">${it.fiche.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
          ${c ? `<div class="actions"><button class="bouton" data-ouvrir="${c.id}">Ouvrir le dossier</button><button class="bouton" data-dire="Message WhatsApp prêt pour ${c.nom} ${c.prenom}">WhatsApp</button></div>` : ''}
          <div class="case-tampon">${t(false)}${fait ? t(true) : ''}
            <p class="${it.alerte && !fait ? 'rouge' : ''}">${fait ? `Tamponné par ${etat.moi} à 10 h 40.` : it.aide}</p>
            <div>${fait ? '<button class="lien" data-annuler>Enlever le tampon</button>' : `<button class="bouton plein grand" data-geste>${it.geste}</button>`}</div>
          </div></article>`,
      droite: `<section><table class="releve"><caption class="sr">Argent de l’agence, dinars et euros séparés</caption>
          <thead><tr><th></th><th>Dinars</th><th>Euros</th></tr></thead><tbody>
          <tr class="fort"><th scope="row">Encaissé aujourd’hui</th><td>${DA(88700)}</td><td>${EUR(450)}</td></tr>
          <tr><th scope="row">Reste à encaisser</th><td>${DA(538000)}</td><td>${EUR(1240)}</td></tr>
          <tr><th scope="row">Encaissé en décembre</th><td>${DA(1284500)}</td><td>${EUR(3120)}</td></tr>
          <tr><th scope="row">Bénéfice réel de décembre</th><td class="vert">${DA(412300)}</td><td></td></tr></tbody></table></section>
        <section><div class="section-titre"><h2>Encaissé sur 6 mois</h2><span class="second">en milliers de DA</span></div>
          <div style="margin-top:10px">${rubanMois()}</div>
          <div class="mois" style="margin-top:6px">${MOIS.map(([m, v], i) => `<span class="${i === 5 ? 'actuel' : ''}" title="${DA(v)}"><b>${nb(Math.floor(v / 1000))}${v % 1000 ? ',5' : ''}</b>${m}</span>`).join('')}</div></section>
        <section><h2 style="font-size:21px;margin-bottom:8px">7 prochains jours</h2><ul class="sept">${SEPT.map(([j, t, m]) => `<li><span>${j}</span><span>${t}</span>${m ? `<b>${m}</b>` : ''}</li>`).join('')}</ul></section>`,
    };
  }

  function talonsDossiers() {
    return `<div class="talons-tete"><div class="section-titre"><h1>Dossiers</h1><button class="lien" data-dire="Nouveau client : fenêtre non dessinée dans la maquette">Nouveau client</button></div></div>
      <ul class="talons-liste">${CLIENTS.map((c) => `<li><button class="talon dossier" data-ouvrir="${c.id}" ${etat.dossier === c.id ? 'aria-current="true"' : ''}>${rosaceDossier(c, 42)}
        <span><span class="titre">${c.nom} ${c.prenom}</span><span class="qui">${c.id === 'hamdi' ? (etat.reste ? `Reste ${DA(etat.reste)}` : 'Tout est payé') : c.sujet || `Reste ${DA(c.reste)}`}</span></span></button></li>`).join('')}</ul>`;
  }

  function ecranDossier() {
    const c = client(etat.dossier);
    if (c.id !== 'hamdi') {
      return { motif: MOTIFS[c.pays], ligne: `${c.nom}<<${c.prenom.toUpperCase()}`, talons: talonsDossiers(), onglets: false,
        gauche: `<div class="identite"><div><h1>${c.nom} ${c.prenom}</h1><p class="trajet">${c.sujet}</p></div>${rosaceDossier(c, 148, 2)}</div>${c.reste ? `<div class="argent"><div><p>Reste à payer</p><p class="cle rouge">${DA(c.reste)}</p></div></div>` : ''}<p class="second">Le dossier complet dessiné dans cette maquette est celui de HAMDI Amel.</p><div><button class="bouton plein" data-ouvrir="hamdi">Ouvrir HAMDI Amel</button></div>`, droite: '' };
    }
    const total = 344000, docs = 9 + etat.docs.size;
    const onglets = [['voyage', 'Voyage', '4 voyageurs'], ['documents', 'Documents', `<span class="${docs < 12 ? 'rouge' : ''}">${docs} sur 12</span>`], ['argent', 'Argent', etat.reste ? `<span class="rouge">reste ${nb(etat.reste / 1000)}${N}k</span>` : 'soldé']];
    const base = { motif: MOTIFS.france, talons: talonsDossiers(), onglets, ligne: `DV0042<<HAMDI<<AMEL<<BEJAIA<PARIS<<140227<280227<<RESTE<${etat.reste}<DA` };

    const argent = `<section class="argent"><div><p>Reste à payer</p><p class="cle ${etat.reste ? 'rouge' : 'vert'}">${DA(etat.reste)}</p></div>
        ${etat.reste ? '<button class="bouton plein grand encaisser" data-encaisser>Encaisser</button>' : '<span class="statut plein vert">Tout est payé</span>'}
        ${rubanJauge(etat.paye / total)}<div class="bornes"><span><b>${DA(etat.paye)}</b> payés</span><span>sur <b>${DA(total)}</b></span></div></section>`;

    if (etat.onglet === 'voyage') {
      return { ...base,
        gauche: `<header class="identite"><div>${G.perfore('DV-0042')}<h1>HAMDI Amel</h1><p class="trajet">De Béjaïa à Paris, <span class="nb">du 14 au 28 février 2027</span></p></div>${rosaceDossier(c, 178, 2)}</header>
          <dl class="fiche"><div><dt>Téléphone</dt><dd>0555 12 34 56</dd></div><div><dt>Agent</dt><dd>Sonia</dd></div></dl>
          <div class="actions"><button class="bouton" data-dire="Nouvelle procédure : fenêtre non dessinée dans la maquette">Ajouter une procédure</button><button class="bouton" data-dire="Message WhatsApp prêt pour HAMDI Amel">WhatsApp</button><button class="bouton" data-dire="Modifier : fenêtre non dessinée dans la maquette">Modifier</button></div>
          <section><div class="section-titre"><h2>4 voyageurs</h2><span class="second">Passeport valable jusqu’au</span></div><ul style="margin-top:8px">
            ${VOYAGEURS.map((v) => `<li class="voyageur ${v.refus ? 'refuse' : ''}"><span class="p-france" style="display:contents">${G.rosace({ cle: v.nom, lobes: 6, taille: 38 })}</span><span><b>${v.nom}</b><small>${v.lien}</small></span><span class="fin ${v.refus ? 'rouge' : ''}">${v.exp}</span>${v.refus ? `<span class="motif">Non accepté, ${v.refus}</span>` : ''}</li>`).join('')}</ul></section>`,
        droite: `${argent}<hr class="filet">
          <section><div class="section-titre"><h2>Visa France</h2><span>TLS, dossier <b class="nb">ALG-26-118204</b></span></div>
            <ol class="visa p-france" style="margin-top:12px;--encre-tampon:var(--pays-a)">${ETAPES.map(etapeVisa).join('')}</ol></section><hr class="filet">
          ${manquants(docs)}` };
    }
    if (etat.onglet === 'documents') {
      return { ...base,
        gauche: `<header><h1 class="titre-page">${docs} documents sur 12</h1><p class="second" style="margin-top:6px">HAMDI Amel, visa France. Cochez à la réception.</p></header>${rubanJauge(docs / 12)}${manquants(docs, true)}`,
        droite: `<div class="section-titre"><h2>Pièces jointes</h2><button class="lien" data-dire="Choisir un fichier : non relié dans la maquette">Ajouter un fichier</button></div><ul>
          ${[['Réservation-hotel.pdf', '312 Ko'], ['Assurance-famille.pdf', '188 Ko'], ['Passeport-Lyna.jpg', '1,4 Mo']].map(([n, p]) => `<li class="piece">${icone('page')}<b>${n}</b><span class="second nb">${p}</span><button class="lien" data-dire="${n} : ouverture non reliée dans la maquette">Ouvrir</button></li>`).join('')}</ul>` };
    }
    return { ...base,
      gauche: `${argent}<hr class="filet"><section><h2 style="font-size:21px;margin-bottom:10px">Procédures</h2><table class="table"><thead><tr><th>Procédure</th><th>Prix client</th></tr></thead><tbody>
        <tr><td><b>Visa France famille</b></td><td><b>${DA(96000)}</b></td></tr>
        <tr><td><b>Billets Alger-Paris, 4 personnes</b><small>Air Algérie ${DA(221000)}, marge ${DA(27000)}</small></td><td><b>${DA(248000)}</b></td></tr>
        <tr><td>Total</td><td><b>${DA(total)}</b></td></tr></tbody></table></section>`,
      droite: `<section><h2 style="font-size:21px;margin-bottom:10px">Reçus</h2><table class="table"><thead><tr><th>Reçu</th><th>Mode</th><th>Montant</th></tr></thead><tbody>
        ${etat.recu ? `<tr><td><b>${etat.recu.num}</b><small>19 décembre</small></td><td>${etat.recu.mode}</td><td><b>${DA(etat.recu.montant)}</b></td></tr>` : ''}
        <tr><td><b>R-2026-0334</b><small>10 décembre</small></td><td>BaridiMob</td><td><b>${DA(160000)}</b></td></tr>
        <tr class="annule"><td><s>R-2026-0321</s><small>Annulé, erreur de montant</small></td><td></td><td><s>${DA(60000)}</s></td></tr>
        <tr><td><b>R-2026-0318</b><small>2 décembre</small></td><td>Espèces</td><td><b>${DA(100000)}</b></td></tr></tbody></table></section>` };
  }
  function etapeVisa(e, i) {
    const fait = i < etat.franchies, jour = i === etat.franchies;
    const dernier = i === 0 ? '' : `SONIA`;
    if (fait) return `<li class="etape"><div class="place">${tampon({ ...e, mil: i === 0 ? '2 DÉC. 2026' : e.forme === 'rond' ? '19 DÉC.' : '19 DÉC. 2026', bas: i === 0 ? 'RDV TLS' : dernier, encre: true, classe: i === etat.franchies - 1 ? 'dernier' : '' })}</div><span>${e.nom}</span></li>`;
    if (jour) return `<li class="etape jour"><button class="geste" data-etape title="Poser le tampon"><span class="place">${tampon({ ...e, rot: 0, sur: i === 1 ? 'Aujourd’hui' : '', mil: i === 1 ? '15 h 30' : 'À faire', encre: false })}</span><b>${e.nom}</b><span class="lien">Tamponner</span></button></li>`;
    return `<li class="etape a-venir"><div class="place">${tampon({ ...e, rot: 0, mil: '' })}</div><span>${e.nom}</span></li>`;
  }
  function manquants(docs, seul) {
    return `<section class="manque"><div class="section-titre"><h2>${docs === 12 ? 'Dossier complet' : `${12 - docs} document${12 - docs > 1 ? 's' : ''} à recevoir`}</h2>${seul ? '' : `<span class="second">${docs} sur 12</span>`}</div><ul style="margin-top:4px">
      ${['Relevé bancaire de Samir', 'Attestation de travail', 'Photo de Lyna'].map((d, i) => `<li><label><input type="checkbox" data-doc="${i}" ${etat.docs.has(i) ? 'checked' : ''}><span>${d}</span></label></li>`).join('')}</ul></section>`;
  }

  function ecranCaisse() {
    const q = etat.caissier;
    const talon = (n, t, cl) => `<li><button class="talon agent p-agence" data-caissier="${n}" ${q === n ? 'aria-current="true"' : ''}>${sceau(n, 44)}<span><span class="titre">${n}</span><span class="qui ${cl || ''}">${t}</span></span></button></li>`;
    const talons = `<div class="talons-tete"><h1>Caisse du jour</h1><p>Samedi 19 décembre</p></div><ul class="talons-liste">
      ${talon('Sonia', `<span id="etatSonia"></span>`, etat.caisseFermee ? 'vert' : '')}${talon('Nadia', 'Pas encore fermée')}${talon('Karim', 'Fermée, écart 0', 'vert')}</ul>`;
    const base = { motif: MOTIFS.agence, talons, ligne: `CAISSE<<${q.toUpperCase()}<<191226<<FOND<10000<DA` };
    if (q !== 'Sonia') return { ...base, gauche: `<h1 class="titre-page">Caisse de ${q}</h1><p>${q === 'Karim' ? 'Fermée, écart 0.' : 'Pas encore fermée.'}</p><p class="second">Le détail dessiné dans cette maquette est celui de Sonia.</p><div><button class="bouton" data-caissier="Sonia">Voir la caisse de Sonia</button></div>`,
      droite: q === 'Karim' ? `<div class="p-agence" style="margin:auto">${tampon({ forme: 'rect', haut: 'CAISSE', mil: 'FERMÉE', bas: 'KARIM, ÉCART 0', rot: -5, l: 230, encre: true })}</div>` : '' };
    return { ...base,
      gauche: `<header class="section-titre"><h1 class="titre-page">Caisse de Sonia</h1><span>Fond de caisse <b class="nb">${DA(10000)}</b></span></header>
        <table class="table"><thead><tr><th>Mode</th><th>Attendu</th><th>Compté</th><th>Écart</th></tr></thead><tbody>
        ${MODES.map((m) => `<tr data-mode="${m.id}"><td><b>${m.nom}</b>${m.note ? `<small>${m.note}</small>` : ''}</td><td>${m.f(m.attendu)}</td>
          <td><input class="compte" inputmode="numeric" aria-label="${m.nom}, compté" value="${m.f(etat.compte[m.id])}" ${etat.caisseFermee ? 'disabled' : ''}></td><td class="ecart"></td></tr>`).join('')}</tbody></table>
        <section id="raccord"></section>`,
      droite: `<section><h2 style="font-size:21px;margin-bottom:8px">Mouvements du jour</h2><ul class="mvt">
          <li><span><b>4 versements</b></span></li>
          <li><span><b>1 retrait</b><small>Sonia, transport</small></span><span class="m">${DA(-1500)}</span></li>
          <li><span><b>1 dépense</b><small>Encre imprimante</small></span><span class="m">${DA(-3200)}</span></li></ul></section>
        <label class="champ" id="raison"><span>Raison de l’écart</span><textarea placeholder="Par exemple : monnaie rendue en trop" ${etat.caisseFermee ? 'disabled' : ''}></textarea></label>
        <div class="case-tampon p-agence">${tampon({ forme: 'rect', rot: -5, l: 216, classe: 'ombre-tampon' })}${etat.caisseFermee ? tampon({ forme: 'rect', haut: 'CAISSE', mil: 'FERMÉE', bas: '19 DÉC. SONIA', rot: -5, l: 216, encre: true, classe: 'pose' }) : ''}
          <p>${etat.caisseFermee ? 'Caisse fermée à 10 h 40. Seul Amine peut la rouvrir.' : 'Une fois tamponnée, la caisse du jour ne se modifie plus.'}</p>
          <div>${etat.caisseFermee ? '<button class="lien" data-rouvrir>Rouvrir la caisse</button>' : '<button class="bouton plein grand" data-fermer>Fermer la caisse</button>'}</div></div>`,
      apres: majCaisse };
  }
  const ecart = (id) => etat.compte[id] - MODES.find((m) => m.id === id).attendu;
  /* Le raccord : la moitié « attendu » et la moitié « compté » d'un même ruban.
     Elles ne se rejoignent que si la caisse est juste (repérage recto verso). */
  function majCaisse() {
    MODES.forEach((m) => {
      const tr = $(`[data-mode="${m.id}"]`), e = ecart(m.id);
      $('.ecart', tr).innerHTML = e ? `<b class="rouge">${m.f(e)}</b>` : '0';
      $('.compte', tr).classList.toggle('faux', !!e);
    });
    const faux = MODES.filter((m) => ecart(m.id));
    const l = 470, h = 126, total = faux.length ? ecart(faux[0].id) : 0;
    const dec = total ? Math.sign(total) * Math.min(26, 15 + Math.abs(total) / 700) * -1 : 0;
    const amplitude = (u) => 38 * Math.min(1, u * 12, (1 - u) * 12);
    const moitie = (de, a, decalage) => G.ruban({ l, h: 112, fils: 16, tours: 10, de, a, decalage, amplitude });
    $('#raccord').innerHTML = `<p class="verdict ${faux.length ? 'rouge' : 'vert'}">${faux.length ? faux.map((m) => `${ecart(m.id) < 0 ? 'Il manque' : 'Il y a en trop'} ${m.f(Math.abs(ecart(m.id)))}`).join('<br>') : 'La caisse est juste'}</p>
      <svg class="ruban raccord" style="margin-top:16px" viewBox="0 0 ${l} ${h - 6}" aria-hidden="true">
        <path d="${moitie(0, 0.498, 0)}" stroke="var(--iris-b)"/><path d="${moitie(0.502, 1, dec)}" stroke="${faux.length ? 'var(--rouge)' : 'var(--iris-c)'}"/>
        <path d="M${l / 2} 0V116" stroke="var(--trait-fort)" stroke-dasharray="3 3"/></svg><p class="bornes"><span>Attendu</span><span>Compté</span></p>`;
    $('#etatSonia').textContent = `${etat.caisseFermee ? 'Fermée' : 'À fermer'}, écart ${faux.length ? faux.map((m) => m.f(ecart(m.id))).join(' et ') : '0'}`;
    $('#raison').style.display = faux.length ? '' : 'none';
  }

  function ecranAutre(nom) {
    return { motif: 3, ligne: nom.toUpperCase().replace(/[^A-Z]/g, '<'), talons: `<div class="talons-tete"><h1>${nom}</h1></div>`, gauche: `<h1 class="titre-page">${nom}</h1><p>Cette page n’est pas dessinée dans la maquette. Elle suivra la même structure : la liste à gauche, le document ouvert à droite.</p>`, droite: '' };
  }

  /* ---------------------------------------------------------------- Rendu */
  function rendre(mouvement) {
    const nomSection = Object.fromEntries(SECTIONS)[etat.ecran];
    const e = etat.ecran === 'journee' ? ecranJournee() : etat.ecran === 'dossier' ? ecranDossier() : etat.ecran === 'caisse' ? ecranCaisse() : ecranAutre(nomSection);
    const defil = $('.talons-liste') && $('.talons-liste').scrollTop, meme = $('#corps').dataset.ecran === etat.ecran;
    const restants = JOUR.length - etat.faits.size;
    $('#sections').innerHTML = SECTIONS.map(([id, n]) => `<button data-aller="${id}" ${id === etat.ecran ? 'aria-current="page"' : ''}>${n}</button>`).join('');
    $('#poste').innerHTML = `<time datetime="2026-12-19T10:40">sam. 19 déc., 10 h 40</time><button id="theme" title="${sombre() ? 'Mode clair' : 'Mode sombre'}" aria-label="${sombre() ? 'Mode clair' : 'Mode sombre'}">${icone(sombre() ? 'jour' : 'uv')}</button><button data-aller="connexion" title="Changer de personne">${sceau(etat.moi, 34)}<span>${etat.moi}</span></button>`;
    etat.ligne = e.ligne; remplirLigne();
    $('#ligne').dataset.texte = e.ligne;
    $('#corps').dataset.ecran = etat.ecran;
    $('#corps').innerHTML = `<aside class="talons">${e.talons}</aside>
      <section class="livret" ${e.onglets ? '' : ''}><svg class="fond" aria-hidden="true"></svg><div class="page page-g">${e.gauche}</div><div class="page page-d">${e.droite}</div></section>
      ${e.onglets ? `<div class="onglets" role="tablist" aria-orientation="vertical" aria-label="Pages du dossier">${e.onglets.map(([id, n, s]) => `<button role="tab" data-onglet="${id}" aria-selected="${id === etat.onglet}">${n}<span>${s}</span></button>`).join('')}</div>` : ''}`;
    if (meme && defil) $('.talons-liste').scrollTop = defil;
    etat.motif = e.motif; peindreFond();
    if (e.apres) e.apres();
    if (calme || !mouvement) return;
    if (mouvement === 'ouvrir') {
      // le seul moment orchestré : le livret s'ouvre sur sa couture
      $('.page-d').animate([{ transform: 'rotateY(-62deg)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.75,.25,1)' });
    } else if (mouvement === 'page') {
      $$('.page').forEach((p) => p.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 150 }));
    } else if (mouvement === 'tampon') poser($('.tampon.pose') || $('.tampon.dernier'));
  }
  const sombre = () => document.documentElement.dataset.theme === 'dark';
  function peindreFond() {
    const c = $('.livret > .fond');
    if (c) G.fond(c, { motif: etat.motif });
  }

  /* ---------------------------------------------------------------- Notification */
  // la ligne de lecture est remplie au signe près, jamais coupée au milieu d'un caractère
  function remplirLigne() {
    const z = $('#ligne'); z.textContent = '<'.repeat(20);
    const r = document.createRange(); r.selectNodeContents(z);
    const n = Math.floor((z.clientWidth - 40) / (r.getBoundingClientRect().width / 20));
    let t = etat.ligne;
    while (t.length > n && t.includes('<<')) t = t.slice(0, t.lastIndexOf('<<')); // on retire un champ entier, jamais un bout
    z.textContent = t.slice(0, n).padEnd(n, '<');
  }
  let minuteur;
  function dire(texte, annuler) {
    const n = $('#notif');
    n.innerHTML = `<span>${texte}</span>${annuler ? '<button>Annuler</button>' : ''}`;
    n.hidden = false;
    if (annuler) $('button', n).onclick = () => { n.hidden = true; annuler(); };
    if (!calme) n.animate([{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 160, easing: 'ease-out' });
    clearTimeout(minuteur); minuteur = setTimeout(() => { n.hidden = true; }, 5000);
  }

  /* ---------------------------------------------------------------- Palette */
  const VERBES = [['encaisser', 'Encaisser'], ['ouvrir', 'Ouvrir la fiche'], ['nouvelle', 'Nouvelle procédure'], ['whatsapp', 'WhatsApp']];
  const plat = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let choix = 0, resultats = [], avant = null;

  function lire(q) {
    const mots = plat(q).split(/\s+/).filter(Boolean);
    let verbe = null;
    if (mots[0] && mots[0].length >= 2) verbe = VERBES.find(([v]) => v.startsWith(mots[0]));
    const cherche = (verbe ? mots.slice(1) : mots).join(' ');
    const clients = CLIENTS.filter((c) => !cherche || plat(`${c.nom} ${c.prenom}`).startsWith(cherche) || plat(c.prenom).startsWith(cherche) || (c.id === 'meziani' && 'qx7r2l'.startsWith(cherche)) || (c.id === 'hamdi' && ['dv-0042', '0555123456'].some((r) => r.startsWith(cherche.replace(/(\d) (?=\d)/g, '$1')))));
    const r = [];
    const reste = (c) => (c.id === 'hamdi' ? etat.reste : c.reste);
    const ligne = (c, v) => ({ c, verbe: v, montant: reste(c) });
    if (mots.length === 0) {
      SECTIONS.slice(0, 4).forEach(([id, n]) => r.push({ aller: id, titre: n }));
      r.push(ligne(client('hamdi'), 'Encaisser'));
    } else if (verbe) {
      const vus = clients.filter((c) => verbe[0] !== 'encaisser' || reste(c));
      vus.slice(0, 4).forEach((c) => r.push(ligne(c, verbe[1])));
      if (cherche && vus[0]) VERBES.slice(1, 3).filter((v) => v !== verbe).forEach((v) => r.push({ c: vus[0], verbe: v[1], simple: true }));
    } else {
      clients.slice(0, 5).forEach((c) => r.push(ligne(c, 'Ouvrir la fiche')));
      SECTIONS.filter(([, n]) => plat(n).split(' ').some((m) => m.startsWith(cherche))).forEach(([id, n]) => r.push({ aller: id, titre: n }));
    }
    return { r, verbe, cherche, combien: clients.length };
  }
  function surligner(nom, cherche) {
    const i = cherche ? plat(nom).indexOf(cherche) : -1;
    return i < 0 ? nom : `${nom.slice(0, i)}<mark>${nom.slice(i, i + cherche.length)}</mark>${nom.slice(i + cherche.length)}`;
  }
  function peindrePalette() {
    const q = $('#saisie').value, l = lire(q);
    resultats = l.r; choix = Math.min(choix, Math.max(0, resultats.length - 1));
    const n = resultats.filter((r) => r.c && !r.simple).length;
    $('#lu').innerHTML = !q.trim() ? '<span>Tapez une action, un nom, un téléphone, un PNR ou un numéro de dossier.</span>'
      : `${l.verbe ? `<p><span>Action</span> <b>${l.verbe[1]}</b></p>` : ''}${l.cherche ? `<p><span>Client</span> <b>${l.cherche.toUpperCase()}</b></p>` : ''}<p><span>${n === 0 ? 'Aucun client trouvé' : `${n} client${n > 1 ? 's' : ''} trouvé${n > 1 ? 's' : ''}`}</span></p>`;
    $('#res').innerHTML = resultats.length ? resultats.map((r, i) => {
      const sel = `role="option" id="res${i}" data-res="${i}" aria-selected="${i === choix}"`;
      if (r.aller) return `<li class="resultat" ${sel}>${icone('fiche')}<span><strong>${r.titre}</strong></span><span class="second">Aller à la page</span></li>`;
      const nom = surligner(`${r.c.nom} ${r.c.prenom}`, l.cherche);
      if (r.simple) return `<li class="resultat" ${sel}>${icone(r.verbe === 'Ouvrir la fiche' ? 'fiche' : 'plus')}<span><strong>${r.verbe}</strong> <span class="second">${r.c.nom} ${r.c.prenom}</span></span></li>`;
      return `<li class="resultat" ${sel}>${rosaceDossier(r.c, 46)}<span><strong>${r.verbe} ${nom}</strong></span>${r.montant ? `<span class="reste"><small class="second">reste</small>${DA(r.montant)}</span>` : ''}</li>`;
    }).join('') : '<li class="vide">Rien ne correspond. Vérifiez l’orthographe ou tapez moins de lettres.</li>';
    $('#saisie').setAttribute('aria-activedescendant', `res${choix}`);
  }
  function ouvrirPalette(q = '') {
    avant = document.activeElement; choix = 0;
    $('#voile').innerHTML = `<div class="palette" role="dialog" aria-modal="true" aria-label="Chercher ou commander">
      <div class="palette-saisie"><input id="saisie" role="combobox" aria-expanded="true" aria-controls="res" aria-label="Commande" placeholder="Une action, un nom, un PNR" autocomplete="off" spellcheck="false"><kbd>Échap</kbd></div>
      <div class="palette-lu" id="lu"></div><ul id="res" role="listbox"></ul></div>`;
    $('#voile').hidden = false;
    const s = $('#saisie'); s.value = q; s.focus();
    s.oninput = () => { choix = 0; peindrePalette(); };
    peindrePalette();
    if (!calme) $('.palette').animate([{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }
  function fermerVoile() { $('#voile').hidden = true; $('#voile').innerHTML = ''; if (avant && avant.isConnected) avant.focus(); }
  function lancer(r) {
    if (!r) return;
    fermerVoile();
    if (r.aller) return aller(r.aller);
    if (r.verbe === 'WhatsApp') return dire(`Message WhatsApp prêt pour ${r.c.nom} ${r.c.prenom}`);
    etat.dossier = r.c.id; etat.onglet = 'voyage'; aller('dossier');
    if (r.verbe === 'Encaisser') setTimeout(() => ouvrirEncaisser(r.c, r.montant), 0);
    if (r.verbe === 'Nouvelle procédure') dire('Nouvelle procédure : fenêtre non dessinée dans la maquette');
  }

  /* ---------------------------------------------------------------- Fenêtre Encaisser */
  function ouvrirEncaisser(c = client('hamdi'), montant = etat.reste) {
    avant = document.activeElement;
    $('#voile').innerHTML = `<form class="fenetre" role="dialog" aria-modal="true" aria-labelledby="tf"><h2 id="tf">Encaisser ${c.nom} ${c.prenom}</h2>
      <label class="champ montant"><span>Montant en dinars</span><input id="montant" inputmode="numeric" value="${nb(montant)}"></label>
      <fieldset class="modes"><legend>Mode</legend>${['Espèces', 'BaridiMob', 'CCP', 'Virement'].map((m, i) => `<label><input type="radio" name="mode" value="${m}" ${i ? '' : 'checked'}><span>${m}</span></label>`).join('')}</fieldset>
      <p id="apres" aria-live="polite"></p>
      <div class="actions" style="justify-content:flex-end"><button type="button" class="bouton" data-fermer-voile>Annuler</button><button class="bouton plein grand">Encaisser</button></div></form>`;
    $('#voile').hidden = false;
    const ch = $('#montant'), f = $('.fenetre');
    const lu = () => Number(ch.value.replace(/\D/g, ''));
    const maj = () => { const v = lu(); if (ch.value) ch.value = nb(v); const s = montant - v; $('#apres').innerHTML = v > montant ? `<b class="rouge">C’est ${DA(v - montant)} de trop.</b>` : s ? `Après ce versement, il restera <b>${DA(s)}</b>.` : '<b class="vert">Après ce versement, tout est payé.</b>'; };
    ch.oninput = maj; maj(); ch.focus(); ch.select();
    if (!calme) f.animate([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 150, easing: 'ease-out' });
    f.onsubmit = (ev) => {
      ev.preventDefault();
      const v = lu(); if (!v || v > montant) { ch.focus(); return; }
      const mode = f.mode.value; fermerVoile();
      if (c.id === 'hamdi') { etat.reste -= v; etat.paye += v; etat.recu = { num: 'R-2026-0335', mode, montant: v }; } else c.reste -= v;
      rendre('page'); dire(`${DA(v)} encaissés, ${mode}. Reste ${DA(montant - v)}.`);
    };
  }

  /* ---------------------------------------------------------------- Connexion */
  let cx = null;
  function ecranConnexion() {
    $('#app').hidden = true; const z = $('#connexion'); z.hidden = false;
    z.innerHTML = `<svg class="medaillon" viewBox="-1050 -1050 2100 2100" aria-hidden="true"></svg><div class="sceau"><img src="logo.png" alt="Deniz Voyages"></div>
      <div class="volet"><div><h1>Qui prend le poste ?</h1><p>Samedi 19 décembre, 10 h 40</p></div>
        <div class="personnes p-agence">${Object.keys(AGENTS).map((a) => `<button data-personne="${a}" aria-pressed="${a === etat.moi}">${G.rosace({ cle: a, lobes: AGENTS[a], taille: 104, finesse: 2 })}${a}</button>`).join('')}</div>
        <div class="pin"><label for="code">Code de <b id="qui">${etat.moi}</b></label><div class="pin-cases"><input id="code" type="password" inputmode="numeric" maxlength="4" autocomplete="off"><i></i><i></i><i></i><i></i></div></div>
        <p class="pied"><span>Maquette : tout code convient</span><button class="lien" id="theme">${sombre() ? 'Mode clair' : 'Mode sombre'}</button></p></div>`;
    const svg = $('.medaillon', z), ecarts = [0.16, -0.22, 0.3, -0.38];
    svg.innerHTML = `<defs><linearGradient id="gmed" gradientUnits="userSpaceOnUse" x1="-900" y1="-900" x2="900" y2="600"><stop offset="0" stop-color="#ff9ccb"/><stop offset=".35" stop-color="#a9b4ff"/><stop offset=".7" stop-color="#7ff0d2"/><stop offset="1" stop-color="#f3d27a"/></linearGradient></defs>${'<path fill="none" stroke="url(#gmed)" stroke-width="1.5"/>'.repeat(4)}`;
    const anneaux = $$('path', svg);
    cx = { lobes: AGENTS[etat.moi], trace: null, rot: [...ecarts], ecl: [0.55, 0.55, 0.55, 0.55] };
    const peindre = () => {
      const g = $('.sceau', z).getBoundingClientRect(), R = Math.max(g.width, g.height) * 0.56;
      svg.style.cssText = `left:${g.left + g.width / 2 - R}px;top:${g.top + g.height / 2 - R}px;width:${2 * R}px;height:${2 * R}px`;
      if (cx.trace !== cx.lobes) { G.medaillon(cx.lobes).forEach((d, i) => anneaux[i].setAttribute('d', d)); cx.trace = cx.lobes; }
      anneaux.forEach((p, i) => { p.setAttribute('transform', `rotate(${(cx.rot[i] * 57.2958).toFixed(2)})`); p.setAttribute('opacity', cx.ecl[i].toFixed(2)); });
    };
    cx.peindre = peindre;    let raf = 0;
    // une seule animation à la fois, toujours interrompue par le geste suivant
    const animer = (but, duree, fin) => {
      cancelAnimationFrame(raf);
      const d = { lobes: cx.lobes, rot: [...cx.rot], ecl: [...cx.ecl] }, t0 = performance.now();
      const pas = (t) => {
        const k = calme ? 1 : Math.min(1, (t - t0) / duree), e = 1 - Math.pow(1 - k, 3);
        cx.lobes = d.lobes + (but.lobes - d.lobes) * e;
        cx.rot = d.rot.map((v, i) => v + (but.rot[i] - v) * e); cx.ecl = d.ecl.map((v, i) => v + (but.ecl[i] - v) * e);
        peindre(); if (k < 1) raf = requestAnimationFrame(pas); else if (fin) fin();
      };
      raf = requestAnimationFrame(pas);
    };
    const but = (n) => ({ lobes: AGENTS[etat.moi], rot: ecarts.map((v, i) => (i < n ? 0 : v)), ecl: ecarts.map((_, i) => (i < n ? 1 : 0.55)) });
    const code = $('#code');
    const maj = () => { code.value = code.value.replace(/\D/g, ''); const n = code.value.length; $$('.pin-cases i').forEach((c, i) => { c.className = i < n ? 'ok' : i === n ? 'la' : ''; }); return n; };
    maj(); peindre(); code.focus();
    code.oninput = () => {
      const n = maj(); animer(but(n), 180);
      if (n < 4) return;
      // l'entrée ne dépend jamais de la fin d'une animation : minuterie simple
      code.disabled = true;
      const entrer = () => { location.hash = 'journee'; };
      if (calme) return entrer();
      setTimeout(() => $('.volet') && $('.volet').animate([{ transform: 'none' }, { transform: 'rotateY(-88deg)' }], { duration: 260, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'forwards' }), 200);
      setTimeout(entrer, 450);
    };
    $$('[data-personne]', z).forEach((b) => { b.onclick = () => {
      etat.moi = b.dataset.personne; $$('[data-personne]', z).forEach((x) => x.setAttribute('aria-pressed', x === b));
      $('#qui').textContent = etat.moi; code.value = ''; maj(); code.focus(); animer(but(0), 380);
    }; });
  }

  /* ---------------------------------------------------------------- Navigation et gestes */
  const aller = (id) => { if (location.hash === `#${id}`) router(); else location.hash = id; };
  function router() {
    const h = location.hash.slice(1) || 'journee';
    if (!$('#voile').hidden) fermerVoile();
    if (h === 'connexion') return ecranConnexion();
    $('#connexion').hidden = true; $('#connexion').innerHTML = ''; cx = null; $('#app').hidden = false;
    const [ecran, sous] = h.split('-');
    const vient = etat.ecran;
    if (ecran === 'commande') { etat.ecran = 'journee'; rendre(); return ouvrirPalette('encaisser ham'); }
    if (ecran === 'encaisser') { etat.ecran = 'dossier'; rendre(); return ouvrirEncaisser(); }
    etat.ecran = SECTIONS.some(([s]) => s === ecran) ? ecran : 'journee';
    if (ecran === 'dossier' && sous) etat.onglet = sous;
    rendre(vient !== etat.ecran ? 'ouvrir' : 'page');
  }

  document.addEventListener('click', (ev) => {
    const t = (s) => ev.target.closest(s);
    let b;
    if (ev.target.id === 'voile' || t('[data-fermer-voile]')) return fermerVoile();
    if ((b = t('[data-res]'))) return lancer(resultats[b.dataset.res]);
    if (t('#chercher')) return ouvrirPalette();
    if ((b = t('#ligne'))) { if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.texte.replace(/</g, ' ')).catch(() => {}); return dire('Référence copiée'); }
    if (t('#theme')) {
      if (sombre()) delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = 'dark';
      return cx ? ecranConnexion() : rendre();
    }
    if ((b = t('[data-aller]'))) return aller(b.dataset.aller);
    if ((b = t('[data-item]'))) { etat.item = b.dataset.item; rendre('page'); $(`[data-item="${etat.item}"]`).focus({ preventScroll: true }); return; }
    if ((b = t('[data-ouvrir]'))) { const id = b.dataset.ouvrir; const neuf = etat.dossier !== id; etat.dossier = id; etat.onglet = 'voyage'; if (etat.ecran === 'dossier') rendre(neuf ? 'ouvrir' : ''); else aller('dossier'); return; }
    if ((b = t('[data-onglet]'))) { etat.onglet = b.dataset.onglet; rendre('page'); $(`[data-onglet="${etat.onglet}"]`).focus(); return; }
    if ((b = t('[data-caissier]'))) { etat.caissier = b.dataset.caissier; return rendre('page'); }
    if (t('[data-encaisser]')) return ouvrirEncaisser();
    if (t('[data-geste]')) {
      const it = JOUR.find((i) => i.id === etat.item);
      if (it.va) return aller(it.va);
      etat.faits.add(it.id); rendre('tampon');
      return dire(`${it.titre} : ${it.tampon[1].toLowerCase()}`, () => { etat.faits.delete(it.id); rendre(); });
    }
    if (t('[data-annuler]')) { etat.faits.delete(etat.item); return rendre(); }
    if (t('[data-etape]')) { const e = ETAPES[etat.franchies]; etat.franchies++; rendre('tampon'); return dire(`${e.nom} : tamponné`, () => { etat.franchies--; rendre(); }); }
    if (t('[data-fermer]')) { etat.caisseFermee = true; rendre('tampon'); return dire('Caisse de Sonia fermée'); }
    if (t('[data-rouvrir]')) { etat.caisseFermee = false; return rendre(); }
    if ((b = t('[data-dire]'))) return dire(b.dataset.dire);
  });
  document.addEventListener('change', (ev) => {
    const d = ev.target.closest('[data-doc]');
    if (d) { const i = Number(d.dataset.doc); d.checked ? etat.docs.add(i) : etat.docs.delete(i); rendre(); $(`[data-doc="${i}"]`).focus(); }
    const c = ev.target.closest('.compte');
    if (c) { const m = MODES.find((x) => x.id === c.closest('tr').dataset.mode); c.value = m.f(etat.compte[m.id]); }
  });
  document.addEventListener('input', (ev) => {
    const c = ev.target.closest('.compte');
    if (c) { etat.compte[c.closest('tr').dataset.mode] = Number(c.value.replace(/\D/g, '')); majCaisse(); }
  });
  document.addEventListener('focusin', (ev) => { if (ev.target.matches('.compte')) ev.target.select(); });
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); if ($('#app').hidden) return; return $('.palette') ? fermerVoile() : ($('#voile').hidden || fermerVoile(), ouvrirPalette()); }
    if (!$('#voile').hidden) {
      if (ev.key === 'Escape') { ev.preventDefault(); return fermerVoile(); }
      if ($('.palette')) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); choix = (choix + (ev.key === 'ArrowDown' ? 1 : -1) + resultats.length) % resultats.length; return peindrePalette(); }
        if (ev.key === 'Enter') { ev.preventDefault(); return lancer(resultats[choix]); }
        if (ev.key === 'Tab') { ev.preventDefault(); }
      } else if (ev.key === 'Tab') {
        const f = $$('input, button', $('.fenetre')), i = f.indexOf(document.activeElement);
        if (ev.shiftKey && i <= 0) { ev.preventDefault(); f[f.length - 1].focus(); } else if (!ev.shiftKey && i === f.length - 1) { ev.preventDefault(); f[0].focus(); }
      }
      return;
    }
    const li = ev.target.closest && ev.target.closest('.talon, [role="tab"]');
    if (li && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
      ev.preventDefault();
      const tous = $$(li.matches('.talon') ? '.talon' : '[role="tab"]'), suivant = tous[tous.indexOf(li) + (ev.key === 'ArrowDown' ? 1 : -1)];
      if (suivant) suivant.focus();
    }
  });
  addEventListener('resize', () => { if (!$('#app').hidden) { peindreFond(); remplirLigne(); } if (cx) cx.peindre(); });
  addEventListener('hashchange', router);
  // les polices d'abord : la zone de lecture se mesure au signe près
  Promise.all(['17px "Azeret Mono"', '15px "Radio Canada"', '30px "Deniz Gravure"'].map((f) => document.fonts.load(f))).then(router, router);
})();
