const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deniz', {
  isDesktop: true,
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (cfg) => ipcRenderer.invoke('config:set', cfg),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  discover: () => ipcRenderer.invoke('net:discover'),
  mode: () => ipcRenderer.invoke('app:mode'),
  version: () => ipcRenderer.invoke('app:version'),
  savePdf: (html, filename) => ipcRenderer.invoke('pdf:save', { html, filename }),
  openPath: (p) => ipcRenderer.invoke('shell:open', p),
  showWindow: () => ipcRenderer.invoke('win:show'),

  // 2.0 : PDF rangés automatiquement, fichiers, mise à jour des postes.
  // `sousDossier` : « Reçus », « Devis », « Checklists » ou « Clôtures ».
  enregistrerPdf: (html, nom, sousDossier) => ipcRenderer.invoke('pdf:enregistrer', { html, nom, sousDossier }),
  imprimerPdf: (html) => ipcRenderer.invoke('pdf:imprimer', html),
  ouvrirFichier: (chemin) => ipcRenderer.invoke('fichier:ouvrir', chemin),
  montrerFichier: (chemin) => ipcRenderer.invoke('fichier:montrer', chemin),
  // Ne reçoit aucune adresse : le poste interroge le PC principal de sa configuration.
  majVerifier: () => ipcRenderer.invoke('maj:verifier'),
  majInstaller: () => ipcRenderer.invoke('maj:installer'),
  // cb({ etape, recu, total, pourcent }). Renvoie une fonction pour se désabonner.
  onMajProgres: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const ecoute = (_e, p) => { try { cb(p); } catch {} };
    ipcRenderer.on('maj:progres', ecoute);
    return () => ipcRenderer.removeListener('maj:progres', ecoute);
  },
});
