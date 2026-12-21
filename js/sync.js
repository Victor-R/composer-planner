// Sincronização dos dados com o arquivo JSON na pasta da banda no Drive.
// O Drive é a fonte dos dados; o navegador guarda só uma cópia (cache).
(function () {
  const S = window.Store;
  const D = window.Drive;
  const LS_FILE = 'plazaplanner:dataFile';
  const SAVE_DELAY = 1500;     // espera parar de editar antes de enviar
  const POLL_EVERY = 30000;    // procura mudanças da banda a cada 30 s

  const state = {
    status: 'idle',            // idle | loading | saving | saved | error
    message: '',
    folder: null,              // pasta da banda
    fileId: localStorage.getItem(LS_FILE) || null,
    version: null,             // versão do arquivo no Drive que já temos
    lastSavedAt: null,
    lastEditor: ''
  };
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => fn(state));
  const setStatus = (status, message = '') => { state.status = status; state.message = message; emit(); };

  let saveTimer = null;
  let pollTimer = null;
  let busy = Promise.resolve();
  let dirty = false;
  // Executa uma operação por vez, para salvar e buscar não se atropelarem.
  const queue = fn => (busy = busy.then(fn, fn));

  // Chamado logo depois do login: acha (ou cria) a pasta e o arquivo de dados.
  async function start(folderId) {
    setStatus('loading', 'Preparando a pasta no Drive…');
    if (folderId) D.setRootId(folderId);
    state.folder = await D.ensureRootFolder();
    let file = state.fileId ? await D.dataFileMeta(state.fileId).catch(() => null) : null;
    if (file && file.parents && !file.parents.includes(state.folder.id)) file = null;
    if (!file) file = await D.findDataFile(state.folder.id);

    if (file) {
      const remote = await D.readDataFile(file.id);
      state.fileId = file.id;
      state.version = file.version;
      // Junta com o que estava no cache (edições feitas antes de o login expirar).
      const sameBase = localStorage.getItem(LS_FILE) === file.id;
      if (sameBase) S.mergeRemote(remote); else S.applyRemote(remote);
      describe(file);
      // Se o cache tinha algo que o Drive não tinha, envia a versão juntada.
      if (sameBase && differs(S.exportData(), remote)) dirty = true;
    } else {
      // Primeira vez: cria o arquivo vazio na pasta da banda.
      S.applyRemote({ version: 1, songs: [], shows: [], activities: [], deleted: {}, updatedAt: new Date().toISOString() });
      const created = await D.writeDataFile(S.exportData(), { folderId: state.folder.id });
      state.fileId = created.id;
      state.version = created.version;
      describe(created);
    }
    localStorage.setItem(LS_FILE, state.fileId);
    setStatus('saved');
    if (dirty) scheduleSave(0);
    startPolling();
    return state;
  }

  // Diz se os dados locais têm algo que o arquivo do Drive não tem.
  function differs(local, remote) {
    const sig = d => JSON.stringify(['songs', 'shows', 'activities'].map(c => (d[c] || []).map(x => x.id + '@' + (x.updatedAt || '')).sort())
      .concat([Object.keys(d.deleted || {}).sort()]));
    return sig(local) !== sig(remote);
  }

  function describe(file) {
    state.lastSavedAt = file.modifiedTime || new Date().toISOString();
    state.lastEditor = (file.lastModifyingUser && file.lastModifyingUser.displayName) || '';
  }

  function scheduleSave(delay = SAVE_DELAY) {
    dirty = true;
    if (!state.fileId) return;
    clearTimeout(saveTimer);
    setStatus('saving', 'Salvando no Drive…');
    saveTimer = setTimeout(() => queue(saveNow), delay);
  }

  async function saveNow() {
    if (!dirty || !state.fileId || !D.isSignedIn()) return;
    try {
      // Se alguém da banda salvou depois da nossa última leitura, junta antes.
      const meta = await D.dataFileMeta(state.fileId);
      if (meta.version !== state.version) {
        S.mergeRemote(await D.readDataFile(state.fileId));
      }
      dirty = false;
      const saved = await D.writeDataFile(S.exportData(), { id: state.fileId });
      state.version = saved.version;
      describe(saved);
      setStatus(dirty ? 'saving' : 'saved');
    } catch (e) {
      dirty = true;
      setStatus('error', e.message);
    }
  }

  async function pull() {
    if (!state.fileId || !D.isSignedIn() || dirty) return;
    try {
      const meta = await D.dataFileMeta(state.fileId);
      if (meta.version !== state.version) {
        const remote = await D.readDataFile(state.fileId);
        S.mergeRemote(remote);
        state.version = meta.version;
        describe(meta);
        setStatus('saved', 'Atualizado com as mudanças da banda');
        // Se duas pessoas salvaram ao mesmo tempo, quem ficou com algo que
        // não chegou ao Drive envia de novo.
        if (differs(S.exportData(), remote)) scheduleSave();
      }
    } catch (e) { /* tenta de novo no próximo ciclo */ }
  }

  function startPolling() {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (document.visibilityState === 'visible') queue(pull); }, POLL_EVERY);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.fileId) queue(pull);
  });
  window.addEventListener('beforeunload', e => {
    if (dirty && state.fileId) { e.preventDefault(); e.returnValue = ''; }
  });

  // Toda edição local agenda um envio ao Drive.
  S.onChange((data, origin) => { if (origin === 'local' && state.fileId) scheduleSave(); });

  function stop({ forget } = {}) {
    clearTimeout(saveTimer); clearInterval(pollTimer);
    if (forget) {
      // Ao sair, apaga o cache deste navegador para outra conta não ver os dados.
      localStorage.removeItem(LS_FILE);
      D.setRootId(null);
      state.fileId = null;
      S.applyRemote({ songs: [], shows: [], activities: [], deleted: {} });
    }
    state.folder = null; state.version = null; dirty = false;
    setStatus('idle');
  }

  window.Sync = {
    start, stop, saveNow: () => queue(saveNow), pull: () => queue(pull),
    get state() { return state; },
    get hasPending() { return dirty; },
    onChange: fn => listeners.add(fn)
  };
})();
