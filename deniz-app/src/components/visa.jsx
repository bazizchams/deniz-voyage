// Composants du design « Visa » : rosaces, tampons, rubans, talons et double page.
// Règles d'emploi : docs/v2/SOCLE-VISA.md et apercu/v2/visa/DIRECTION.md.
import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { traceRosace, traceFond, traceJauge, traceMaillons, traceRaccord, pointsPerfores, lobesDe, paysDe, motifDe } from '../lib/guilloche.js';
import { reducedMotion } from '../lib/motion.jsx';
import { useData, useLigne } from '../lib/store.jsx';

/* ---------------------------------------------------------------- Rosaces */
// cle : ce qui rend le dessin unique (id du client, id du compte). pays : 'france', 'italie'… voir paysDe().
export const Rosace = memo(function Rosace({ cle, lobes = 6, pays = 'agence', taille = 42, finesse = 1 }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`rosace p-${pays}`} width={taille} height={taille} viewBox="-1.02 -1.02 2.04 2.04" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--pays-a)" /><stop offset="1" stopColor="var(--pays-b)" /></linearGradient></defs>
      <path d={traceRosace(cle, lobes, finesse)} fill="none" stroke={`url(#${id})`} strokeWidth={[0.045, 0.013, 0.0052][finesse - 1]} />
    </svg>
  );
});

// Sceau d'un compte : sa rosace personnelle. Toujours à côté du nom.
export function Sceau({ userId, taille = 42 }) {
  const { data } = useData();
  return <Rosace cle={userId || 'agence'} lobes={lobesDe(data?.users, userId)} taille={taille} finesse={taille > 90 ? 2 : 1} />;
}

// Destination d'un client : celle de sa procédure en cours la plus récente, sinon le pays visé.
export function paysClient(data, client) {
  const procs = (data?.procedures || []).filter((p) => p.clientId === client?.id);
  const p = procs.filter((x) => !['Annulé', 'Terminé', 'Refusé'].includes(x.statut)).pop() || procs[procs.length - 1];
  return paysDe(p?.destination, p?.nom, client?.paysVise);
}
export function RosaceClient({ client, pays, taille = 42, finesse = 1 }) {
  const { data } = useData();
  return <Rosace cle={client?.id || '?'} lobes={lobesDe(data?.users, client?.ownerId)} pays={pays || paysClient(data, client)} taille={taille} finesse={finesse} />;
}

export const Perfore = memo(function Perfore({ texte }) {
  const { points, r, l, h } = pointsPerfores(texte);
  return <svg className="perfore" width={l} height={h} viewBox={`0 0 ${l} ${h}`} role="img" aria-label={texte}>{points.map(([x, y], i) => <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={r.toFixed(2)} />)}</svg>;
});

