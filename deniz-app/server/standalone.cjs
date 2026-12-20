// Lance le serveur sans Electron (tests et usage dans un navigateur).
const path = require('path');
const { startServer } = require('./server.cjs');

// 5195 par défaut : le port 5170 est celui de la vraie application de l'agence.
const port = Number(process.env.PORT) || 5195;
startServer({
  dataDir: process.env.DENIZ_DATA || path.join(__dirname, '..', 'devdata'),
  staticDir: path.join(__dirname, '..', 'dist', 'renderer'),
  port,
}).then(() => console.log(`Deniz Voyages Gestion prêt sur http://localhost:${port}`));
