const fs = require('fs');
// Prépare le logo (fond détouré) et l'icône de l'application à partir de build/logo-source.webp.
const sharp = require('sharp');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'build', 'logo-source.webp');

(async () => {
  // Logo recadré sur son contenu, fond blanc rendu transparent.
  // Cadre du contenu : pixels nettement plus foncés que le fond blanc.
  const raw = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = raw.info.width, y0 = raw.info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < raw.info.height; y++) {
    for (let x = 0; x < raw.info.width; x++) {
      const i = (y * raw.info.width + x) * 4;
      if (raw.data[i + 3] > 90 && Math.min(raw.data[i], raw.data[i + 1], raw.data[i + 2]) < 225) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  const pad = 14;
  const left = Math.max(0, x0 - pad), top = Math.max(0, y0 - pad);
  const trimmed = await sharp(src)
    .extract({ left, top, width: Math.min(raw.info.width - left, x1 - x0 + pad * 2), height: Math.min(raw.info.height - top, y1 - y0 + pad * 2) })
    .png().toBuffer();
  const { data, info } = await sharp(trimmed).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const minc = Math.min(r, g, b);
    if (minc > 235) {
      // Blanc presque pur → transparent, avec un fondu doux sur les bords.
      const a = Math.max(0, Math.min(255, (255 - minc) * 12));
      data[i + 3] = Math.min(data[i + 3], a);
    }
  }
  const logo = sharp(data, { raw: info }).png();
  const logoBuf = await logo.toBuffer();
  await sharp(logoBuf).resize({ width: 600 }).png({ compressionLevel: 9, palette: true }).toFile(path.join(root, 'public', 'logo.png'));
  await sharp(logoBuf).resize({ width: 420 }).png({ compressionLevel: 9, palette: true }).toFile(path.join(root, 'public', 'logo-pdf.png'));
  await sharp(logoBuf).resize({ width: 600 }).png().toFile(path.join(root, 'electron', 'logo.png'));

  // Icône carrée : le logo centré sur un fond bleu marine arrondi.
  const size = 512;
  const inner = await sharp(logoBuf).resize({ width: 440, height: 440, fit: 'inside' }).png().toBuffer();
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="110" fill="#FFFFFF"/><rect x="10" y="10" width="${size - 20}" height="${size - 20}" rx="100" fill="none" stroke="#C9971F" stroke-width="10"/></svg>`
  );
  await sharp(bg).composite([{ input: inner, gravity: 'center' }]).png().toFile(path.join(root, 'build', 'icon.png'));
  await sharp(path.join(root, 'build', 'icon.png')).resize(64, 64).png().toFile(path.join(root, 'public', 'favicon.png'));
  fs.copyFileSync(path.join(root, 'build', 'icon.png'), path.join(root, 'electron', 'icon.png'));
  console.log('Logo et icônes générés.');
})().catch((e) => { console.error(e); process.exit(1); });