/* ---------------------------------------------------------------- Tampons */
const W = 130, H = 94;
const FORMES = {
  coin: `M12 2H${W - 12}L${W - 2} 12V${H - 12}L${W - 12} ${H - 2}H12L2 ${H - 12}V12Z`,
  rect: `M2 10H${W - 2}V${H - 10}H2Z`,
  ovale: `M2 ${H / 2}A${W / 2 - 2} ${H / 2 - 3} 0 1 1 ${W - 2} ${H / 2}A${W / 2 - 2} ${H / 2 - 3} 0 1 1 2 ${H / 2}Z`,
  rond: `M${W / 2 - 46} ${H / 2}A46 46 0 1 1 ${W / 2 + 46} ${H / 2}A46 46 0 1 1 ${W / 2 - 46} ${H / 2}Z`,
  hexa: `M22 3H${W - 22}L${W - 2} ${H / 2}L${W - 22} ${H - 3}H22L2 ${H / 2}Z`,
  arche: `M8 ${H - 3}V${H * 0.46}C8 ${H * 0.1} ${W * 0.3} 2 ${W / 2} 2S${W - 8} ${H * 0.1} ${W - 8} ${H * 0.46}V${H - 3}Z`,
};
// encre : false = contour vide (à venir), true = tampon posé. pose : joue la chute une fois, au montage.
// haut, mil, bas : trois lignes du tampon posé (capitales). sur, mil : texte du contour « en cours ».
export function Tampon({ forme = 'rect', haut = '', mil = '', bas = '', sur = '', rot = 0, l = 130, encre = false, pose = false, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!pose || !el || reducedMotion()) return;
    const t = `rotate(${rot}deg)`;
    el.animate([{ opacity: 0, transform: `${t} scale(1.55)` }, { opacity: 1, transform: `${t} scale(.97)`, offset: 0.72 }, { opacity: 1, transform: t }], { duration: 190, easing: 'cubic-bezier(.5,0,.8,.4)' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pose]);
  const c = FORMES[forme] || FORMES.rect;
  const cx = W / 2, rond = forme === 'rond';
  // Le texte ne sort jamais du cadre : il est réduit, puis resserré s'il est trop long.
  const place = rond ? 70 : forme === 'ovale' || forme === 'hexa' ? 96 : 108;
  const taille = !mil ? 0 : Math.min(mil.length > 10 ? 17 : mil.length > 6 ? (rond ? 18 : 21) : 27, Math.max(11, (place / mil.length) * 1.75));
  const serre = (t, f) => (t.length * f * 0.62 > place ? { textLength: place, lengthAdjust: 'spacingAndGlyphs' } : {});
  return (
    <svg ref={ref} className={`tampon ${className}`} width={l} height={(l * H) / W} viewBox={`0 0 ${W} ${H}`} style={{ transform: `rotate(${rot}deg)` }} aria-hidden="true">
      <g className={encre ? 'empreinte' : ''}>
        <path className="cadre" d={c} strokeWidth={encre ? 2.6 : 1.2} strokeDasharray={encre ? undefined : '4 4'} />
        {encre ? <>
          <g transform={`translate(${cx} ${H / 2}) scale(${rond ? 0.9 : 0.925} 0.9) translate(${-cx} ${-H / 2})`}><path className="cadre" d={c} strokeWidth="1" /></g>
          <text x={cx} y="30" fontSize="11.5" letterSpacing=".8" {...serre(haut, 12)}>{haut}</text>
          <text x={cx} y={bas ? 56 : 60} fontSize={taille} {...serre(mil, taille)}>{mil}</text>
          {bas && <text x={cx} y="74" fontSize="11.5" letterSpacing=".5" {...serre(bas, 12)}>{bas}</text>}
        </> : mil && <>
          {sur && <text x={cx} y="36" fontSize="14" style={{ fontFamily: 'var(--texte)', strokeWidth: 0.2 }}>{sur}</text>}
          <text x={cx} y={H / 2 + (sur ? 15 : 8)} fontSize={rond ? 19 : 22} {...serre(mil, rond ? 19 : 22)}>{mil}</text>
        </>}
      </g>
    </svg>
  );
}
const MOIS_TAMPON = ['JANV.', 'FÉVR.', 'MARS', 'AVR.', 'MAI', 'JUIN', 'JUIL.', 'AOÛT', 'SEPT.', 'OCT.', 'NOV.', 'DÉC.'];
// '2026-12-19' → '19 DÉC. 2026' (ou '19 DÉC.' sans l'année).
export function dateTampon(iso, annee = true) {
  const [y, m, j] = String(iso || '').slice(0, 10).split('-').map(Number);
  return y ? `${j} ${MOIS_TAMPON[m - 1]}${annee ? ` ${y}` : ''}` : '';
}
// Case en bas de page : phrase d'aide, action principale (children), et l'endroit où le tampon tombe.
// tampon : { forme, haut, mil, bas }. fait : l'encre est posée. Le tampon ne tombe que si `fait` passe à vrai pendant l'affichage.
export function CaseTampon({ tampon, fait, aide, alerte, pays = 'agence', children }) {
  const avant = useRef(fait);
  const tombe = fait && !avant.current;
  useEffect(() => { avant.current = fait; }, [fait]);
  return (
    <div className={`case-tampon p-${pays}`}>
      <Tampon forme={tampon.forme} rot={-5} l={216} className="ombre-tampon" />
      {fait && <Tampon {...tampon} rot={-5} l={216} encre pose={tombe} className="pose" />}
      <p className={alerte ? 'rouge' : ''}>{aide}</p>
      <div className="actions">{children}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- Rubans */
const Degrade = ({ id }) => <defs><linearGradient id={id} x1="0" x2="1"><stop offset="0" stopColor="var(--iris-a)" /><stop offset=".5" stopColor="var(--iris-b)" /><stop offset="1" stopColor="var(--iris-c)" /></linearGradient></defs>;

// part : de 0 à 1. La partie tissée est ce qui est fait, le pointillé ce qui reste.
export const Jauge = memo(function Jauge({ part, label, h = 30 }) {
  const id = useId().replace(/:/g, '');
  const l = 420, p = Math.max(0, Math.min(1, part || 0));
  return (
    <svg className="ruban" viewBox={`0 0 ${l} ${h}`} height={h} preserveAspectRatio="none" role="img" aria-label={label || `${Math.round(p * 100)} %`}>
      <Degrade id={id} />
      {p < 1 && <path d={`M${p * l} ${h / 2}H${l}`} stroke="var(--rouge)" strokeWidth="1.6" strokeDasharray="5 5" />}
      <path d={traceJauge(Math.round(p * 1000) / 1000, l, h)} stroke={`url(#${id})`} />
    </svg>
  );
});

// Un maillon par valeur : sa hauteur au centre est le montant exact. Toujours donner les chiffres en texte dessous (classe .mois).
export const Maillons = memo(function Maillons({ valeurs, h = 150 }) {
  const id = useId().replace(/:/g, '');
  const l = Math.max(470, valeurs.length * 78);
  return <svg className="ruban annee" viewBox={`0 0 ${l} ${h}`} style={{ height: h }} preserveAspectRatio="none" aria-hidden="true"><Degrade id={id} /><path d={traceMaillons(valeurs, l, h)} stroke={`url(#${id})`} /></svg>;
}, (a, b) => a.h === b.h && a.valeurs.join() === b.valeurs.join());

// Les deux moitiés ne se rejoignent que si l'écart est nul.
export const Raccord = memo(function Raccord({ ecart }) {
  const l = 470, dec = ecart ? -Math.sign(ecart) * Math.min(26, 15 + Math.abs(ecart) / 700) : 0;
  const [g, d] = traceRaccord(l, 112, dec);
  return (
    <svg className="ruban raccord" viewBox={`0 0 ${l} 120`} aria-hidden="true">
      <path d={g} stroke="var(--iris-b)" /><path d={d} stroke={ecart ? 'var(--rouge)' : 'var(--iris-c)'} />
      <path d={`M${l / 2} 0V116`} stroke="var(--trait-fort)" strokeDasharray="3 3" />
    </svg>
  );
});

/* ---------------------------------------------------------------- Talons (liste de gauche) */
export function TalonsTete({ titre, sous, action, children }) {
  return (
    <div className="talons-tete">
      <div className="section-titre"><h1>{titre}</h1>{action}</div>
      {sous && <p>{sous}</p>}
      {children}
    </div>
  );
}
export const Talons = ({ children, label, ...reste }) => <ul className="talons-liste" aria-label={label} {...reste}>{children}</ul>;
export const TalonGroupe = ({ children }) => <li className="talons-groupe">{children}</li>;
// Deux formes : `quand` (texte court à gauche) ou `sceau` (une rosace à gauche).
export function Talon({ quand, sceau, titre, sous, fin, ton = '', actif, dataId, ...reste }) {
  return (
    <li>
      <button type="button" className={`talon ${sceau ? 'dossier' : ''} ${!sceau && quand == null ? 'simple' : ''} ${ton}`} aria-current={actif ? 'true' : undefined} data-id={dataId} {...reste}>
        {sceau || (quand != null && <span className="quand">{quand}</span>)}
        <span className="corps-talon"><span className="titre">{titre}</span>{sous && <span className="qui">{sous}</span>}</span>
        {fin && <span className="fin-talon">{fin}</span>}
      </button>
    </li>
  );
}
// Flèches haut et bas pour passer d'un talon (ou d'un onglet) à l'autre.
export function flechesListe(e) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const el = e.target.closest?.('.talon, [role="tab"]');
  if (!el) return;
  const tous = [...document.querySelectorAll(el.matches('.talon') ? '.talon' : '[role="tab"]')];
  const suivant = tous[tous.indexOf(el) + (e.key === 'ArrowDown' ? 1 : -1)];
  if (suivant) { e.preventDefault(); suivant.focus(); }
}

/* ---------------------------------------------------------------- Double page */
function Fond({ motif }) {
  const ref = useRef(null);
  const id = useId().replace(/:/g, '');
  const [t, setT] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const mesurer = () => { const l = Math.round(el.clientWidth / 8) * 8, h = Math.round(el.clientHeight / 8) * 8; if (l && h) setT((x) => (x && x[0] === l && x[1] === h ? x : [l, h])); };
    mesurer();
    const o = new ResizeObserver(mesurer);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const [a, b] = t ? traceFond(motif, ...t) : ['', ''];
  return (
    <svg ref={ref} className="fond" aria-hidden="true">
      {t && <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={t[0]} y2={t[1] / 2}><stop offset="0" stopColor="var(--iris-a)" /><stop offset=".5" stopColor="var(--iris-b)" /><stop offset="1" stopColor="var(--iris-c)" /></linearGradient></defs>}
      <g fill="none" stroke={`url(#${id})`} strokeWidth=".6"><path opacity=".36" d={a} /><path opacity=".3" d={b} /></g>
    </svg>
  );
}
const FondMemo = memo(Fond);

/* Un écran entier : talons à gauche, double page à droite, onglets de pages au bord.
   talons   : contenu de la liste (TalonsTete + Talons). Absent : le livret prend toute la largeur.
   gauche   : page gauche (qui ou quoi). droite : page droite (où ça en est).
   large    : une seule page sur toute la double page (tableaux), à la place de gauche et droite.
   onglets  : [{ id, nom, sous, ton }] ; onglet : id actif ; onOnglet(id).
   cle      : identité du document ouvert. Quand elle change, la page droite pivote sur la couture.
   pays     : destination, pour le motif du fond et la couleur des tampons.
   ligne    : zone de lecture du bas, par exemple ['DV0042', 'HAMDI', 'AMEL'] ; copie : texte copié au clic. */
export function Document({ talons, gauche, droite, large, onglets, onglet, onOnglet, cle = '', pays = 'agence', ligne, copie, ecran }) {
  const g = useRef(null), d = useRef(null), seule = useRef(null);
  const premier = useRef(true);
  useLigne(ligne, copie);
  useLayoutEffect(() => {
    for (const p of [g, d, seule]) p.current?.scrollTo(0, 0);
    if (reducedMotion()) return;
    if (d.current) d.current.animate([{ transform: 'rotateY(-62deg)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.75,.25,1)' });
    else seule.current?.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 150 });
  }, [cle]);
  useLayoutEffect(() => {
    if (premier.current) { premier.current = false; return; }
    for (const p of [g, d, seule]) { p.current?.scrollTo(0, 0); if (!reducedMotion()) p.current?.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 150 }); }
  }, [onglet]);
  return (
    <main className={`corps${talons ? '' : ' sans-talons'}`} data-ecran={ecran} onKeyDown={flechesListe}>
      {talons && <aside className="talons">{talons}</aside>}
      <section className={`livret p-${pays}${large ? ' une-page' : ''}${talons ? '' : ' seul'}`}>
        <FondMemo motif={motifDe(pays)} />
        {large ? <div className="page page-large" ref={seule}>{large}</div> : <><div className="page page-g" ref={g}>{gauche}</div><div className="page page-d" ref={d}>{droite}</div></>}
      </section>
      {onglets?.length > 0 && (
        <div className="onglets" role="tablist" aria-orientation="vertical" aria-label="Pages">
          {onglets.map((o) => <button type="button" key={o.id} role="tab" aria-selected={o.id === onglet} onClick={() => onOnglet(o.id)}>{o.nom}{o.sous != null && o.sous !== '' && <span className={o.ton || ''}>{o.sous}</span>}</button>)}
        </div>
      )}
    </main>
  );
}

/* ---------------------------------------------------------------- Petits blocs de page */
export const TitrePage = ({ children, sous, action }) => <header><div className="section-titre"><h1 className="titre-page">{children}</h1>{action}</div>{sous && <p className="second" style={{ marginTop: 6 }}>{sous}</p>}</header>;
export function Section({ titre, sous, action, children, ...reste }) {
  return <section {...reste}><div className="section-titre"><h2>{titre}</h2>{action || (sous != null && <span className="second">{sous}</span>)}</div>{children}</section>;
}
// Paires libellé / valeur. lignes : [['Téléphone', '0555…'], …], les valeurs vides sont ignorées.
export const Fiche = ({ lignes }) => <dl className="fiche">{lignes.filter(([, v]) => v != null && v !== '' && v !== false).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
export const Alerte = ({ ton = 'rouge', children, action }) => <div className={`alerte ${ton}`} role={ton === 'rouge' ? 'alert' : undefined}><div>{children}</div>{action}</div>;
// ton : 'vert', 'rouge', 'ambre' ou ''. Toujours un mot à côté de la pastille.
export const Statut = ({ ton = '', vide, children }) => <span className={`statut ${vide ? '' : 'plein'} ${ton}`}>{children}</span>;
