const TOKEN_KEY = 'deniz.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Le PC principal ne répond pas. Vérifiez qu\'il est allumé et que l\'application y est ouverte.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== 'login') {
    onUnauthorized();
  }
  if (!res.ok) {
    // err.status : code HTTP ; err.conflit : { par, le, champs } quand un collègue a modifié la fiche entre-temps.
    const err = new Error(data.error || `Erreur ${res.status}`);
    err.status = res.status;
    err.conflit = data.conflit || null;
    throw err;
  }
  return data;
}

// Pièce jointe : le fichier part tel quel, son nom et son client dans les en-têtes. suivi(0 à 1) pendant l'envoi.
export const MAX_PIECE = 10 * 1024 * 1024;
export function envoyerPiece({ fichier, clientId, procedureId, suivi }) {
  return new Promise((ok, ko) => {
    if (fichier.size > MAX_PIECE) return ko(new Error(`« ${fichier.name} » dépasse 10 Mo. Réduisez le fichier, puis réessayez.`));
    const x = new XMLHttpRequest();
    x.open('POST', '/api/pieces');
    x.setRequestHeader('Authorization', `Bearer ${getToken()}`);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.setRequestHeader('X-Client', clientId);
    if (procedureId) x.setRequestHeader('X-Procedure', procedureId);
    x.setRequestHeader('X-Nom', encodeURIComponent(fichier.name));
    if (suivi) x.upload.onprogress = (e) => { if (e.lengthComputable) suivi(e.loaded / e.total); };
    x.onload = () => {
      let d = {};
      try { d = JSON.parse(x.responseText); } catch {}
      if (x.status === 401) onUnauthorized();
      if (x.status >= 200 && x.status < 300) ok(d); else ko(new Error(d.error || `Erreur ${x.status}`));
    };
    x.onerror = () => ko(new Error('Le PC principal ne répond pas. Le fichier n\'a pas été envoyé.'));
    x.send(fichier);
  });
}
export const urlPiece = (id) => `/api/pieces/${id}/fichier?t=${encodeURIComponent(getToken())}`;

export const get = (p) => api('GET', p);
export const post = (p, b) => api('POST', p, b ?? {});
export const put = (p, b) => api('PUT', p, b ?? {});
export const del = (p) => api('DELETE', p);

export const exportUrl = () => `/api/export.xlsx?t=${encodeURIComponent(getToken())}`;
