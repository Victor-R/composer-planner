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

  function emptyData() {
    return { version: 1, updatedAt: new Date().toISOString(), songs: [], shows: [], activities: [] };
  }

  function seedData() {
    const t = todayISO();
    const s1 = uid(), s2 = uid(), sh1 = uid(), sh2 = uid();
    const data = emptyData();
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
      { id: uid(), title: 'Gravar voz guia', status: 'doing', relType: 'song', relId: s1, stage: 'voz', dueDate: addDays(t, 6), description: '' },
      { id: uid(), title: 'Fechar melodia do refrão', status: 'todo', relType: 'song', relId: s2, stage: 'melodia', dueDate: addDays(t, 10), description: '' },
      { id: uid(), title: 'Montar setlist', status: 'todo', relType: 'show', relId: sh1, dueDate: addDays(t, 8), description: '' },
      { id: uid(), title: 'Confirmar som e luz', status: 'done', relType: 'show', relId: sh2, dueDate: addDays(t, 20), description: '' },
      { id: uid(), title: 'Trocar cordas da guitarra', status: 'todo', relType: 'none', relId: '', dueDate: '', description: '' }
    );
    return data;
  }

  let data;
  try {
    data = JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem(OLD_STORAGE_KEY)) || seedData();
  } catch (e) {
    data = seedData();
  }

  const listeners = new Set();
  function save() {
    data.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    listeners.forEach(fn => fn(data));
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
  const collections = { songs: 'songs', shows: 'shows', activities: 'activities' };

  function list(col) { return data[collections[col]]; }
  function get(col, id) { return list(col).find(x => x.id === id); }
  function upsert(col, item) {
    const arr = list(col);
    if (!item.id) {
      item.id = uid();
      item.createdAt = new Date().toISOString();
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
    if (col === 'songs' || col === 'shows') {
      // Atividades de algo excluído passam a ser "não relacionadas".
      const type = col === 'songs' ? 'song' : 'show';
      data.activities.forEach(a => {
        if (a.relType === type && a.relId === id) { a.relType = 'none'; a.relId = ''; a.stage = ''; }
      });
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
    if (act.status === 'done') song.stages[act.stage] = true;
  }
  function setStage(songId, stageKey, value) {
    const song = get('songs', songId);
    if (!song) return;
    song.stages = song.stages || {};
    song.stages[stageKey] = value;
    data.activities.forEach(a => {
      if (a.relType === 'song' && a.relId === songId && a.stage === stageKey) {
        if (value) a.status = 'done';
        else if (a.status === 'done') a.status = 'doing';
      }
    });
    save();
  }
  function moveActivity(id, status) {
    const a = get('activities', id);
    if (!a) return;
    a.status = status;
    syncStageFromActivity(a);
    if (a.relType === 'song' && a.stage && status !== 'done') {
      const song = get('songs', a.relId);
      if (song && song.stages) song.stages[a.stage] = false;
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
        stage: s.key, dueDate: fc[s.key].date || '', description: '', createdAt: new Date().toISOString()
      });
      created++;
    });
    save();
    return created;
  }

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
    return ev.sort((a, b) => a.date.localeCompare(b.date));
  }

  function exportData() { return JSON.parse(JSON.stringify(data)); }
  function importData(obj) {
    if (!obj || !Array.isArray(obj.songs) || !Array.isArray(obj.shows) || !Array.isArray(obj.activities)) {
      throw new Error('Arquivo inválido');
    }
    data = { ...emptyData(), ...obj };
    save();
  }
  function resetDemo() { data = seedData(); save(); }
  function clearAll() { data = emptyData(); save(); }

  window.Store = {
    STAGES, STATUSES, RECORDING_STAGES,
    todayISO, toISO, parseISO, addDays, diffDays,
    list, get, upsert, remove, setStage, moveActivity, generateStageActivities,
    songProgress, songForecast, nextStage, relationLabel, calendarEvents,
    exportData, importData, resetDemo, clearAll,
    onChange: fn => listeners.add(fn),
    get updatedAt() { return data.updatedAt; }
  };
})();
