// Integração com o Google Agenda da conta logada.
// - Lê os eventos da agenda principal e mostra no calendário do app.
// - Opcionalmente cria/atualiza/remove na agenda os eventos da banda
//   (shows, entregas, prazos de gravação e prazos de atividades).
(function () {
  const S = window.Store;
  const D = window.Drive;
  const cfg = window.APP_CONFIG || {};
  const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const LS_PUSH = 'plazaplanner:gcalPush';
  const APP_TAG = 'plazaplanner';
  const PUSH_DELAY = 4000;
  const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  // Cores do Google Agenda (colorId): 4 rosa, 9 azul, 5 amarelo, 2 verde, 8 cinza.
  const COLORS = { show: '4', entrega: '9', gravacao: '5', atividade: '2', indisponivel: '8' };

  const state = { status: 'idle', message: '', lastPush: null, pushed: 0 };
  const months = new Map();   // 'AAAA-MM' -> { loading, events: [] }
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => fn(state));
  let pushTimer = null;
  let pushing = false;
  let again = false;

  const available = () => Boolean(cfg.CALENDAR_SCOPE) && D.isSignedIn() && D.hasScope(cfg.CALENDAR_SCOPE);
  const pushEnabled = () => localStorage.getItem(LS_PUSH) === '1';

  // ---------- Leitura ----------
  const monthKey = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;

  function toLocalISO(dt) {
    return S.toISO(new Date(dt));
  }

  // Busca os eventos do mês (com uma semana de folga para as bordas da grade).
  async function loadMonth(y, m, { force } = {}) {
    if (!available()) return;
    const key = monthKey(y, m);
    const cur = months.get(key);
    if (cur && (cur.loading || (!force && cur.events))) return;
    months.set(key, { loading: true, events: cur && cur.events });
    try {
      const params = new URLSearchParams({
        singleEvents: 'true', orderBy: 'startTime', maxResults: '250',
        timeMin: new Date(y, m, -7).toISOString(), timeMax: new Date(y, m + 1, 8).toISOString()
      });
      const r = await D.request(`${API}?${params}`);
      const j = await r.json();
      const events = [];
      (j.items || []).forEach(ev => {
        if (ev.status === 'cancelled') return;
        const priv = (ev.extendedProperties && ev.extendedProperties.private) || {};
        if (priv.ppApp === APP_TAG) return; // já aparecem pelos dados do app
        const allDay = Boolean(ev.start.date);
        const start = allDay ? ev.start.date : toLocalISO(ev.start.dateTime);
        // Eventos de vários dias aparecem em cada dia.
        const endExcl = allDay ? ev.end.date : S.addDays(toLocalISO(ev.end.dateTime), 1);
        const time = allDay ? '' : new Date(ev.start.dateTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        for (let d = start, n = 0; d < endExcl && n < 31; d = S.addDays(d, 1), n++) {
          events.push({ date: d, type: 'google', title: ev.summary || '(sem título)', sub: [time, ev.location].filter(Boolean).join(' · '), link: ev.htmlLink });
        }
      });
      months.set(key, { loading: false, events });
    } catch (e) {
      months.set(key, { loading: false, events: [] });
      state.message = e.message;
    }
    emit();
  }

  function eventsFor(y, m) {
    const out = [];
    [-1, 0, 1].forEach(k => {
      const d = new Date(y, m + k, 1);
      const entry = months.get(monthKey(d.getFullYear(), d.getMonth()));
      if (entry && entry.events) out.push(...entry.events);
    });
    const seen = new Set();
    return out.filter(e => { const id = e.date + e.title + e.sub; if (seen.has(id)) return false; seen.add(id); return true; });
  }

  // ---------- Envio dos eventos da banda ----------
  function desiredEvents() {
    const out = [];
    const allDay = (date) => ({ start: { date }, end: { date: S.addDays(date, 1) } });
    S.list('shows').forEach(s => {
      if (!s.date) return;
      let when = allDay(s.date);
      if (s.time) {
        const start = `${s.date}T${s.time}:00`;
        const endDate = new Date(`${s.date}T${s.time}:00`);
        endDate.setHours(endDate.getHours() + 3);
        const z = n => String(n).padStart(2, '0');
        const end = `${S.toISO(endDate)}T${z(endDate.getHours())}:${z(endDate.getMinutes())}:00`;
        when = { start: { dateTime: start, timeZone: TZ }, end: { dateTime: end, timeZone: TZ } };
      }
      out.push({ key: `show:${s.id}`, type: 'show', summary: `🎤 Show: ${s.name}`, location: s.venue || '', description: s.notes || '', ...when });
    });
    S.list('songs').forEach(song => {
      if (song.dueDate && S.songProgress(song) < 100) {
        out.push({ key: `entrega:${song.id}`, type: 'entrega', summary: `🎵 Entrega: ${song.title}`, description: `${S.songProgress(song)}% concluída`, ...allDay(song.dueDate) });
      }
      const fc = S.songForecast(song);
      S.RECORDING_STAGES.forEach(k => {
        const f = fc[k];
        if (!f || f.done || !f.date) return;
        const st = S.STAGES.find(x => x.key === k);
        out.push({ key: `gravacao:${song.id}:${k}`, type: 'gravacao', summary: `🎙 Gravação (${st.label}): ${song.title}`, description: 'Prazo previsto pelo PlazaPlanner', ...allDay(f.date) });
      });
    });
    S.list('activities').forEach(a => {
      if (!a.dueDate || a.status === 'done') return;
      const rel = S.relationLabel(a);
      out.push({ key: `atividade:${a.id}`, type: 'atividade', summary: `✓ ${a.title}`, description: [rel, a.description].filter(Boolean).join('\n'), ...allDay(a.dueDate) });
    });
    S.list('absences').forEach(x => {
      const name = S.memberName(x.memberId);
      if (!name || !x.startDate) return;
      const end = x.endDate && x.endDate >= x.startDate ? x.endDate : x.startDate;
      out.push({ key: `ausencia:${x.id}`, type: 'indisponivel', summary: `🚫 ${name} indisponível`, description: x.reason || '', start: { date: x.startDate }, end: { date: S.addDays(end, 1) } });
    });
    return out;
  }

  function body(ev) {
    return {
      summary: ev.summary, description: ev.description, location: ev.location || '',
      start: ev.start, end: ev.end, colorId: COLORS[ev.type],
      extendedProperties: { private: { ppApp: APP_TAG, ppKey: ev.key } },
      transparency: 'transparent' // não marca a pessoa como ocupada
    };
  }

  const sig = ev => JSON.stringify([ev.summary, ev.description || '', ev.location || '', ev.start.date || ev.start.dateTime.slice(0, 16), ev.end.date || ev.end.dateTime.slice(0, 16)]);

  async function listOurs() {
    const out = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({ privateExtendedProperty: `ppApp=${APP_TAG}`, maxResults: '2500', showDeleted: 'false' });
      if (pageToken) params.set('pageToken', pageToken);
      const j = await (await D.request(`${API}?${params}`)).json();
      out.push(...(j.items || []));
      pageToken = j.nextPageToken || '';
    } while (pageToken);
    return out;
  }

  async function pushNow() {
    if (!available() || !pushEnabled()) return;
    if (pushing) { again = true; return; }
    pushing = true;
    state.status = 'pushing'; emit();
    try {
      const existing = new Map();
      (await listOurs()).forEach(ev => {
        const key = ev.extendedProperties.private.ppKey;
        // Duplicados (ex.: duas abas) são apagados.
        if (existing.has(key)) existing.get(key).dupes.push(ev.id);
        else existing.set(key, { ev, dupes: [] });
      });
      const ops = [];
      desiredEvents().forEach(d => {
        const cur = existing.get(d.key);
        if (!cur) ops.push(() => D.request(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body(d)) }));
        else {
          existing.delete(d.key);
          cur.dupes.forEach(id => ops.push(() => D.request(`${API}/${id}`, { method: 'DELETE' })));
          const ce = cur.ev;
          const curSig = sig({ summary: ce.summary, description: ce.description, location: ce.location, start: ce.start.date ? { date: ce.start.date } : { dateTime: localDateTime(ce.start.dateTime) }, end: ce.end.date ? { date: ce.end.date } : { dateTime: localDateTime(ce.end.dateTime) } });
          if (curSig !== sig(d)) ops.push(() => D.request(`${API}/${ce.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body(d)) }));
        }
      });
      existing.forEach(({ ev, dupes }) => [ev.id, ...dupes].forEach(id => ops.push(() => D.request(`${API}/${id}`, { method: 'DELETE' }).catch(() => {}))));
      for (const op of ops) await op();   // em sequência, para não estourar a cota
      state.status = 'ok'; state.message = ''; state.lastPush = new Date().toISOString(); state.pushed = ops.length;
    } catch (e) {
      state.status = 'error'; state.message = e.message;
    }
    pushing = false;
    emit();
    if (again) { again = false; schedulePush(); }
  }

  // Converte um dateTime do Google para "AAAA-MM-DDTHH:MM" no fuso local.
  function localDateTime(dt) {
    const d = new Date(dt);
    const z = n => String(n).padStart(2, '0');
    return `${S.toISO(d)}T${z(d.getHours())}:${z(d.getMinutes())}`;
  }

  function schedulePush(delay = PUSH_DELAY) {
    if (!available() || !pushEnabled()) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, delay);
  }

  async function setPush(on) {
    if (on) { localStorage.setItem(LS_PUSH, '1'); await pushNow(); }
    else {
      localStorage.removeItem(LS_PUSH);
      clearTimeout(pushTimer);
    }
    emit();
  }

  // Tira da agenda todos os eventos criados pelo app.
  async function removeAll() {
    localStorage.removeItem(LS_PUSH);
    state.status = 'pushing'; emit();
    try {
      for (const ev of await listOurs()) await D.request(`${API}/${ev.id}`, { method: 'DELETE' }).catch(() => {});
      state.status = 'idle'; state.message = '';
    } catch (e) { state.status = 'error'; state.message = e.message; }
    emit();
  }

  // Qualquer mudança nos dados (sua ou da banda) atualiza a agenda.
  S.onChange(() => schedulePush());

  function reset() { months.clear(); clearTimeout(pushTimer); state.status = 'idle'; state.message = ''; }

  window.GCal = {
    available, pushEnabled, setPush, pushNow, removeAll, loadMonth, eventsFor, reset, schedulePush,
    refresh: (y, m) => loadMonth(y, m, { force: true }),
    get state() { return state; },
    onChange: fn => listeners.add(fn)
  };
})();
