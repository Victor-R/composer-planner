// Dados do app, persistência local e regras de negócio.
(function () {
  const STORAGE_KEY = 'plazaplanner:data:v1';
  const OLD_STORAGE_KEY = 'composerplanner:data:v1'; // nome antigo do app

  // Estágios de uma música, na ordem em que normalmente acontecem.
  // "peso" define quanto do prazo cada estágio costuma ocupar na previsão.
  const STAGES = [
    { key: 'letra', label: 'Letra', peso: 2 },
    { key: 'melodia', label: 'Melodia', peso: 2 },
    { key: 'estrutura', label: 'Estrutura', peso: 1 },
    { key: 'voz', label: 'Gravação de voz', peso: 1 },
    { key: 'bateria', label: 'Bateria', peso: 1 },
    { key: 'guitarra', label: 'Guitarra', peso: 1 },
    { key: 'baixo', label: 'Baixo', peso: 1 },
    { key: 'publicacao', label: 'Publicação', peso: 1 }
  ];
  const RECORDING_STAGES = ['voz', 'bateria', 'guitarra', 'baixo'];

  const STATUSES = [
    { key: 'todo', label: 'A fazer' },
    { key: 'doing', label: 'Em andamento' },
    { key: 'done', label: 'Concluído' }
  ];

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const todayISO = () => toISO(new Date());
  function toISO(d) {
    const z = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }
  function parseISO(s) {
    if (!s) return null;
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }
  function diffDays(a, b) {
    return Math.round((parseISO(b) - parseISO(a)) / 86400000);
  }

  // Coleções de itens guardadas no arquivo de dados.
  const COLLECTIONS = ['songs', 'shows', 'activities', 'members', 'absences'];

  function emptyData() {
    const d = { version: 1, updatedAt: new Date().toISOString(), band: { name: '', updatedAt: '' }, deleted: {} };
    COLLECTIONS.forEach(c => { d[c] = []; });
    return d;
  }
  // Completa dados antigos com as coleções que surgiram depois.
  function normalize(d) {
    const out = { ...emptyData(), ...(d || {}) };
    COLLECTIONS.forEach(c => { if (!Array.isArray(out[c])) out[c] = []; });
    if (!out.band || typeof out.band !== 'object') out.band = { name: '', updatedAt: '' };
    if (!out.deleted) out.deleted = {};
    return out;
  }

  function seedData() {
    const t = todayISO();
    const s1 = uid(), s2 = uid(), sh1 = uid(), sh2 = uid(), m1 = uid(), m2 = uid(), m3 = uid();
    const data = emptyData();
    data.band = { name: 'Os Compositores', updatedAt: '' };
    data.members.push(
      { id: m1, name: 'Ana', role: 'Voz e letras' },
      { id: m2, name: 'Bruno', role: 'Guitarra' },
      { id: m3, name: 'Caio', role: 'Bateria' }
    );
    data.absences.push({ id: uid(), memberId: m3, startDate: addDays(t, 14), endDate: addDays(t, 17), reason: 'Viagem' });
    data.songs.push(
      {
        id: s1, title: 'Noite de Neon', notes: 'Primeiro single do EP.', startDate: addDays(t, -20), dueDate: addDays(t, 40),
        stages: { letra: true, melodia: true, estrutura: true, voz: false, bateria: false, guitarra: false, baixo: false, publicacao: false },
        createdAt: new Date().toISOString()
      },
      {
        id: s2, title: 'Estrada Velha', notes: 'Balada acústica.', startDate: addDays(t, -5), dueDate: addDays(t, 75),
        stages: { letra: true, melodia: false, estrutura: false, voz: false, bateria: false, guitarra: false, baixo: false, publicacao: false },
        createdAt: new Date().toISOString()
      }
    );
    data.shows.push(
      { id: sh1, name: 'Show no Bar do Zé', date: addDays(t, 12), time: '21:00', venue: 'Bar do Zé', notes: '' },
      { id: sh2, name: 'Festival de Inverno', date: addDays(t, 34), time: '18:30', venue: 'Praça Central', notes: 'Set de 40 min.' }
    );
    data.activities.push(
      { id: uid(), assigneeId: m1, title: 'Gravar voz guia', status: 'doing', relType: 'song', relId: s1, stage: 'voz', dueDate: addDays(t, 6), description: '' },
      { id: uid(), title: 'Fechar melodia do refrão', status: 'todo', relType: 'song', relId: s2, stage: 'melodia', dueDate: addDays(t, 10), description: '' },
      { id: uid(), title: 'Montar setlist', status: 'todo', relType: 'show', relId: sh1, dueDate: addDays(t, 8), description: '' },
      { id: uid(), title: 'Confirmar som e luz', status: 'done', relType: 'show', relId: sh2, dueDate: addDays(t, 20), description: '' },
      { id: uid(), assigneeId: m2, title: 'Trocar cordas da guitarra', status: 'todo', relType: 'none', relId: '', dueDate: '', description: '' }
    );
    return data;
  }

  let data;
  try {
    data = normalize(JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem(OLD_STORAGE_KEY)) || seedData());
  } catch (e) {
    data = seedData();
  }

  const listeners = new Set();
  const now = () => new Date().toISOString();
  const touch = item => { if (item) item.updatedAt = now(); return item; };

  // origin: 'local' quando alguém editou aqui, 'remote' quando veio do Drive.
  function save(origin = 'local') {
    if (origin === 'local') data.updatedAt = now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    listeners.forEach(fn => fn(data, origin));
  }

  // Junta duas versões dos dados item a item: vale a edição mais recente de
  // cada música/show/atividade, e exclusões são lembradas em "deleted".
  function mergeData(a, b) {
    a = normalize(a); b = normalize(b);
    const out = emptyData();
    out.deleted = { ...(a.deleted || {}), ...(b.deleted || {}) };
    Object.keys(b.deleted || {}).forEach(id => {
      if (a.deleted && a.deleted[id] > b.deleted[id]) out.deleted[id] = a.deleted[id];
    });
    const stamp = x => (x && (x.updatedAt || x.createdAt)) || '';
    out.band = stamp(b.band) > stamp(a.band) ? b.band : a.band;
    COLLECTIONS.forEach(col => {
      const map = new Map();
      [...(a[col] || []), ...(b[col] || [])].forEach(item => {
        const cur = map.get(item.id);
        if (!cur || stamp(item) > stamp(cur)) map.set(item.id, item);
      });
      out[col] = [...map.values()].filter(item => !(out.deleted[item.id] && out.deleted[item.id] >= stamp(item)));
    });
    out.updatedAt = [a.updatedAt, b.updatedAt].filter(Boolean).sort().pop() || now();
    return out;
  }

  // ---------- Regras de músicas ----------
  function songProgress(song) {
    const done = STAGES.filter(s => song.stages && song.stages[s.key]).length;
    return Math.round((done / STAGES.length) * 100);
  }

  // Previsão: os estágios ainda não concluídos são distribuídos, na ordem,
  // entre hoje (ou o início, se for no futuro) e a data de entrega,
  // proporcionalmente ao peso de cada estágio.
  function songForecast(song) {
    const result = {};
    const pending = STAGES.filter(s => !(song.stages && song.stages[s.key]));
    STAGES.forEach(s => { if (song.stages && song.stages[s.key]) result[s.key] = { done: true, date: null }; });
    if (!song.dueDate) {
      pending.forEach(s => { result[s.key] = { done: false, date: null }; });
      return result;
    }
    const today = todayISO();
    let from = song.startDate && song.startDate > today ? song.startDate : today;
    const total = diffDays(from, song.dueDate);
    if (total <= 0) {
      pending.forEach(s => { result[s.key] = { done: false, date: song.dueDate, late: song.dueDate < today }; });
      return result;
    }
    const sumWeights = pending.reduce((a, s) => a + s.peso, 0);
    let acc = 0;
    pending.forEach(s => {
      acc += s.peso;
      const date = addDays(from, Math.round((total * acc) / sumWeights));
      result[s.key] = { done: false, date, late: date < today };
    });
    return result;
  }

  function nextStage(song) {
    const fc = songForecast(song);
    const st = STAGES.find(s => !fc[s.key].done);
    return st ? { ...st, date: fc[st.key].date } : null;
  }

  // ---------- CRUD genérico ----------
  const collections = { songs: 'songs', shows: 'shows', activities: 'activities', members: 'members', absences: 'absences' };

  function list(col) { return data[collections[col]]; }
  function get(col, id) { return list(col).find(x => x.id === id); }
  function upsert(col, item) {
    const arr = list(col);
    touch(item);
    if (!item.id) {
      item.id = uid();
      item.createdAt = item.updatedAt;
      arr.push(item);
    } else {
      const i = arr.findIndex(x => x.id === item.id);
      if (i >= 0) arr[i] = { ...arr[i], ...item }; else arr.push(item);
    }
    if (col === 'activities') syncStageFromActivity(get(col, item.id));
    save();
    return get(col, item.id);
  }
  function remove(col, id) {
    data[collections[col]] = list(col).filter(x => x.id !== id);
    data.deleted = data.deleted || {};
    data.deleted[id] = now();
    if (col === 'songs' || col === 'shows') {
      // Atividades de algo excluído passam a ser "não relacionadas".
      const type = col === 'songs' ? 'song' : 'show';
      data.activities.forEach(a => {
        if (a.relType === type && a.relId === id) { a.relType = 'none'; a.relId = ''; a.stage = ''; touch(a); }
      });
    }
    if (col === 'members') {
      // Atividades do membro ficam sem responsável; indisponibilidades dele saem.
      data.activities.forEach(a => { if (a.assigneeId === id) { a.assigneeId = ''; touch(a); } });
      data.absences.filter(x => x.memberId === id).forEach(x => { data.deleted[x.id] = now(); });
      data.absences = data.absences.filter(x => x.memberId !== id);
    }
    save();
  }

  // ---------- Ligação entre atividades e estágios ----------
  // Se uma atividade está ligada a um estágio de uma música,
  // concluir a atividade marca o estágio e vice-versa.
  function syncStageFromActivity(act) {
    if (!act || act.relType !== 'song' || !act.stage) return;
    const song = get('songs', act.relId);
    if (!song) return;
    song.stages = song.stages || {};
    if (act.status === 'done' && !song.stages[act.stage]) { song.stages[act.stage] = true; touch(song); }
  }
  function setStage(songId, stageKey, value) {
    const song = get('songs', songId);
    if (!song) return;
    song.stages = song.stages || {};
    song.stages[stageKey] = value;
    touch(song);
    data.activities.forEach(a => {
      if (a.relType === 'song' && a.relId === songId && a.stage === stageKey) {
        if (value) { a.status = 'done'; touch(a); }
        else if (a.status === 'done') { a.status = 'doing'; touch(a); }
      }
    });
    save();
  }
  function moveActivity(id, status) {
    const a = get('activities', id);
    if (!a) return;
    a.status = status;
    touch(a);
    syncStageFromActivity(a);
    if (a.relType === 'song' && a.stage && status !== 'done') {
      const song = get('songs', a.relId);
      if (song && song.stages && song.stages[a.stage]) { song.stages[a.stage] = false; touch(song); }
    }
    save();
  }

  // Cria uma atividade por estágio pendente, com a data prevista.
  function generateStageActivities(songId) {
    const song = get('songs', songId);
    if (!song) return 0;
    const fc = songForecast(song);
    let created = 0;
    STAGES.forEach(s => {
      if (fc[s.key].done) return;
      const exists = data.activities.some(a => a.relType === 'song' && a.relId === songId && a.stage === s.key);
      if (exists) return;
      data.activities.push({
        id: uid(), title: `${s.label} — ${song.title}`, status: 'todo', relType: 'song', relId: songId,
        stage: s.key, dueDate: fc[s.key].date || '', description: '', createdAt: now(), updatedAt: now()
      });
      created++;
    });
    save();
    return created;
  }

  function setBandName(name) { data.band = { name, updatedAt: now() }; save(); }
  const bandName = () => (data.band && data.band.name) || '';
  function memberName(id) { const m = id && get('members', id); return m ? m.name : ''; }

  function relationLabel(act) {
    if (act.relType === 'song') { const s = get('songs', act.relId); return s ? `♫ ${s.title}` : ''; }
    if (act.relType === 'show') { const s = get('shows', act.relId); return s ? `★ ${s.name}` : ''; }
    return '';
  }

  // Eventos do calendário: shows, entregas de músicas, prazos de gravação e atividades.
  function calendarEvents() {
    const ev = [];
    data.shows.forEach(s => s.date && ev.push({ date: s.date, type: 'show', title: s.name, sub: [s.time, s.venue].filter(Boolean).join(' · '), ref: { col: 'shows', id: s.id } }));
    data.songs.forEach(song => {
      if (song.dueDate) ev.push({ date: song.dueDate, type: 'entrega', title: `Entrega: ${song.title}`, sub: `${songProgress(song)}% concluída`, ref: { col: 'songs', id: song.id } });
      const fc = songForecast(song);
      RECORDING_STAGES.forEach(k => {
        const f = fc[k];
        if (f && !f.done && f.date) {
          const st = STAGES.find(s => s.key === k);
          ev.push({ date: f.date, type: 'gravacao', title: k === 'voz' ? 'Gravação: Voz' : `Gravação: ${st.label}`, sub: song.title, ref: { col: 'songs', id: song.id } });
        }
      });
    });
    data.activities.forEach(a => a.dueDate && a.status !== 'done' && ev.push({ date: a.dueDate, type: 'atividade', title: a.title, sub: relationLabel(a), ref: { col: 'activities', id: a.id } }));
    data.absences.forEach(x => {
      const name = memberName(x.memberId);
      if (!name || !x.startDate) return;
      const end = x.endDate && x.endDate >= x.startDate ? x.endDate : x.startDate;
      for (let d = x.startDate, n = 0; d <= end && n < 366; d = addDays(d, 1), n++) {
        ev.push({ date: d, type: 'indisponivel', title: `${name} indisponível`, sub: x.reason || '', ref: { col: 'absences', id: x.id } });
      }
    });
    return ev.sort((a, b) => a.date.localeCompare(b.date));
  }

  function exportData() { return JSON.parse(JSON.stringify(data)); }
  function importData(obj) {
    if (!obj || !Array.isArray(obj.songs) || !Array.isArray(obj.shows) || !Array.isArray(obj.activities)) {
      throw new Error('Arquivo inválido');
    }
    const prev = data;
    data = normalize(obj);
    // Quem já tinha os itens antigos no Drive também precisa saber que saíram.
    data.deleted = { ...(data.deleted || {}) };
    COLLECTIONS.forEach(col => (prev[col] || []).forEach(x => {
      if (!data[col].some(y => y.id === x.id)) data.deleted[x.id] = now();
    }));
    COLLECTIONS.forEach(col => data[col].forEach(touch));
    touch(data.band);
    save();
  }
  function resetDemo() { importData(seedData()); }
  function clearAll() { importData(emptyData()); }
  // Dados vindos do Drive: substituem o cache local sem disparar novo envio.
  function applyRemote(obj) { data = normalize(obj); save('remote'); }
  function mergeRemote(obj) { data = mergeData(data, obj); save('remote'); return data; }
  function isEmpty() { return !data.songs.length && !data.shows.length && !data.activities.length; }

  window.Store = {
    STAGES, STATUSES, RECORDING_STAGES,
    todayISO, toISO, parseISO, addDays, diffDays,
    list, get, upsert, remove, setStage, moveActivity, generateStageActivities,
    songProgress, songForecast, nextStage, relationLabel, calendarEvents,
    exportData, importData, resetDemo, clearAll, applyRemote, mergeRemote, mergeData, isEmpty,
    COLLECTIONS, setBandName, bandName, memberName,
    onChange: fn => listeners.add(fn),
    get updatedAt() { return data.updatedAt; }
  };
})();
