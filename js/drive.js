// Login com Google (Google Identity Services) e acesso ao Google Drive (API REST v3).
(function () {
  const cfg = window.APP_CONFIG || {};
  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const FOLDER_MIME = 'application/vnd.google-apps.folder';
  const LS_TOKEN = 'plazaplanner:token';
  const LS_FOLDER = 'plazaplanner:rootFolder';

  let tokenClient = null;
  let token = null;      // { access_token, expires_at }
  let user = null;       // { name, email, picture }
  let gisReady = null;
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => fn());

  const configured = () => Boolean(cfg.GOOGLE_CLIENT_ID);

  function loadGis() {
    if (gisReady) return gisReady;
    gisReady = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Não foi possível carregar o login do Google.'));
      document.head.appendChild(s);
    });
    return gisReady;
  }

  // Recupera um token ainda válido salvo nesta aba/navegador.
  try {
    const saved = JSON.parse(sessionStorage.getItem(LS_TOKEN));
    if (saved && saved.expires_at > Date.now() + 60000) {
      token = saved.token; user = saved.user;
    }
  } catch (e) { /* ignora */ }

  function persistToken() {
    if (token) sessionStorage.setItem(LS_TOKEN, JSON.stringify({ token, user, expires_at: token.expires_at }));
    else sessionStorage.removeItem(LS_TOKEN);
  }

  async function signIn() {
    if (!configured()) throw new Error('Configure o GOOGLE_CLIENT_ID em js/config.js (veja o README).');
    await loadGis();
    return new Promise((resolve, reject) => {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: cfg.GOOGLE_CLIENT_ID,
        scope: ['openid', 'email', 'profile', cfg.DRIVE_SCOPE, cfg.CALENDAR_SCOPE].filter(Boolean).join(' '),
        callback: async (resp) => {
          if (resp.error) return reject(new Error(resp.error_description || resp.error));
          token = { access_token: resp.access_token, scope: resp.scope || '', expires_at: Date.now() + (resp.expires_in - 30) * 1000 };
          try {
            const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: auth() });
            const u = await r.json();
            user = { name: u.name, email: u.email, picture: u.picture };
          } catch (e) { user = { name: 'Conta Google' }; }
          if (user.email) localStorage.setItem('plazaplanner:lastEmail', user.email);
          persistToken();
          emit();
          resolve(user);
        },
        error_callback: (err) => reject(new Error(err && err.message ? err.message : 'Login cancelado.'))
      });
      tokenClient.requestAccessToken({ prompt: '', login_hint: (user && user.email) || localStorage.getItem('plazaplanner:lastEmail') || undefined });
    });
  }

  function signOut() {
    if (token && window.google && google.accounts) {
      google.accounts.oauth2.revoke(token.access_token, () => {});
    }
    token = null; user = null;
    persistToken();
    emit();
  }

  const isSignedIn = () => Boolean(token && token.expires_at > Date.now());
  const hasScope = sc => Boolean(token && (token.scope || '').split(' ').includes(sc));
  const auth = () => ({ Authorization: `Bearer ${token.access_token}` });

  async function api(path, opts = {}) {
    if (!isSignedIn()) throw new Error('Faça login com o Google primeiro.');
    const r = await fetch(path.startsWith('http') ? path : API + path, {
      ...opts, headers: { ...auth(), ...(opts.headers || {}) }
    });
    if (r.status === 401) { token = null; persistToken(); emit(); throw new Error('Sessão expirada. Entre novamente.'); }
    if (!r.ok) {
      let msg = `Erro ${r.status}`;
      try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch (e) { /* ignora */ }
      throw new Error(msg);
    }
    return r;
  }

  const q = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const FIELDS = 'files(id,name,mimeType,size,modifiedTime,iconLink,webViewLink,parents),nextPageToken';

  async function listFiles({ parentId, search, pageToken, foldersOnly, sharedWithMe } = {}) {
    const parts = ['trashed = false'];
    if (parentId) parts.push(`'${q(parentId)}' in parents`);
    if (foldersOnly) parts.push(`mimeType = '${FOLDER_MIME}'`);
    if (sharedWithMe) parts.push('sharedWithMe');
    if (search) parts.push(`name contains '${q(search)}'`);
    const params = new URLSearchParams({
      q: parts.join(' and '), fields: FIELDS, pageSize: '100',
      orderBy: 'folder,name', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true'
    });
    if (pageToken) params.set('pageToken', pageToken);
    const r = await api(`/files?${params}`);
    return r.json();
  }

  async function findFolder(name, parentId) {
    const parts = [`mimeType = '${FOLDER_MIME}'`, `name = '${q(name)}'`, 'trashed = false', `'${q(parentId || 'root')}' in parents`];
    const r = await api(`/files?${new URLSearchParams({ q: parts.join(' and '), fields: 'files(id,name,webViewLink)' })}`);
    const j = await r.json();
    return j.files[0] || null;
  }

  async function createFolder(name, parentId) {
    const r = await api('/files?fields=id,name,webViewLink', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId || 'root'] })
    });
    return r.json();
  }

  async function ensureFolder(name, parentId) {
    return (await findFolder(name, parentId)) || createFolder(name, parentId);
  }

  // Pasta principal da banda no Drive ("ComposePlanner"). Pode ser uma pasta
  // criada por você ou uma que outra pessoa da banda compartilhou com você.
  const ROOT_NAME = () => cfg.ROOT_FOLDER_NAME || 'ComposePlanner';
  const getRootId = () => localStorage.getItem(LS_FOLDER);
  const setRootId = id => id ? localStorage.setItem(LS_FOLDER, id) : localStorage.removeItem(LS_FOLDER);

  async function getFolder(id) {
    const r = await api(`/files/${id}?fields=id,name,webViewLink,trashed,ownedByMe,owners(displayName,emailAddress)&supportsAllDrives=true`);
    return r.json();
  }

  async function findAppFolders() {
    const parts = [`mimeType = '${FOLDER_MIME}'`, `name = '${q(ROOT_NAME())}'`, 'trashed = false'];
    const params = new URLSearchParams({
      q: parts.join(' and '), pageSize: '20', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
      fields: 'files(id,name,webViewLink,ownedByMe,modifiedTime,owners(displayName,emailAddress))'
    });
    const r = await api(`/files?${params}`);
    return (await r.json()).files;
  }

  async function ensureRootFolder() {
    const cached = getRootId();
    if (cached) {
      try {
        const f = await getFolder(cached);
        if (!f.trashed) return f;
      } catch (e) { /* procura de novo abaixo */ }
    }
    const found = await findAppFolders();
    const f = found.find(x => x.ownedByMe) || found[0] || await createFolder(ROOT_NAME());
    setRootId(f.id);
    return f;
  }

  async function upload(file, parentId, onProgress) {
    // Upload "resumable" funciona para arquivos grandes (áudio, stems, vídeos).
    const init = await api(`${UPLOAD}/files?uploadType=resumable&fields=id,name,webViewLink`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'application/octet-stream',
        'X-Upload-Content-Length': String(file.size)
      },
      body: JSON.stringify({ name: file.name, parents: [parentId] })
    });
    const location = init.headers.get('Location');
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', location);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300) ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(`Falha no upload (${xhr.status})`));
      xhr.onerror = () => reject(new Error('Falha de rede no upload'));
      xhr.send(file);
    });
  }

  const EXPORTS = {
    'application/vnd.google-apps.document': ['application/pdf', '.pdf'],
    'application/vnd.google-apps.spreadsheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'],
    'application/vnd.google-apps.presentation': ['application/pdf', '.pdf'],
    'application/vnd.google-apps.drawing': ['image/png', '.png']
  };

  async function download(f) {
    let r, name = f.name;
    if (f.mimeType.startsWith('application/vnd.google-apps')) {
      const ex = EXPORTS[f.mimeType];
      if (!ex) throw new Error('Este tipo de arquivo só pode ser aberto no Drive.');
      r = await api(`/files/${f.id}/export?mimeType=${encodeURIComponent(ex[0])}`);
      name += ex[1];
    } else {
      r = await api(`/files/${f.id}?alt=media&supportsAllDrives=true`);
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // Conteúdo do arquivo para visualizar no app (Google Docs vira texto).
  async function fetchContent(f) {
    const r = f.mimeType === 'application/vnd.google-apps.document'
      ? await api(`/files/${f.id}/export?mimeType=text/plain`)
      : await api(`/files/${f.id}?alt=media&supportsAllDrives=true`);
    return r.blob();
  }

  // Caminho de uma pasta até a raiz (ex.: Meu Drive / Banda / Músicas).
  async function folderPath(id) {
    const names = [];
    for (let cur = id, n = 0; cur && n < 12; n++) {
      const r = await api(`/files/${cur}?fields=id,name,parents&supportsAllDrives=true`);
      const f = await r.json();
      names.unshift(f.name);
      cur = f.parents && f.parents[0];
    }
    return names.join(' / ');
  }

  // Copia um arquivo do Drive para dentro de uma pasta do app.
  async function copyTo(fileId, parentId) {
    const r = await api(`/files/${fileId}/copy?fields=id,name&supportsAllDrives=true`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parents: [parentId] })
    });
    return r.json();
  }

  async function trash(fileId) {
    await api(`/files/${fileId}?supportsAllDrives=true`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true })
    });
  }

  // ---------- Arquivo de dados (JSON) ----------
  const DATA_FIELDS = 'id,name,version,parents,modifiedTime,lastModifyingUser(displayName)';

  async function findDataFile(folderId) {
    const parts = [`name = '${q(cfg.DATA_FILE_NAME)}'`, `'${q(folderId)}' in parents`, 'trashed = false'];
    const params = new URLSearchParams({ q: parts.join(' and '), fields: `files(${DATA_FIELDS})`, orderBy: 'modifiedTime desc', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' });
    const r = await api(`/files?${params}`);
    return (await r.json()).files[0] || null;
  }

  async function dataFileMeta(id) {
    const r = await api(`/files/${id}?fields=${DATA_FIELDS}&supportsAllDrives=true`);
    return r.json();
  }

  async function readDataFile(id) {
    const r = await api(`/files/${id}?alt=media&supportsAllDrives=true`);
    return r.json();
  }

  async function writeDataFile(obj, { id, folderId }) {
    const meta = id ? {} : { name: cfg.DATA_FILE_NAME, parents: [folderId], mimeType: 'application/json' };
    const boundary = 'pp' + Math.random().toString(36).slice(2);
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(obj)}\r\n--${boundary}--`;
    const url = id
      ? `${UPLOAD}/files/${id}?uploadType=multipart&supportsAllDrives=true&fields=${DATA_FIELDS}`
      : `${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=${DATA_FIELDS}`;
    const r = await api(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
    return r.json();
  }

  // Dá acesso de edição à pasta da banda para um e-mail (o Google avisa a pessoa).
  async function shareFolder(folderId, email) {
    const r = await api(`/files/${folderId}/permissions?sendNotificationEmail=true&supportsAllDrives=true`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'writer', type: 'user', emailAddress: email })
    });
    return r.json();
  }

  async function listPermissions(folderId) {
    const r = await api(`/files/${folderId}/permissions?fields=permissions(id,emailAddress,displayName,role)&supportsAllDrives=true`);
    return (await r.json()).permissions || [];
  }

  window.Drive = {
    configured, isSignedIn, signIn, signOut, hasScope, request: api,
    get user() { return user; },
    onChange: fn => listeners.add(fn),
    listFiles, ensureRootFolder, ensureFolder, createFolder, upload, download, copyTo, trash,
    getRootId, setRootId, getFolder, findAppFolders, fetchContent, folderPath,
    findDataFile, dataFileMeta, readDataFile, writeDataFile, shareFolder, listPermissions, FOLDER_MIME
  };
})();
