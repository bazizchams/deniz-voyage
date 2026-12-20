// Lance le serveur sans Electron (tests et usage dans un navigateur).
const path = require('path');
const { startServer } = require('./server.cjs');

const port = Number(process.env.PORT) || 5170;
startServer({
  dataDir: process.env.DENIZ_DATA || path.join(__dirname, '..', 'devdata'),
  staticDir: path.join(__dirname, '..', 'dist', 'renderer'),
  port,
}).then(() => console.log(`Deniz Voyages Gestion prêt sur http://localhost:${port}`));
