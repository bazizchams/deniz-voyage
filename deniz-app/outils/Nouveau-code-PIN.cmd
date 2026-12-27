/* 2>nul & @echo off & cls
setlocal DisableDelayedExpansion
title Nouveaux codes PIN
rem A lancer sur le PC principal de l'agence, application quittee.
rem Ce fichier est a la fois un script Windows (en haut) et un script Node (en bas),
rem execute par l'application installee : rien d'autre a installer.

echo.
echo   Deniz Voyages Gestion : nouveaux codes PIN
echo   ------------------------------------------
echo.

tasklist /FI "IMAGENAME eq Deniz Voyages Gestion.exe" 2>nul | find /I "Deniz Voyages" >nul
if not errorlevel 1 (
  echo   L'application est encore ouverte sur ce PC.
  echo   Pres de l'horloge, clic droit sur l'icone Deniz Voyages, puis Quitter.
  echo   Relancez ensuite ce fichier.
  goto fin
)

set "EXE=%ProgramFiles%\Deniz Voyages Gestion\Deniz Voyages Gestion.exe"
if exist "%EXE%" goto trouve
echo   L'application n'est pas dans son dossier habituel.
echo   Faites glisser ici le fichier "Deniz Voyages Gestion.exe", puis appuyez sur Entree.
set "EXE="
set /p "EXE=  > "
if not defined EXE goto absent
set "EXE=%EXE:"=%"
if exist "%EXE%" goto trouve
:absent
echo   Application introuvable. Rien n'a ete modifie.
goto fin

:trouve
set "ELECTRON_RUN_AS_NODE=1"
set "DENIZ_SORTIE=%TEMP%\deniz-pin-%RANDOM%%RANDOM%.txt"
:liste
set "DENIZ_ACTION=liste"
start "" /wait "%EXE%" "%~f0"
if not exist "%DENIZ_SORTIE%" goto rate
type "%DENIZ_SORTIE%"
find "[ARRET]" "%DENIZ_SORTIE%" >nul
if not errorlevel 1 goto menage
del "%DENIZ_SORTIE%" >nul 2>&1

echo.
set "DENIZ_CHOIX="
set /p "DENIZ_CHOIX=  Numero du compte (Entree seule pour terminer) : "
if not defined DENIZ_CHOIX goto termine
set "DENIZ_PIN="
set /p "DENIZ_PIN=  Nouveau code PIN (4 a 8 chiffres) : "
set "DENIZ_PIN2="
set /p "DENIZ_PIN2=  Le meme code une deuxieme fois : "
echo.
set "DENIZ_ACTION=changer"
start "" /wait "%EXE%" "%~f0"
if not exist "%DENIZ_SORTIE%" goto rate
type "%DENIZ_SORTIE%"
del "%DENIZ_SORTIE%" >nul 2>&1
echo.
goto liste

:termine
echo   Termine. Rouvrez l'application et connectez-vous avec les nouveaux codes.
goto fin

:rate
echo   L'application n'a pas repondu. Rouvrez-la pour voir si le code a change.
goto fin
:menage
del "%DENIZ_SORTIE%" >nul 2>&1
:fin
echo.
pause
exit /b
*/

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const lignes = [];
const dire = (t) => lignes.push(`  ${t}`);
class Arret extends Error {}
const arret = (t) => { throw new Arret(t); };

try {
  const racine = path.join(process.env.APPDATA || '', 'Deniz Voyages Gestion');
  const fichier = path.join(racine, 'donnees', 'donnees.json');

  let config = {};
  try { config = JSON.parse(fs.readFileSync(path.join(racine, 'config.json'), 'utf8').replace(/^\uFEFF/, '')); } catch {}
  if (config.mode === 'client') arret('Ce poste n\'est pas le PC principal. Lancez ce fichier sur le PC principal.');
  if (!fs.existsSync(fichier)) arret('Aucune donnee sur cette session Windows. Lancez ce fichier sur le PC principal, avec la session habituelle.');

  const texte = fs.readFileSync(fichier, 'utf8');
  const db = JSON.parse(texte.replace(/^\uFEFF/, ''));
  const comptes = db.users.filter((u) => u.actif !== false);
  if (!comptes.length) arret('Aucun compte actif.');
  // Format inattendu (version plus recente) : ne rien ecrire.
  if (comptes.some((u) => !/^[0-9a-f]{32}$/.test(u.salt) || !/^[0-9a-f]{64}$/.test(u.pinHash))) arret('Cette version range les codes autrement. Rien n\'a ete modifie.');

  if (process.env.DENIZ_ACTION === 'liste') {
    dire('Comptes :');
    // La console Windows n'affiche pas bien les accents.
    comptes.forEach((u, i) => dire(`  ${i + 1}. ${String(u.nom).normalize('NFD').replace(/[^\x20-\x7e]/g, '')}${u.role === 'admin' || u.admin ? ' (administrateur)' : ''}`));
  } else if (process.env.DENIZ_ACTION === 'changer') {
    const choix = String(process.env.DENIZ_CHOIX || '').trim();
    const pin = String(process.env.DENIZ_PIN || '').trim();
    const user = /^\d{1,3}$/.test(choix) ? comptes[Number(choix) - 1] : null;
    if (!user) arret('Ce numero n\'est pas dans la liste. Rien n\'a ete modifie.');
    if (!/^\d{4,8}$/.test(pin)) arret('Le code doit contenir de 4 a 8 chiffres. Rien n\'a ete modifie.');
    if (pin !== String(process.env.DENIZ_PIN2 || '').trim()) arret('Les deux codes sont differents. Rien n\'a ete modifie.');

    const copie = path.join(racine, 'donnees', `donnees-avant-pin-${Date.now()}.json`);
    fs.copyFileSync(fichier, copie, fs.constants.COPYFILE_EXCL);

    // Meme calcul que hashPin dans server/champs.cjs.
    user.salt = crypto.randomBytes(16).toString('hex');
    user.pinHash = crypto.scryptSync(pin, user.salt, 32).toString('hex');
    // Deconnecte ce compte partout.
    for (const [jeton, s] of Object.entries(db.sessions || {})) if (s && s.userId === user.id) delete db.sessions[jeton];
    if (Array.isArray(db.journal)) {
      db.journal.unshift({ id: crypto.randomUUID(), date: new Date().toISOString(), userId: user.id, userNom: user.nom,
        action: 'Code PIN remplac\u00e9', details: 'code oubli\u00e9, remplac\u00e9 depuis le PC principal' });
    }
    if (Number.isFinite(db.rev)) db.rev += 1;

    const temp = `${fichier}.pin.tmp`;
    const fd = fs.openSync(temp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(db)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    JSON.parse(fs.readFileSync(temp, 'utf8'));
    fs.renameSync(temp, fichier);
    dire('Code change pour ce compte.');
    dire('Copie des donnees d\'avant :');
    dire(copie);
  }
} catch (e) {
  dire(`[ARRET] ${e instanceof Arret ? e.message : `Erreur : ${e.message}`}`);
}
fs.writeFileSync(process.env.DENIZ_SORTIE, `${lignes.join('\r\n')}\r\n`);
