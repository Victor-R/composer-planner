// Login com Google (Google Identity Services) e acesso ao Google Drive (API REST v3).
(function () {
  const cfg = window.APP_CONFIG || {};
  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const FOLDER_MIME = 'application/vnd.google-apps.folder';
  const LS_TOKEN = 'composerplanner:token';
  const LS_FOLDER = 'composerplanner:rootFolder';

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
        scope: `openid email profile ${cfg.DRIVE_SCOPE}`,
        callback: async (resp) => {
          if (resp.error) return reject(new Error(resp.error_description || resp.error));
          token = { access_token: resp.access_token, expires_at: Date.now() + (resp.expires_in - 30) * 1000 };
          try {
            const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: auth() });
            const u = await r.json();
            user = { name: u.name, email: u.email, picture: u.picture };
          } catch (e) { user = { name: 'Conta Google' }; }
          persistToken();
          emit();
          resolve(user);
        },
        error_callback: (err) => reject(new Error(err && err.message ? err.message : 'Login cancelado.'))
      });
      tokenClient.requestAccessToken({ prompt: '' });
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

  async function listFiles({ parentId, search, pageToken } = {}) {
    const parts = ['trashed = false'];
    if (parentId) parts.push(`'${q(parentId)}' in parents`);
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

  // Pasta principal do app no Drive ("ComposerPlanner").
  async function ensureRootFolder() {
    const cached = localStorage.getItem(LS_FOLDER);
    if (cached) {
      try {
        const r = await api(`/files/${cached}?fields=id,name,webViewLink,trashed`);
        const f = await r.json();
        if (!f.trashed) return f;
      } catch (e) { /* recria abaixo */ }
    }
    const f = await ensureFolder(cfg.ROOT_FOLDER_NAME || 'ComposerPlanner');
    localStorage.setItem(LS_FOLDER, f.id);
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

  // Salva/carrega os dados do planejador como JSON na pasta do app,
  // para a banda inteira usar a mesma base (basta compartilhar a pasta).
  async function saveData(obj) {
    const root = await ensureRootFolder();
    const name = cfg.DATA_FILE_NAME;
    const existing = (await listFiles({ parentId: root.id })).files.find(f => f.name === name);
    const meta = existing ? {} : { name, parents: [root.id], mimeType: 'application/json' };
    const boundary = 'cp' + Math.random().toString(36).slice(2);
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(obj, null, 2)}\r\n--${boundary}--`;
    const url = existing ? `${UPLOAD}/files/${existing.id}?uploadType=multipart` : `${UPLOAD}/files?uploadType=multipart`;
    await api(url, { method: existing ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  }

  async function loadData() {
    const root = await ensureRootFolder();
    const f = (await listFiles({ parentId: root.id })).files.find(x => x.name === cfg.DATA_FILE_NAME);
    if (!f) throw new Error('Ainda não há dados salvos no Drive.');
    const r = await api(`/files/${f.id}?alt=media`);
    return r.json();
  }

  window.Drive = {
    configured, isSignedIn, signIn, signOut,
    get user() { return user; },
    onChange: fn => listeners.add(fn),
    listFiles, ensureRootFolder, ensureFolder, createFolder, upload, download, copyTo, trash,
    saveData, loadData, FOLDER_MIME
  };
})();
