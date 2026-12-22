// Interface do PlazaPlanner: rotas, telas e formulários.
(function () {
  const S = window.Store;
  const D = window.Drive;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const fmtDate = iso => { if (!iso) return '—'; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
  const fmtShort = iso => { if (!iso) return ''; const d = S.parseISO(iso); return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()].slice(0, 3).toLowerCase()}`; };
  const relDays = iso => {
    if (!iso) return '';
    const n = S.diffDays(S.todayISO(), iso);
    if (n === 0) return 'hoje';
    if (n === 1) return 'amanhã';
    if (n === -1) return 'ontem';
    return n > 0 ? `em ${n} dias` : `${-n} dias atrás`;
  };
  const fmtSize = b => { if (b == null) return ''; b = Number(b); if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(0) + ' KB'; if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB'; return (b / 1073741824).toFixed(1) + ' GB'; };

  function toast(msg, kind = '') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = `toast show ${kind}`;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.className = 'toast'; }, 3200);
  }

  // ---------- Modal de formulário ----------
  function openForm({ title, fields, values = {}, submitLabel = 'Salvar', onSubmit, extraButtons = [] }) {
    const dlg = $('#modal');
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = fields.map(f => fieldHTML(f, values[f.name])).join('');
    $('#modal-foot').innerHTML =
      extraButtons.map((b, i) => `<button type="button" class="btn ${b.cls || ''}" data-extra="${i}">${esc(b.label)}</button>`).join('') +
      `<span class="spacer"></span><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn primary">${esc(submitLabel)}</button>`;

    fields.forEach(f => f.onInput && $(`[name="${f.name}"]`, dlg).addEventListener('change', () => f.onInput(readForm(fields), dlg)));
    fields.forEach(f => f.onInput && f.onInput(readForm(fields), dlg));

    const form = $('#modal-form');
    form.onsubmit = (e) => {
      e.preventDefault();
      const vals = readForm(fields);
      const missing = fields.find(f => f.required && !vals[f.name]);
      if (missing) { toast(`Preencha: ${missing.label}`, 'error'); $(`[name="${missing.name}"]`, dlg).focus(); return; }
      if (onSubmit(vals) !== false) dlg.close();
    };
    $$('[data-extra]', dlg).forEach(b => b.onclick = () => { if (extraButtons[+b.dataset.extra].onClick() !== false) dlg.close(); });
    $$('[data-close]', dlg).forEach(b => b.onclick = () => dlg.close());
    dlg.showModal();
    const first = $('input, select, textarea', $('#modal-body'));
    if (first && window.matchMedia('(pointer: fine)').matches) first.focus();
  }

  function fieldHTML(f, v) {
    const id = `f-${f.name}`;
    const val = v == null ? (f.default == null ? '' : f.default) : v;
    const req = f.required ? ' <span class="req">*</span>' : '';
    if (f.type === 'textarea') return `<label class="field" data-field="${f.name}"><span>${esc(f.label)}${req}</span><textarea id="${id}" name="${f.name}" rows="3">${esc(val)}</textarea></label>`;
    if (f.type === 'select') return `<label class="field" data-field="${f.name}"><span>${esc(f.label)}${req}</span><select id="${id}" name="${f.name}">${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(val) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
    if (f.type === 'checks') return `<fieldset class="field checks" data-field="${f.name}"><legend>${esc(f.label)}</legend>${f.options.map(o => `<label class="check"><input type="checkbox" name="${f.name}" value="${esc(o.value)}" ${val && val[o.value] ? 'checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</fieldset>`;
    if (f.type === 'hint') return `<p class="hint" data-field="${f.name}">${f.html}</p>`;
    return `<label class="field" data-field="${f.name}"><span>${esc(f.label)}${req}</span><input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(val)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}></label>`;
  }

  function readForm(fields) {
    const dlg = $('#modal');
    const out = {};
    fields.forEach(f => {
      if (f.type === 'hint') return;
      if (f.type === 'checks') {
        out[f.name] = {};
        $$(`[name="${f.name}"]`, dlg).forEach(c => { out[f.name][c.value] = c.checked; });
      } else {
        const el = $(`[name="${f.name}"]`, dlg);
        out[f.name] = el ? el.value.trim() : '';
      }
    });
    return out;
  }

  function confirmDelete(what, onYes) {
    openForm({
      title: 'Confirmar exclusão',
      fields: [{ name: 'msg', type: 'hint', html: `Excluir <strong>${esc(what)}</strong>? Esta ação não pode ser desfeita.` }],
      submitLabel: 'Excluir',
      onSubmit: () => { onYes(); }
    });
    $('#modal-foot .primary').classList.add('danger');
  }

  // ---------- Formulários de cada entidade ----------
  function songForm(song = {}) {
    openForm({
      title: song.id ? 'Editar música' : 'Nova música',
      values: { ...song, stages: song.stages || {} },
      fields: [
        { name: 'title', label: 'Título', required: true, placeholder: 'Nome da música' },
        { name: 'startDate', label: 'Início', type: 'date', default: S.todayISO() },
        { name: 'dueDate', label: 'Previsão de entrega', type: 'date' },
        { name: 'stages', label: 'Estágios concluídos', type: 'checks', options: S.STAGES.map(s => ({ value: s.key, label: s.label })) },
        { name: 'notes', label: 'Notas', type: 'textarea' }
      ],
      onSubmit: v => {
        const saved = S.upsert('songs', { ...song, ...v });
        toast(song.id ? 'Música atualizada' : 'Música criada');
        if (!song.id && saved.dueDate) {
          setTimeout(() => offerStageActivities(saved), 150);
        }
      }
    });
  }

  function offerStageActivities(song) {
    openForm({
      title: 'Criar atividades por estágio?',
      fields: [{ name: 'msg', type: 'hint', html: `Posso criar uma atividade no kanban para cada estágio pendente de <strong>${esc(song.title)}</strong>, com a data prevista para cada um.` }],
      submitLabel: 'Criar atividades',
      onSubmit: () => { const n = S.generateStageActivities(song.id); toast(`${n} atividade(s) criada(s)`); }
    });
  }

  function showForm(show = {}) {
    openForm({
      title: show.id ? 'Editar show' : 'Novo show',
      values: show,
      fields: [
        { name: 'name', label: 'Nome', required: true, placeholder: 'Ex.: Show no Bar do Zé' },
        { name: 'date', label: 'Data', type: 'date', required: true },
        { name: 'time', label: 'Horário', type: 'time' },
        { name: 'venue', label: 'Local', placeholder: 'Opcional' },
        { name: 'notes', label: 'Notas', type: 'textarea' }
      ],
      onSubmit: v => { S.upsert('shows', { ...show, ...v }); toast(show.id ? 'Show atualizado' : 'Show criado'); }
    });
  }

  function memberForm(member = {}) {
    openForm({
      title: member.id ? 'Editar membro' : 'Novo membro',
      values: member,
      fields: [
        { name: 'name', label: 'Nome', required: true, placeholder: 'Ex.: Ana' },
        { name: 'role', label: 'Função', placeholder: 'Ex.: Voz, guitarra, produção' }
      ],
      extraButtons: member.id ? [{ label: 'Excluir', cls: 'ghost danger', onClick: () => { setTimeout(() => confirmDelete(member.name, () => { S.remove('members', member.id); toast('Membro excluído'); }), 50); } }] : [],
      onSubmit: v => { S.upsert('members', { ...member, ...v }); toast(member.id ? 'Membro atualizado' : 'Membro adicionado'); }
    });
  }

  function absenceForm(abs = {}) {
    const members = S.list('members');
    if (!members.length) { toast('Cadastre os membros na página Banda primeiro', 'error'); location.hash = '#/banda'; return; }
    openForm({
      title: abs.id ? 'Editar indisponibilidade' : 'Membro indisponível',
      values: { endDate: abs.startDate, ...abs },
      fields: [
        { name: 'memberId', label: 'Membro', type: 'select', required: true, options: members.map(m => ({ value: m.id, label: m.role ? `${m.name} (${m.role})` : m.name })) },
        { name: 'startDate', label: 'De', type: 'date', required: true, default: ui.calSelected },
        { name: 'endDate', label: 'Até (deixe igual para um dia só)', type: 'date', default: ui.calSelected },
        { name: 'reason', label: 'Motivo', placeholder: 'Opcional. Ex.: viagem, trabalho' }
      ],
      extraButtons: abs.id ? [{ label: 'Excluir', cls: 'ghost danger', onClick: () => { S.remove('absences', abs.id); toast('Indisponibilidade excluída'); } }] : [],
      onSubmit: v => {
        if (v.endDate && v.endDate < v.startDate) { toast('A data final é antes da inicial', 'error'); return false; }
        S.upsert('absences', { ...abs, ...v, endDate: v.endDate || v.startDate });
        toast(abs.id ? 'Indisponibilidade atualizada' : 'Indisponibilidade adicionada');
      }
    });
  }

  function relationValue(a) {
    if (a.relType === 'song' && a.relId) return `song:${a.relId}`;
    if (a.relType === 'show' && a.relId) return `show:${a.relId}`;
    return 'none';
  }

  function activityForm(act = {}) {
    const relOptions = [{ value: 'none', label: 'Não relacionada' }]
      .concat(S.list('songs').map(s => ({ value: `song:${s.id}`, label: `♫ ${s.title}` })))
      .concat(S.list('shows').map(s => ({ value: `show:${s.id}`, label: `★ ${s.name} (${fmtDate(s.date)})` })));
    openForm({
      title: act.id ? 'Editar atividade' : 'Nova atividade',
      values: { ...act, rel: act.rel || relationValue(act), status: act.status || 'todo' },
      fields: [
        { name: 'title', label: 'Título', required: true, placeholder: 'O que precisa ser feito?' },
        { name: 'rel', label: 'Relacionada a', type: 'select', options: relOptions, onInput: toggleStage },
        { name: 'stage', label: 'Estágio da música', type: 'select', options: [{ value: '', label: 'Nenhum' }].concat(S.STAGES.map(s => ({ value: s.key, label: s.label }))) },
        { name: 'assigneeId', label: 'Responsável', type: 'select', options: [{ value: '', label: 'Ninguém' }].concat(S.list('members').map(m => ({ value: m.id, label: m.role ? `${m.name} (${m.role})` : m.name }))) },
        { name: 'status', label: 'Status', type: 'select', options: S.STATUSES.map(s => ({ value: s.key, label: s.label })) },
        { name: 'dueDate', label: 'Prazo', type: 'date' },
        { name: 'description', label: 'Descrição', type: 'textarea' }
      ],
      onSubmit: v => {
        const [relType, relId] = v.rel === 'none' ? ['none', ''] : v.rel.split(':');
        const item = { ...act, title: v.title, relType, relId: relId || '', stage: relType === 'song' ? v.stage : '', status: v.status, dueDate: v.dueDate, description: v.description, assigneeId: v.assigneeId };
        delete item.rel;
        S.upsert('activities', item);
        toast(act.id ? 'Atividade atualizada' : 'Atividade criada');
      }
    });
    function toggleStage(vals, dlg) {
      const wrap = $('[data-field="stage"]', dlg);
      wrap.style.display = vals.rel && vals.rel.startsWith('song:') ? '' : 'none';
    }
  }

  // ---------- Rotas ----------
  const ui = {
    calMonth: null, calSelected: S.todayISO(),
    kanbanFilter: 'all', actFilter: 'all', actStatus: 'all',
    driveTab: 'app', driveStack: [], driveSearch: '', driveFiles: null, driveLoading: false
  };
  const routes = {
    painel: { title: 'Painel', render: renderDashboard },
    calendario: { title: 'Calendário', render: renderCalendar },
    kanban: { title: 'Kanban', render: renderKanban },
    musicas: { title: 'Músicas', render: renderSongs },
    shows: { title: 'Shows', render: renderShows },
    atividades: { title: 'Atividades', render: renderActivities },
    banda: { title: 'Banda', render: renderBand },
    drive: { title: 'Google Drive', render: renderDrive }
  };
  const currentRoute = () => (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'painel';

  function render() {
    const name = routes[currentRoute()] ? currentRoute() : 'painel';
    const r = routes[name];
    $('#page-title').textContent = r.title;
    $('#page-actions').innerHTML = '';
    $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === name));
    document.title = `${r.title} · ${S.bandName() || 'PlazaPlanner'}`;
    $('.brand-name').innerHTML = `PlazaPlanner${S.bandName() ? `<small>${esc(S.bandName())}</small>` : ''}`;
    r.render($('#view'), $('#page-actions'));
    renderAccount();
    syncBadge();
  }

  function addAction(container, label, onClick, cls = 'primary') {
    const b = document.createElement('button');
    b.className = `btn ${cls}`;
    b.innerHTML = label;
    b.onclick = onClick;
    container.appendChild(b);
    return b;
  }

  function progressBar(p) {
    return `<div class="progress" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><div style="width:${p}%"></div></div>`;
  }

  // ---------- Painel ----------
  function renderDashboard(view, actions) {
    addAction(actions, '+ Atividade', () => activityForm());
    const songs = S.list('songs');
    const acts = S.list('activities');
    const today = S.todayISO();
    const upcomingShows = S.list('shows').filter(s => s.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    const pending = acts.filter(a => a.status !== 'done');
    const late = pending.filter(a => a.dueDate && a.dueDate < today);
    const events = S.calendarEvents().filter(e => e.date >= today && e.date <= S.addDays(today, 21)).slice(0, 8);
    const avg = songs.length ? Math.round(songs.reduce((a, s) => a + S.songProgress(s), 0) / songs.length) : 0;

    view.innerHTML = `
      <div class="stats">
        <div class="stat"><span class="stat-n">${songs.length}</span><span class="stat-l">Músicas · ${avg}% em média</span></div>
        <div class="stat"><span class="stat-n">${upcomingShows.length}</span><span class="stat-l">Próximos shows</span></div>
        <div class="stat"><span class="stat-n">${pending.length}</span><span class="stat-l">Atividades abertas</span></div>
        <div class="stat ${late.length ? 'warn' : ''}"><span class="stat-n">${late.length}</span><span class="stat-l">Atrasadas</span></div>
      </div>
      <div class="grid-2">
        <section class="card">
          <h3>Músicas</h3>
          ${songs.length ? songs.map(s => {
            const p = S.songProgress(s); const nx = S.nextStage(s);
            return `<a class="song-row" href="#/musicas"><div class="song-row-top"><strong>${esc(s.title)}</strong><span>${p}%</span></div>${progressBar(p)}
              <small class="muted">${nx ? `Próximo: ${esc(nx.label)}${nx.date ? ` até ${fmtShort(nx.date)}` : ''}` : 'Concluída'}${s.dueDate ? ` · entrega ${fmtDate(s.dueDate)}` : ''}</small></a>`;
          }).join('') : empty('Nenhuma música ainda.')}
        </section>
        <section class="card">
          <h3>Próximas 3 semanas</h3>
          ${events.length ? `<ul class="event-list">${events.map(eventItem).join('')}</ul>` : empty('Nada agendado.')}
        </section>
      </div>`;
    bindEventClicks(view);
  }

  const empty = msg => `<p class="empty">${esc(msg)}</p>`;
  const TYPE_LABEL = { show: 'Show', entrega: 'Entrega', gravacao: 'Gravação', atividade: 'Atividade', google: 'Google Agenda', indisponivel: 'Indisponível' };
  function eventItem(e) {
    const attrs = e.ref ? `data-col="${e.ref.col}" data-id="${e.ref.id}"` : `data-link="${esc(e.link || '')}"`;
    return `<li class="event ev-${e.type}" ${attrs} tabindex="0">
      <span class="event-date">${fmtShort(e.date)}<small>${relDays(e.date)}</small></span>
      <span class="event-body"><span class="tag tag-${e.type}">${TYPE_LABEL[e.type]}</span> ${esc(e.title)}${e.sub ? `<small>${esc(e.sub)}</small>` : ''}</span></li>`;
  }
  function bindEventClicks(root) {
    $$('.event', root).forEach(li => {
      const open = () => li.dataset.link !== undefined
        ? (li.dataset.link && window.open(li.dataset.link, '_blank', 'noopener'))
        : editRef(li.dataset.col, li.dataset.id);
      li.onclick = open;
      li.onkeydown = e => { if (e.key === 'Enter') open(); };
    });
  }
  function editRef(col, id) {
    const item = S.get(col, id);
    if (!item) return;
    if (col === 'absences') absenceForm(item);
    else if (col === 'songs') songForm(item);
    else if (col === 'shows') showForm(item);
    else activityForm(item);
  }

  // ---------- Calendário ----------
  function renderCalendar(view, actions) {
    addAction(actions, '+ Indisponível', () => absenceForm(), 'ghost');
    addAction(actions, '+ Show', () => showForm({ date: ui.calSelected }), 'ghost');
    addAction(actions, '+ Atividade', () => activityForm({ dueDate: ui.calSelected }));
    if (!ui.calMonth) { const d = S.parseISO(ui.calSelected); ui.calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
    const y = ui.calMonth.getFullYear(), m = ui.calMonth.getMonth();
    const first = new Date(y, m, 1);
    const start = new Date(y, m, 1 - first.getDay());
    GCal.loadMonth(y, m);
    const events = S.calendarEvents().concat(GCal.eventsFor(y, m)).sort((a, b) => a.date.localeCompare(b.date));
    const byDate = {};
    events.forEach(e => (byDate[e.date] = byDate[e.date] || []).push(e));
    const today = S.todayISO();

    let cells = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const iso = S.toISO(d);
      const evs = byDate[iso] || [];
      const out = d.getMonth() !== m;
      if (i === 35 && out) break;
      cells += `<button class="cal-cell ${out ? 'out' : ''} ${iso === today ? 'today' : ''} ${iso === ui.calSelected ? 'selected' : ''}" data-date="${iso}">
        <span class="cal-day">${d.getDate()}</span>
        <span class="cal-items">${evs.slice(0, 3).map(e => `<span class="cal-pill ev-${e.type}" title="${esc(e.title)}">${esc(e.title)}</span>`).join('')}${evs.length > 3 ? `<span class="cal-more">+${evs.length - 3}</span>` : ''}</span>
        <span class="cal-dots">${evs.slice(0, 4).map(e => `<i class="dot ev-${e.type}"></i>`).join('')}</span>
      </button>`;
    }
    const sel = byDate[ui.calSelected] || [];
    view.innerHTML = `
      <div class="cal-head">
        <button class="icon-btn" data-nav="-1" aria-label="Mês anterior">‹</button>
        <h2>${MONTHS[m]} ${y}</h2>
        <button class="icon-btn" data-nav="1" aria-label="Próximo mês">›</button>
        <button class="btn ghost small" data-nav="0">Hoje</button>
      </div>
      <div class="legend">
        <span><i class="dot ev-show"></i>Show</span><span><i class="dot ev-entrega"></i>Entrega de música</span>
        <span><i class="dot ev-gravacao"></i>Prazo de gravação</span><span><i class="dot ev-atividade"></i>Atividade</span><span><i class="dot ev-indisponivel"></i>Membro indisponível</span>${GCal.available() ? '<span><i class="dot ev-google"></i>Google Agenda</span>' : ''}
      </div>
      ${gcalCard()}
      <div class="cal-grid">${WEEKDAYS.map(w => `<div class="cal-wd">${w}</div>`).join('')}${cells}</div>
      <section class="card cal-detail">
        <h3>${fmtDate(ui.calSelected)} <small class="muted">${relDays(ui.calSelected)}</small></h3>
        ${sel.length ? `<ul class="event-list">${sel.map(eventItem).join('')}</ul>` : empty('Nada neste dia.')}
      </section>`;
    $$('[data-nav]', view).forEach(b => b.onclick = () => {
      const n = +b.dataset.nav;
      if (n === 0) { const t = new Date(); ui.calMonth = new Date(t.getFullYear(), t.getMonth(), 1); ui.calSelected = S.todayISO(); }
      else ui.calMonth = new Date(y, m + n, 1);
      render();
    });
    $$('.cal-cell', view).forEach(c => c.onclick = () => {
      ui.calSelected = c.dataset.date;
      const d = S.parseISO(c.dataset.date);
      if (d.getMonth() !== m) ui.calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
      render();
      if (window.innerWidth < 760) $('.cal-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    bindGcalCard(view);
    bindEventClicks(view);
  }

  // ---------- Google Agenda ----------
  function gcalCard() {
    if (isDemo()) return '';
    if (!GCal.available()) {
      return `<div class="gcal-bar"><span>📅 Veja seus compromissos do Google Agenda aqui e mande os eventos da banda para a sua agenda.</span>
        <button class="btn small primary" data-gcal="connect">Conectar Google Agenda</button></div>`;
    }
    const st = GCal.state;
    const on = GCal.pushEnabled();
    const info = st.status === 'pushing' ? 'Atualizando sua agenda…'
      : st.status === 'error' ? `⚠ ${esc(st.message)}`
      : on && st.lastPush ? `Agenda atualizada às ${new Date(st.lastPush).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '';
    return `<div class="gcal-bar">
      <label class="switch"><input type="checkbox" data-gcal="push" ${on ? 'checked' : ''}><span></span>
        Enviar shows, entregas, gravações e prazos para o meu Google Agenda</label>
      <small class="muted">${info}</small>
      <span class="spacer"></span>
      <button class="btn small ghost" data-gcal="refresh">↻</button>
      <button class="btn small ghost danger" data-gcal="remove" title="Apaga da sua agenda os eventos criados pelo app">Remover da agenda</button>
    </div>`;
  }

  function bindGcalCard(view) {
    $$('[data-gcal]', view).forEach(el => {
      const k = el.dataset.gcal;
      if (k === 'connect') el.onclick = async () => {
        try { await D.signIn(); if (!GCal.available()) throw new Error('A permissão do Google Agenda não foi concedida.'); toast('Google Agenda conectado'); render(); }
        catch (e) { toast(e.message, 'error'); }
      };
      if (k === 'push') el.onchange = async () => { await GCal.setPush(el.checked); toast(el.checked ? 'Eventos da banda enviados para a sua agenda' : 'Envio para a agenda desligado'); };
      if (k === 'refresh') el.onclick = () => { GCal.refresh(ui.calMonth.getFullYear(), ui.calMonth.getMonth()); if (GCal.pushEnabled()) GCal.pushNow(); };
      if (k === 'remove') el.onclick = () => confirmDelete('da sua agenda todos os eventos criados pelo PlazaPlanner', async () => { await GCal.removeAll(); toast('Eventos do app removidos da sua agenda'); render(); });
    });
  }

  // ---------- Kanban ----------
  function filterOptions(current) {
    const opts = [
      ['all', 'Todas'], ['songs', 'Só músicas'], ['shows', 'Só shows'], ['none', 'Não relacionadas']
    ].map(([v, l]) => `<option value="${v}" ${current === v ? 'selected' : ''}>${l}</option>`);
    S.list('songs').forEach(s => opts.push(`<option value="song:${s.id}" ${current === 'song:' + s.id ? 'selected' : ''}>♫ ${esc(s.title)}</option>`));
    S.list('shows').forEach(s => opts.push(`<option value="show:${s.id}" ${current === 'show:' + s.id ? 'selected' : ''}>★ ${esc(s.name)}</option>`));
    S.list('members').forEach(m => opts.push(`<option value="member:${m.id}" ${current === 'member:' + m.id ? 'selected' : ''}>👤 ${esc(m.name)}</option>`));
    return opts.join('');
  }
  function applyFilter(acts, f) {
    if (f === 'all') return acts;
    if (f === 'songs') return acts.filter(a => a.relType === 'song');
    if (f === 'shows') return acts.filter(a => a.relType === 'show');
    if (f === 'none') return acts.filter(a => a.relType === 'none' || !a.relType);
    const [t, id] = f.split(':');
    if (t === 'member') return acts.filter(a => a.assigneeId === id);
    return acts.filter(a => a.relType === t && a.relId === id);
  }

  function renderKanban(view, actions) {
    addAction(actions, '+ Atividade', () => {
      const f = ui.kanbanFilter;
      activityForm(f.startsWith('member:') ? { assigneeId: f.slice(7) } : f.includes(':') ? { rel: f } : {});
    });
    const acts = applyFilter(S.list('activities'), ui.kanbanFilter);
    const today = S.todayISO();
    view.innerHTML = `
      <div class="toolbar"><label class="inline">Filtrar <select id="kfilter">${filterOptions(ui.kanbanFilter)}</select></label></div>
      <div class="kanban">
        ${S.STATUSES.map((st, si) => {
          const items = acts.filter(a => (a.status || 'todo') === st.key).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
          return `<section class="kcol" data-status="${st.key}">
            <header class="kcol-head"><h3>${st.label}</h3><span class="count">${items.length}</span></header>
            <div class="kcol-body">
              ${items.map(a => `<article class="kcard ${a.dueDate && a.dueDate < today && st.key !== 'done' ? 'late' : ''}" draggable="true" data-id="${a.id}">
                <div class="kcard-title">${esc(a.title)}</div>
                <div class="kcard-meta">
                  ${S.relationLabel(a) ? `<span class="tag ${a.relType === 'song' ? 'tag-entrega' : 'tag-show'}">${esc(S.relationLabel(a))}</span>` : '<span class="tag">Livre</span>'}
                  ${a.stage ? `<span class="tag tag-gravacao">${esc((S.STAGES.find(s => s.key === a.stage) || {}).label || '')}</span>` : ''}
                  ${a.dueDate ? `<span class="due">⏱ ${fmtShort(a.dueDate)}</span>` : ''}
                  ${S.memberName(a.assigneeId) ? `<span class="who">👤 ${esc(S.memberName(a.assigneeId))}</span>` : ''}
                </div>
                <div class="kcard-move">
                  <button class="icon-btn small" data-move="${si - 1}" ${si === 0 ? 'disabled' : ''} aria-label="Mover para a esquerda">‹</button>
                  <button class="icon-btn small" data-edit aria-label="Editar">✎</button>
                  <button class="icon-btn small" data-move="${si + 1}" ${si === S.STATUSES.length - 1 ? 'disabled' : ''} aria-label="Mover para a direita">›</button>
                </div>
              </article>`).join('') || '<p class="empty small">Arraste cards para cá</p>'}
            </div>
          </section>`;
        }).join('')}
      </div>`;

    $('#kfilter').onchange = e => { ui.kanbanFilter = e.target.value; render(); };
    $$('.kcard', view).forEach(card => {
      const id = card.dataset.id;
      card.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', id); card.classList.add('dragging'); });
      card.addEventListener('dragend', () => card.classList.remove('dragging'));
      $$('[data-move]', card).forEach(b => b.onclick = ev => { ev.stopPropagation(); S.moveActivity(id, S.STATUSES[+b.dataset.move].key); });
      $('[data-edit]', card).onclick = ev => { ev.stopPropagation(); activityForm(S.get('activities', id)); };
      card.ondblclick = () => activityForm(S.get('activities', id));
    });
    $$('.kcol', view).forEach(col => {
      col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', e => {
        e.preventDefault(); col.classList.remove('over');
        const id = e.dataTransfer.getData('text/plain');
        if (id) S.moveActivity(id, col.dataset.status);
      });
    });
  }

  // ---------- Músicas ----------
  function renderSongs(view, actions) {
    addAction(actions, '+ Música', () => songForm());
    const songs = S.list('songs').slice().sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    view.innerHTML = songs.length ? `<div class="cards">${songs.map(s => {
      const p = S.songProgress(s);
      const fc = S.songForecast(s);
      const acts = S.list('activities').filter(a => a.relType === 'song' && a.relId === s.id);
      const open = acts.filter(a => a.status !== 'done').length;
      return `<article class="card song" data-id="${s.id}">
        <header class="song-head">
          <div><h3>${esc(s.title)}</h3><small class="muted">Entrega: ${fmtDate(s.dueDate)}${s.dueDate ? ` (${relDays(s.dueDate)})` : ''} · ${open} atividade(s) aberta(s)</small></div>
          <div class="pct ${p === 100 ? 'full' : ''}">${p}%</div>
        </header>
        ${progressBar(p)}
        <ul class="stages">
          ${S.STAGES.map(st => {
            const f = fc[st.key];
            return `<li class="stage ${f.done ? 'done' : ''} ${f.late ? 'late' : ''}">
              <label><input type="checkbox" data-stage="${st.key}" ${f.done ? 'checked' : ''}><span>${st.label}</span></label>
              <small>${f.done ? 'feito' : f.date ? `até ${fmtShort(f.date)}` : 'sem prazo'}</small></li>`;
          }).join('')}
        </ul>
        ${s.notes ? `<p class="notes">${esc(s.notes)}</p>` : ''}
        ${isDemo() ? '' : `<div class="song-folder">${s.driveFolderId
          ? `<button class="link" data-act="files" title="Ver arquivos">📁 ${esc(s.driveFolderPath || s.driveFolderName || 'Pasta no Drive')}</button><button class="btn small ghost" data-act="files">Arquivos</button><button class="btn small ghost" data-act="pick">Trocar pasta</button>`
          : `<span class="muted">Sem pasta no Drive</span><button class="btn small ghost" data-act="pick">📁 Escolher pasta</button><button class="btn small ghost" data-act="drive">+ Criar pasta</button>`}</div>`}
        <footer class="card-actions">
          <button class="btn small ghost" data-act="kanban">Ver no kanban</button>
          <button class="btn small ghost" data-act="gen">Gerar atividades</button>
          <span class="spacer"></span>
          <button class="btn small ghost" data-act="edit">Editar</button>
          <button class="btn small ghost danger" data-act="del">Excluir</button>
        </footer>
      </article>`;
    }).join('')}</div>
    <p class="hint">A previsão distribui os estágios pendentes entre hoje e a data de entrega. Letra e melodia contam com o dobro do tempo dos outros estágios.</p>`
      : empty('Nenhuma música cadastrada. Clique em "+ Música" para começar.');

    $$('.song', view).forEach(card => {
      const id = card.dataset.id;
      const song = S.get('songs', id);
      $$('[data-stage]', card).forEach(c => c.onchange = () => S.setStage(id, c.dataset.stage, c.checked));
      $$('[data-act]', card).forEach(b => b.onclick = () => {
        const a = b.dataset.act;
        if (a === 'edit') songForm(song);
        if (a === 'del') confirmDelete(song.title, () => { S.remove('songs', id); toast('Música excluída'); });
        if (a === 'gen') { const n = S.generateStageActivities(id); toast(n ? `${n} atividade(s) criada(s)` : 'Todos os estágios pendentes já têm atividade'); }
        if (a === 'kanban') { ui.kanbanFilter = `song:${id}`; location.hash = '#/kanban'; }
        if (a === 'drive') createSongFolder(song);
        if (a === 'pick') chooseSongFolder(song);
        if (a === 'files') openFolderPanel({ id: song.driveFolderId, name: song.driveFolderName || song.title }, `Arquivos de "${song.title}"`);
      });
    });
  }

  // ---------- Shows ----------
  function renderShows(view, actions) {
    addAction(actions, '+ Show', () => showForm());
    const today = S.todayISO();
    const shows = S.list('shows').slice().sort((a, b) => a.date.localeCompare(b.date));
    const upcoming = shows.filter(s => s.date >= today);
    const past = shows.filter(s => s.date < today).reverse();
    const card = s => {
      const acts = S.list('activities').filter(a => a.relType === 'show' && a.relId === s.id);
      const done = acts.filter(a => a.status === 'done').length;
      const d = S.parseISO(s.date);
      return `<article class="card show" data-id="${s.id}">
        <div class="show-date"><span>${String(d.getDate()).padStart(2, '0')}</span><small>${MONTHS[d.getMonth()].slice(0, 3)}</small></div>
        <div class="show-body">
          <h3>${esc(s.name)}</h3>
          <small class="muted">${[fmtDate(s.date), s.time, s.venue].filter(Boolean).map(esc).join(' · ')} · ${relDays(s.date)}</small>
          <ul class="mini-acts">${acts.map(a => `<li class="${a.status}">${a.status === 'done' ? '✓' : '○'} ${esc(a.title)}</li>`).join('')}</ul>
          ${acts.length ? `<small class="muted">${done}/${acts.length} atividades concluídas</small>` : ''}
          <div class="card-actions">
            <button class="btn small ghost" data-act="add">+ Atividade</button>
            <button class="btn small ghost" data-act="drive">☁ Pasta no Drive</button>
            <span class="spacer"></span>
            <button class="btn small ghost" data-act="edit">Editar</button>
            <button class="btn small ghost danger" data-act="del">Excluir</button>
          </div>
        </div>
      </article>`;
    };
    view.innerHTML = `
      <h3 class="section-title">Próximos</h3>
      ${upcoming.length ? `<div class="cards">${upcoming.map(card).join('')}</div>` : empty('Nenhum show marcado.')}
      ${past.length ? `<h3 class="section-title">Anteriores</h3><div class="cards past">${past.map(card).join('')}</div>` : ''}`;
    $$('.show', view).forEach(c => {
      const id = c.dataset.id; const show = S.get('shows', id);
      $$('[data-act]', c).forEach(b => b.onclick = () => {
        const a = b.dataset.act;
        if (a === 'edit') showForm(show);
        if (a === 'del') confirmDelete(show.name, () => { S.remove('shows', id); toast('Show excluído'); });
        if (a === 'add') activityForm({ rel: `show:${id}` });
        if (a === 'drive') openItemFolder('Shows', show, 'shows', `${show.date} ${show.name}`);
      });
    });
  }

  // ---------- Atividades (lista) ----------
  function renderActivities(view, actions) {
    addAction(actions, '+ Atividade', () => activityForm());
    const today = S.todayISO();
    let acts = applyFilter(S.list('activities'), ui.actFilter);
    if (ui.actStatus !== 'all') acts = acts.filter(a => a.status === ui.actStatus);
    acts = acts.slice().sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    view.innerHTML = `
      <div class="toolbar">
        <label class="inline">Relação <select id="afilter">${filterOptions(ui.actFilter)}</select></label>
        <label class="inline">Status <select id="astatus"><option value="all">Todos</option>${S.STATUSES.map(s => `<option value="${s.key}" ${ui.actStatus === s.key ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
      </div>
      ${acts.length ? `<div class="table">
        <div class="tr th"><span>Atividade</span><span>Relação · responsável</span><span>Prazo</span><span>Status</span><span></span></div>
        ${acts.map(a => `<div class="tr ${a.status}" data-id="${a.id}">
          <span class="td-title">${esc(a.title)}${a.description ? `<small>${esc(a.description)}</small>` : ''}</span>
          <span>${esc(S.relationLabel(a)) || '<span class="muted">Livre</span>'}${S.memberName(a.assigneeId) ? `<small class="who">👤 ${esc(S.memberName(a.assigneeId))}</small>` : ''}</span>
          <span class="${a.dueDate && a.dueDate < today && a.status !== 'done' ? 'late-text' : ''}">${a.dueDate ? fmtDate(a.dueDate) : '—'}</span>
          <span><select data-status aria-label="Status">${S.STATUSES.map(s => `<option value="${s.key}" ${a.status === s.key ? 'selected' : ''}>${s.label}</option>`).join('')}</select></span>
          <span class="row-actions"><button class="icon-btn small" data-edit aria-label="Editar">✎</button><button class="icon-btn small danger" data-del aria-label="Excluir">🗑</button></span>
        </div>`).join('')}
      </div>` : empty('Nenhuma atividade com esses filtros.')}`;
    $('#afilter').onchange = e => { ui.actFilter = e.target.value; render(); };
    $('#astatus').onchange = e => { ui.actStatus = e.target.value; render(); };
    $$('.tr[data-id]', view).forEach(r => {
      const id = r.dataset.id; const a = S.get('activities', id);
      $('[data-status]', r).onchange = e => S.moveActivity(id, e.target.value);
      $('[data-edit]', r).onclick = () => activityForm(a);
      $('[data-del]', r).onclick = () => confirmDelete(a.title, () => { S.remove('activities', id); toast('Atividade excluída'); });
    });
  }

  // ---------- Banda ----------
  function renderBand(view, actions) {
    addAction(actions, '+ Membro', () => memberForm());
    const members = S.list('members');
    const today = S.todayISO();
    const acts = S.list('activities');
    view.innerHTML = `
      <section class="card band-name">
        <form id="band-form" class="band-form">
          <label class="field"><span>Nome da banda</span><input type="text" name="band" value="${esc(S.bandName())}" placeholder="Como a banda se chama?"></label>
          <button class="btn primary">Salvar</button>
        </form>
      </section>
      <h3 class="section-title">Membros (${members.length})</h3>
      ${members.length ? `<div class="cards members-grid">${members.map(m => {
        const open = acts.filter(a => a.assigneeId === m.id && a.status !== 'done');
        const away = S.list('absences').filter(x => x.memberId === m.id && (x.endDate || x.startDate) >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
        return `<article class="card member" data-id="${m.id}">
          <div class="member-head">
            <span class="member-avatar">${esc(m.name.trim().charAt(0).toUpperCase() || '?')}</span>
            <div><h3>${esc(m.name)}</h3><small class="muted">${esc(m.role || 'Sem função definida')}</small></div>
          </div>
          <ul class="member-info">
            <li>${open.length ? `${open.length} atividade(s) aberta(s)` : 'Nenhuma atividade aberta'}</li>
            ${away.map(x => `<li class="away" data-abs="${x.id}">🚫 Indisponível ${x.endDate && x.endDate !== x.startDate ? `de ${fmtDate(x.startDate)} a ${fmtDate(x.endDate)}` : `em ${fmtDate(x.startDate)}`}${x.reason ? ` · ${esc(x.reason)}` : ''}</li>`).join('')}
          </ul>
          <div class="card-actions">
            <button class="btn small ghost" data-act="tasks">Ver atividades</button>
            <button class="btn small ghost" data-act="away">+ Indisponível</button>
            <span class="spacer"></span>
            <button class="btn small ghost" data-act="edit">Editar</button>
            <button class="btn small ghost danger" data-act="del">Excluir</button>
          </div>
        </article>`;
      }).join('')}</div>` : empty('Nenhum membro ainda. Clique em "+ Membro" para adicionar.')}`;
    $('#band-form').onsubmit = e => { e.preventDefault(); S.setBandName($('[name=band]', e.target).value.trim()); toast('Nome da banda salvo'); };
    $$('.member', view).forEach(card => {
      const id = card.dataset.id; const m = S.get('members', id);
      $$('[data-act]', card).forEach(b => b.onclick = () => {
        const a = b.dataset.act;
        if (a === 'edit') memberForm(m);
        if (a === 'del') confirmDelete(m.name, () => { S.remove('members', id); toast('Membro excluído'); });
        if (a === 'away') absenceForm({ memberId: id, startDate: S.todayISO(), endDate: S.todayISO() });
        if (a === 'tasks') { ui.kanbanFilter = `member:${id}`; location.hash = '#/kanban'; }
      });
      $$('[data-abs]', card).forEach(li => li.onclick = () => absenceForm(S.get('absences', li.dataset.abs)));
    });
  }

  // ---------- Login e conta Google ----------
  const DEMO_KEY = 'plazaplanner:demo';
  const isDemo = () => !D.configured() && sessionStorage.getItem(DEMO_KEY) === '1';
  const appReady = () => isDemo() || Boolean(D.isSignedIn() && Sync.state.folder && Sync.state.status !== 'loading');
  const ROOT_NAME = (window.APP_CONFIG && window.APP_CONFIG.ROOT_FOLDER_NAME) || 'ComposePlanner';
  const login = { step: 'start', error: '', folders: [] };

  function renderAccount() {
    const el = $('#account');
    if (isDemo()) {
      el.innerHTML = `<button class="account-hint" id="leave-demo">Modo demonstração · sair</button>`;
      $('#leave-demo').onclick = () => { sessionStorage.removeItem(DEMO_KEY); boot(); };
      return;
    }
    const u = D.user || {};
    el.innerHTML = `<div class="account-user">${u.picture ? `<img src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : '<span class="avatar">G</span>'}
      <span class="account-name">${esc(u.name || 'Conectado')}<small>${esc(u.email || '')}</small></span>
      <button class="btn small ghost" id="signout">Sair</button></div>`;
    $('#signout').onclick = signOut;
  }

  function signOut() {
    const leave = () => {
      Sync.stop({ forget: true });
      GCal.reset();
      D.signOut();
      ui.driveFiles = null; ui.driveStack = [];
      login.step = 'start';
      boot();
    };
    if (Sync.hasPending) {
      Sync.saveNow().then(leave);
    } else leave();
  }

  function syncBadge() {
    const el = $('#sync-status');
    if (!el) return;
    if (isDemo()) { el.innerHTML = '<span class="sync sync-demo">Só neste navegador</span>'; return; }
    const st = Sync.state;
    const map = {
      saving: ['sync-saving', '☁ Salvando…'],
      saved: ['sync-saved', '☁ Salvo no Drive'],
      error: ['sync-error', '⚠ Erro ao salvar · tentar de novo'],
      loading: ['sync-saving', '☁ Carregando…'],
      idle: ['', '']
    };
    const [cls, label] = map[st.status] || map.idle;
    const title = st.status === 'error' ? st.message : st.lastSavedAt ? `Última gravação: ${new Date(st.lastSavedAt).toLocaleString('pt-BR')}${st.lastEditor ? ' por ' + st.lastEditor : ''}` : '';
    el.innerHTML = label ? `<button class="sync ${cls}" title="${esc(title)}">${label}</button>` : '';
    const b = $('button', el);
    if (b) b.onclick = () => Sync.saveNow();
  }

  const googleIcon = () => '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  // Tela de login: aparece antes de tudo enquanto não houver conta Google conectada.
  function renderLogin() {
    const el = $('#login');
    const brand = `<div class="login-brand"><span class="brand-mark big">♪</span><h1>PlazaPlanner</h1><p>Planeje, organize e compartilhe as composições da banda.</p></div>`;
    let body = '';
    if (!D.configured()) {
      body = `<p class="login-text">O login com Google ainda não está configurado neste endereço (falta o <code>GOOGLE_CLIENT_ID</code>). Veja o README para configurar.</p>
        <button class="btn ghost big" id="demo">Usar modo demonstração</button>
        <p class="login-small">No modo demonstração os dados ficam só neste navegador.</p>`;
    } else if (login.step === 'working') {
      body = `<div class="spinner" aria-hidden="true"></div><p class="login-text">${esc(Sync.state.message || 'Conectando…')}</p>`;
    } else if (login.step === 'choose') {
      body = `<p class="login-text">Encontrei mais de uma pasta <strong>${esc(ROOT_NAME)}</strong> no seu Drive. Qual é a da sua banda?</p>
        <ul class="folder-choices">${login.folders.map((f, i) => `<li><button class="btn ghost" data-folder="${i}">📁 <span>${esc(f.name)}<small>${f.ownedByMe ? 'Sua' : 'De ' + esc((f.owners && f.owners[0] && (f.owners[0].displayName || f.owners[0].emailAddress)) || 'outra pessoa')}${f.modifiedTime ? ' · alterada em ' + new Date(f.modifiedTime).toLocaleDateString('pt-BR') : ''}</small></span></button></li>`).join('')}</ul>`;
    } else {
      body = `<p class="login-text">Entre com sua conta Google. O app usa a pasta <strong>${esc(ROOT_NAME)}</strong> do seu Drive para guardar os dados e os arquivos da banda. Se ela ainda não existir, ela é criada agora.</p>
        <button class="btn google big" id="google-login">${googleIcon()} Entrar com Google</button>
        ${login.error ? `<p class="login-error">${esc(login.error)}</p>` : ''}
        <p class="login-small">Se alguém da banda já compartilhou a pasta ${esc(ROOT_NAME)} com você, o app usa a dela.</p>`;
    }
    el.innerHTML = `<div class="login-card">${brand}${body}</div>`;
    const demo = $('#demo');
    if (demo) demo.onclick = () => { sessionStorage.setItem(DEMO_KEY, '1'); boot(); };
    const g = $('#google-login');
    if (g) g.onclick = doSignIn;
    $$('[data-folder]', el).forEach(b => b.onclick = () => connect(login.folders[+b.dataset.folder].id));
  }

  async function doSignIn() {
    login.error = '';
    try {
      await D.signIn();
      await afterSignIn();
    } catch (e) {
      login.step = 'start'; login.error = e.message; boot();
    }
  }

  async function afterSignIn() {
    login.step = 'working'; renderLogin();
    if (!D.getRootId()) {
      const folders = await D.findAppFolders();
      if (folders.length > 1) { login.folders = folders; login.step = 'choose'; renderLogin(); return; }
      if (folders.length === 1) D.setRootId(folders[0].id);
    }
    await connect();
  }

  async function connect(folderId) {
    login.step = 'working'; renderLogin();
    try {
      await Sync.start(folderId);
      login.step = 'start';
      boot();
      GCal.schedulePush(0);
    } catch (e) {
      login.step = 'start'; login.error = e.message; boot();
    }
  }

  // Decide entre a tela de login e o app.
  function boot() {
    const ready = appReady();
    $('#login').hidden = ready;
    $('.app').hidden = !ready;
    if (ready) render(); else renderLogin();
  }

  // ---------- Painel de arquivos (visualizador, seletor de pasta, arquivos da música) ----------
  const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm)$/i;
  const TEXT_EXT = /\.(txt|md|lrc|cho|chopro|chordpro|crd|pro|tab|csv|json)$/i;
  const MAX_TEXT = 2 * 1024 * 1024;
  const MAX_AUDIO = 200 * 1024 * 1024;

  function previewKind(f) {
    if (f.mimeType === D.FOLDER_MIME) return 'folder';
    if (f.mimeType.startsWith('audio/') || AUDIO_EXT.test(f.name)) return 'audio';
    if (f.mimeType === 'application/vnd.google-apps.document') return 'text';
    if (f.mimeType.startsWith('text/') || f.mimeType === 'application/json' || TEXT_EXT.test(f.name)) return 'text';
    return 'none';
  }

  // Abre o modal com conteúdo livre (sem formulário). Devolve uma função de limpeza.
  const panel = { cleanup: null };
  function openPanel({ title, body, foot = '', wide = true }) {
    const dlg = $('#modal');
    if (panel.cleanup) { panel.cleanup(); panel.cleanup = null; }
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = body;
    $('#modal-foot').innerHTML = `${foot}<span class="spacer"></span><button type="button" class="btn ghost" data-close>Fechar</button>`;
    $('#modal-form').onsubmit = e => e.preventDefault();
    $$('[data-close]', dlg).forEach(b => b.onclick = () => dlg.close());
    dlg.classList.toggle('wide', wide);
    if (!dlg.open) dlg.showModal();
    return dlg;
  }
  $('#modal').addEventListener('close', () => {
    $('#modal').classList.remove('wide');
    if (panel.cleanup) { panel.cleanup(); panel.cleanup = null; }
  });

  // Visualizador: áudio com forma de onda, texto (letras, cifras) ou aviso.
  async function previewFile(f, { back } = {}) {
    const kind = previewKind(f);
    const size = Number(f.size || 0);
    const backBtn = back ? '<button type="button" class="btn ghost" data-back>‹ Voltar</button>' : '';
    const foot = `${backBtn}<a class="btn ghost" href="${esc(f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`)}" target="_blank" rel="noopener">Abrir no Drive ↗</a><button type="button" class="btn ghost" data-dl>Baixar</button>`;
    const tooBig = (kind === 'text' && size > MAX_TEXT) || (kind === 'audio' && size > MAX_AUDIO);
    const dlg = openPanel({
      title: f.name,
      body: kind === 'none' || tooBig
        ? `<div class="preview-none"><span>${fileIcon(f)}</span><p>Visualização não disponível${tooBig ? ' (arquivo grande demais para abrir aqui)' : ' para este tipo de arquivo'}.</p><small class="muted">Use "Abrir no Drive" ou "Baixar".</small></div>`
        : `<div class="preview-loading"><div class="spinner"></div><p class="muted">Carregando ${kind === 'audio' ? 'áudio' : 'arquivo'}…</p></div>`,
      foot
    });
    const bindFoot = () => {
      const dl = $('[data-dl]', dlg);
      if (dl) dl.onclick = async () => { dl.disabled = true; try { await D.download(f); } catch (e) { toast(e.message, 'error'); } dl.disabled = false; };
      const bk = $('[data-back]', dlg);
      if (bk) bk.onclick = back;
    };
    bindFoot();
    if (kind === 'none' || tooBig) return;

    let alive = true;
    let url = null;
    let raf = 0;
    panel.cleanup = () => { alive = false; cancelAnimationFrame(raf); const a = $('#preview-audio'); if (a) a.pause(); if (url) URL.revokeObjectURL(url); };
    try {
      const blob = await D.fetchContent(f);
      if (!alive) return;
      const body = $('#modal-body');
      if (kind === 'text') {
        const text = await blob.text();
        body.innerHTML = `<pre class="preview-text">${esc(text) || '<span class="muted">(arquivo vazio)</span>'}</pre>`;
        return;
      }
      url = URL.createObjectURL(blob);
      body.innerHTML = `<div class="preview-audio">
          <canvas id="wave" class="wave" height="96" aria-label="Forma de onda; clique para pular"></canvas>
          <audio id="preview-audio" controls preload="auto" src="${url}"></audio>
          <small class="muted" id="wave-info"></small>
        </div>`;
      const audio = $('#preview-audio');
      drawWaveform(blob, $('#wave'), audio).then(info => { if (alive && info) $('#wave-info').textContent = info; });
      const loop = () => { if (!alive) return; paintProgress($('#wave'), audio); raf = requestAnimationFrame(loop); };
      loop();
    } catch (e) {
      if (alive) $('#modal-body').innerHTML = `<div class="preview-none"><span>⚠</span><p>Não foi possível abrir o arquivo.</p><small class="muted">${esc(e.message)}</small></div>`;
    }
  }

  // Calcula os picos do áudio uma vez e guarda no canvas.
  async function drawWaveform(blob, canvas, audio) {
    const width = canvas.clientWidth || 600;
    canvas.width = width * (window.devicePixelRatio || 1);
    canvas.height = 96 * (window.devicePixelRatio || 1);
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      ctx.close && ctx.close();
      const data = buf.getChannelData(0);
      const bars = Math.floor(width / 3);
      const step = Math.floor(data.length / bars) || 1;
      const peaks = [];
      for (let i = 0; i < bars; i++) {
        let max = 0;
        for (let j = i * step, end = Math.min(data.length, j + step); j < end; j += 16) { const v = Math.abs(data[j]); if (v > max) max = v; }
        peaks.push(max);
      }
      const top = Math.max(...peaks) || 1;
      canvas._peaks = peaks.map(p => p / top);
      canvas.onclick = e => { const r = canvas.getBoundingClientRect(); if (audio.duration) audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration; };
      const m = Math.floor(buf.duration / 60), sec = Math.round(buf.duration % 60);
      return `${m}:${String(sec).padStart(2, '0')} · ${buf.numberOfChannels === 1 ? 'mono' : 'estéreo'} · ${Math.round(buf.sampleRate / 100) / 10} kHz`;
    } catch (e) {
      canvas.hidden = true;
      return '';
    }
  }

  function paintProgress(canvas, audio) {
    if (!canvas || !canvas._peaks) return;
    const g = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height, peaks = canvas._peaks;
    const pos = audio.duration ? audio.currentTime / audio.duration : 0;
    const bw = w / peaks.length;
    g.clearRect(0, 0, w, h);
    peaks.forEach((p, i) => {
      const bh = Math.max(2, p * (h - 8));
      g.fillStyle = i / peaks.length < pos ? '#ff6b8b' : '#5b4f8a';
      g.fillRect(i * bw + bw * 0.15, (h - bh) / 2, bw * 0.7, bh);
    });
  }

  // Lista de arquivos de uma pasta dentro do modal (usada nas músicas).
  async function openFolderPanel(folder, title) {
    const stack = [folder];
    const show = async () => {
      const cur = stack[stack.length - 1];
      const crumbs = stack.map((f, i) => `<button type="button" class="crumb" data-crumb="${i}">${esc(f.name)}</button>`).join('<span class="sep">/</span>');
      const dlg = openPanel({
        title,
        body: `<nav class="crumbs">${crumbs}</nav><div id="panel-files"><p class="empty">Carregando…</p></div>`,
        foot: `<a class="btn ghost" href="https://drive.google.com/drive/folders/${esc(cur.id)}" target="_blank" rel="noopener">Abrir no Drive ↗</a><label class="btn ghost">⬆ Enviar<input type="file" multiple hidden data-up></label>`
      });
      $$('[data-crumb]', dlg).forEach(b => b.onclick = () => { stack.length = +b.dataset.crumb + 1; show(); });
      $('[data-up]', dlg).onchange = async e => {
        const list = Array.from(e.target.files);
        for (const file of list) { toast(`Enviando ${file.name}…`); try { await D.upload(file, cur.id); } catch (err) { toast(err.message, 'error'); } }
        toast('Envio concluído'); show();
      };
      try {
        const res = await D.listFiles({ parentId: cur.id });
        const files = res.files || [];
        const box = $('#panel-files');
        if (!box) return;
        box.innerHTML = files.length ? `<ul class="files">${files.map((f, i) => `<li class="file clickable" data-i="${i}" tabindex="0">
            <span class="file-ico">${fileIcon(f)}</span>
            <span class="file-name"><span class="link">${esc(f.name)}</span><small>${f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('pt-BR') : ''}${f.size ? ' · ' + fmtSize(f.size) : ''}</small></span>
            <span class="file-kind">${{ folder: 'Pasta', audio: '▶ Ouvir', text: 'Ler', none: '' }[previewKind(f)]}</span>
          </li>`).join('')}</ul>` : '<p class="empty">Pasta vazia. Use "Enviar" para adicionar arquivos.</p>';
        $$('.file', box).forEach(li => {
          const f = files[+li.dataset.i];
          const go = () => previewKind(f) === 'folder' ? (stack.push({ id: f.id, name: f.name }), show()) : previewFile(f, { back: show });
          li.onclick = go; li.onkeydown = e => { if (e.key === 'Enter') go(); };
        });
      } catch (e) { const box = $('#panel-files'); if (box) box.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
    };
    show();
  }

  // Seletor de pasta do Drive: navega só por pastas e devolve a escolhida.
  function pickFolder({ title = 'Escolher pasta no Drive', onPick }) {
    const roots = [{ id: 'root', name: 'Meu Drive' }, { id: 'shared', name: 'Compartilhados comigo' }];
    const stack = [];
    const show = async () => {
      const cur = stack[stack.length - 1];
      const crumbs = stack.map((f, i) => `<button type="button" class="crumb" data-crumb="${i}">${esc(f.name)}</button>`).join('<span class="sep">/</span>');
      const dlg = openPanel({
        title,
        body: `<div class="tabs">${roots.map(r => `<button type="button" class="tab ${stack[0] && stack[0].id === r.id ? 'active' : ''}" data-root="${r.id}">${r.name}</button>`).join('')}</div>
          ${stack.length ? `<nav class="crumbs">${crumbs}</nav>` : ''}
          <div id="picker-list"><p class="empty">${stack.length ? 'Carregando…' : 'Escolha onde procurar.'}</p></div>`,
        foot: cur && cur.id !== 'shared'
          ? `<button type="button" class="btn ghost" data-new>+ Nova pasta aqui</button><button type="button" class="btn primary" data-pick>Usar "${esc(cur.name)}"</button>`
          : ''
      });
      $$('[data-root]', dlg).forEach(b => b.onclick = () => { stack.length = 0; stack.push(roots.find(r => r.id === b.dataset.root)); show(); });
      $$('[data-crumb]', dlg).forEach(b => b.onclick = () => { stack.length = +b.dataset.crumb + 1; show(); });
      const pick = $('[data-pick]', dlg);
      if (pick) pick.onclick = async () => {
        pick.disabled = true;
        let path = stack.map(f => f.name).join(' / ');
        try { if (cur.id !== 'root') path = await D.folderPath(cur.id); } catch (e) { /* usa o caminho navegado */ }
        dlg.close();
        onPick({ id: cur.id, name: cur.name, path });
      };
      const nw = $('[data-new]', dlg);
      if (nw) nw.onclick = () => {
        const foot = $('#modal-foot');
        foot.innerHTML = `<input type="text" id="new-folder" placeholder="Nome da nova pasta" class="grow"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="button" class="btn primary" data-create>Criar</button>`;
        const input = $('#new-folder'); input.focus();
        const create = async () => {
          const name = input.value.trim();
          if (!name) { input.focus(); return; }
          try { const f = await D.createFolder(name, cur.id); stack.push({ id: f.id, name: f.name }); show(); } catch (e) { toast(e.message, 'error'); }
        };
        $('[data-create]', foot).onclick = create;
        input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); create(); } };
        $('[data-cancel]', foot).onclick = show;
      };
      if (!cur) return;
      try {
        const res = cur.id === 'shared' ? await D.listFiles({ sharedWithMe: true, foldersOnly: true }) : await D.listFiles({ parentId: cur.id, foldersOnly: true });
        const box = $('#picker-list');
        if (!box) return;
        const folders = res.files || [];
        box.innerHTML = folders.length ? `<ul class="files">${folders.map((f, i) => `<li class="file clickable" data-i="${i}" tabindex="0"><span class="file-ico">📁</span><span class="file-name"><span class="link">${esc(f.name)}</span></span><span class="file-kind">›</span></li>`).join('')}</ul>` : '<p class="empty">Nenhuma subpasta aqui.</p>';
        $$('.file', box).forEach(li => {
          const f = folders[+li.dataset.i];
          const go = () => { stack.push({ id: f.id, name: f.name }); show(); };
          li.onclick = go; li.onkeydown = e => { if (e.key === 'Enter') go(); };
        });
      } catch (e) { const box = $('#picker-list'); if (box) box.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
    };
    show();
  }

  function chooseSongFolder(song) {
    if (isDemo()) { toast('O Drive não está disponível no modo demonstração', 'error'); return; }
    pickFolder({
      title: `Pasta de "${song.title}"`,
      onPick: f => { S.upsert('songs', { id: song.id, driveFolderId: f.id, driveFolderName: f.name, driveFolderPath: f.path }); toast(`"${song.title}" associada a ${f.path}`); }
    });
  }

  async function createSongFolder(song) {
    if (isDemo()) { toast('O Drive não está disponível no modo demonstração', 'error'); return; }
    try {
      const root = await D.ensureRootFolder();
      const group = await D.ensureFolder('Músicas', root.id);
      const folder = await D.ensureFolder(song.title, group.id);
      S.upsert('songs', { id: song.id, driveFolderId: folder.id, driveFolderName: folder.name, driveFolderPath: `${root.name} / Músicas / ${folder.name}` });
      toast(`Pasta criada: ${root.name} / Músicas / ${folder.name}`);
    } catch (e) { toast(e.message, 'error'); }
  }

  // ---------- Google Drive ----------
  async function openItemFolder(group, item, col, folderName) {
    if (isDemo()) { toast('O Drive não está disponível no modo demonstração', 'error'); return; }
    try {
      toast('Abrindo pasta no Drive…');
      let folder = null;
      if (item.driveFolderId) folder = { id: item.driveFolderId, name: folderName };
      if (!folder) {
        const root = await D.ensureRootFolder();
        const groupF = await D.ensureFolder(group, root.id);
        folder = await D.ensureFolder(folderName, groupF.id);
        S.upsert(col, { id: item.id, driveFolderId: folder.id });
        ui.driveStack = [{ id: root.id, name: root.name }, { id: groupF.id, name: group }, { id: folder.id, name: folder.name }];
      } else {
        const root = await D.ensureRootFolder();
        ui.driveStack = [{ id: root.id, name: root.name }, { id: folder.id, name: folderName }];
      }
      ui.driveTab = 'app'; ui.driveFiles = null;
      location.hash = '#/drive';
      if (currentRoute() === 'drive') render();
    } catch (e) { toast(e.message, 'error'); }
  }

  function renderDrive(view, actions) {
    if (isDemo()) {
      view.innerHTML = `<section class="card setup center">
        <h3>Google Drive indisponível no modo demonstração</h3>
        <p>Configure o <code>GOOGLE_CLIENT_ID</code> (veja o README) para entrar com o Google e usar a pasta da banda no Drive.</p>
      </section>${dataCard()}`;
      bindDataCard(view);
      return;
    }

    addAction(actions, '⬆ Enviar arquivos', () => $('#file-input').click());
    const tabs = `<div class="tabs">
      <button class="tab ${ui.driveTab === 'app' ? 'active' : ''}" data-tab="app">Pasta da banda</button>
      <button class="tab ${ui.driveTab === 'all' ? 'active' : ''}" data-tab="all">Meu Drive</button>
    </div>`;
    const crumbs = ui.driveStack.map((f, i) => `<button class="crumb" data-crumb="${i}">${esc(f.name)}</button>`).join('<span class="sep">/</span>');
    view.innerHTML = `${tabs}
      <div class="drive-bar">
        <nav class="crumbs">${crumbs || '…'}</nav>
        ${ui.driveTab === 'all' ? `<form id="dsearch" class="search"><input type="search" placeholder="Buscar no Drive" value="${esc(ui.driveSearch)}"><button class="btn small">Buscar</button></form>` : ''}
        <span class="spacer"></span>
        <button class="btn small ghost" id="newfolder">+ Pasta</button>
        <button class="btn small ghost" id="refresh">↻</button>
        ${ui.driveStack.length ? `<a class="btn small ghost" target="_blank" rel="noopener" href="https://drive.google.com/drive/folders/${esc(ui.driveStack[ui.driveStack.length - 1].id)}">Abrir no Drive ↗</a>` : ''}
      </div>
      <div id="dropzone" class="dropzone">
        <input type="file" id="file-input" multiple hidden>
        <div id="upload-status"></div>
        <div id="file-list">${ui.driveLoading || !ui.driveFiles ? '<p class="empty">Carregando…</p>' : fileList(ui.driveFiles)}</div>
        <p class="drop-hint">Arraste arquivos para cá para enviar para esta pasta</p>
      </div>
      ${dataCard()}`;
    bindDataCard(view);

    $$('[data-tab]', view).forEach(b => b.onclick = () => { ui.driveTab = b.dataset.tab; ui.driveStack = []; ui.driveFiles = null; ui.driveSearch = ''; render(); });
    $$('[data-crumb]', view).forEach(b => b.onclick = () => { ui.driveStack = ui.driveStack.slice(0, +b.dataset.crumb + 1); ui.driveSearch = ''; loadDrive(); });
    $('#refresh').onclick = () => loadDrive();
    $('#newfolder').onclick = () => openForm({
      title: 'Nova pasta', fields: [{ name: 'name', label: 'Nome', required: true }], submitLabel: 'Criar',
      onSubmit: async v => { try { await D.createFolder(v.name, currentFolderId()); toast('Pasta criada'); loadDrive(); } catch (e) { toast(e.message, 'error'); } }
    });
    const ds = $('#dsearch');
    if (ds) ds.onsubmit = e => { e.preventDefault(); ui.driveSearch = $('input', ds).value.trim(); loadDrive(); };
    $('#file-input').onchange = e => uploadFiles(Array.from(e.target.files));
    const dz = $('#dropzone');
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('over'));
    dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); uploadFiles(Array.from(e.dataTransfer.files)); });
    bindFileList(view);

    if (!ui.driveFiles && !ui.driveLoading) loadDrive();
  }

  function currentFolderId() {
    return ui.driveStack.length ? ui.driveStack[ui.driveStack.length - 1].id : 'root';
  }

  async function loadDrive() {
    ui.driveLoading = true;
    const list = $('#file-list');
    if (list) list.innerHTML = '<p class="empty">Carregando…</p>';
    try {
      if (!ui.driveStack.length) {
        if (ui.driveTab === 'app') { const root = await D.ensureRootFolder(); ui.driveStack = [{ id: root.id, name: root.name }]; }
        else ui.driveStack = [{ id: 'root', name: 'Meu Drive' }];
      }
      const res = ui.driveSearch
        ? await D.listFiles({ search: ui.driveSearch })
        : await D.listFiles({ parentId: currentFolderId() });
      ui.driveFiles = res.files || [];
    } catch (e) {
      ui.driveFiles = [];
      toast(e.message, 'error');
    }
    ui.driveLoading = false;
    if (currentRoute() === 'drive') render();
  }

  function fileIcon(f) {
    if (f.mimeType === D.FOLDER_MIME) return '📁';
    if (f.mimeType.startsWith('audio/')) return '🎵';
    if (f.mimeType.startsWith('video/')) return '🎬';
    if (f.mimeType.startsWith('image/')) return '🖼';
    if (f.mimeType.includes('pdf')) return '📕';
    if (f.mimeType.includes('document') || f.mimeType.startsWith('text/')) return '📝';
    return '📄';
  }

  function fileList(files) {
    if (!files.length) return '<p class="empty">Pasta vazia.</p>';
    const inApp = ui.driveTab === 'app';
    return `<ul class="files">${files.map((f, i) => {
      const folder = f.mimeType === D.FOLDER_MIME;
      return `<li class="file" data-i="${i}">
        <span class="file-ico">${fileIcon(f)}</span>
        <span class="file-name">${folder ? `<button class="link" data-open>${esc(f.name)}</button>` : `<button class="link" data-preview>${esc(f.name)}</button>`}
          <small>${f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('pt-BR') : ''}${f.size ? ' · ' + fmtSize(f.size) : ''}</small></span>
        <span class="file-actions">
          ${folder ? '' : `<button class="btn small ghost" data-preview>${{ audio: '▶ Ouvir', text: 'Ler', none: 'Ver' }[previewKind(f)]}</button><button class="btn small ghost" data-dl>Baixar</button>`}
          ${!inApp && !folder ? '<button class="btn small ghost" data-copy title="Copiar para a pasta da banda">Copiar p/ banda</button>' : ''}
          ${inApp && f.name !== window.APP_CONFIG.DATA_FILE_NAME ? '<button class="icon-btn small danger" data-trash aria-label="Mover para a lixeira">🗑</button>' : ''}
        </span>
      </li>`;
    }).join('')}</ul>`;
  }

  function bindFileList(view) {
    $$('.file', view).forEach(li => {
      const f = ui.driveFiles[+li.dataset.i];
      const open = $('[data-open]', li);
      if (open) open.onclick = () => { ui.driveStack.push({ id: f.id, name: f.name }); ui.driveSearch = ''; loadDrive(); };
      $$('[data-preview]', li).forEach(b => b.onclick = () => previewFile(f));
      const dl = $('[data-dl]', li);
      if (dl) dl.onclick = async () => { dl.disabled = true; dl.textContent = 'Baixando…'; try { await D.download(f); } catch (e) { toast(e.message, 'error'); } dl.disabled = false; dl.textContent = 'Baixar'; };
      const cp = $('[data-copy]', li);
      if (cp) cp.onclick = async () => { try { const root = await D.ensureRootFolder(); await D.copyTo(f.id, root.id); toast(`"${f.name}" copiado para ${ROOT_NAME}`); } catch (e) { toast(e.message, 'error'); } };
      const tr = $('[data-trash]', li);
      if (tr) tr.onclick = () => confirmDelete(f.name, async () => { try { await D.trash(f.id); toast('Movido para a lixeira do Drive'); loadDrive(); } catch (e) { toast(e.message, 'error'); } });
    });
  }

  async function uploadFiles(files) {
    if (!files.length) return;
    const st = $('#upload-status');
    const parent = currentFolderId();
    for (const file of files) {
      const row = document.createElement('div');
      row.className = 'upload-row';
      row.innerHTML = `<span>${esc(file.name)}</span>${progressBar(0)}`;
      st.appendChild(row);
      try {
        await D.upload(file, parent, p => { $('.progress div', row).style.width = `${Math.round(p * 100)}%`; });
        row.classList.add('ok');
      } catch (e) { row.classList.add('fail'); toast(e.message, 'error'); }
    }
    toast('Envio concluído');
    loadDrive();
  }

  // Cartão de dados: onde os dados ficam, compartilhamento e backup.
  function dataCard() {
    const st = Sync.state;
    const folder = st.folder;
    return `<section class="card data-card">
      <h3>Dados da banda</h3>
      ${isDemo()
        ? '<p class="muted">Modo demonstração: os dados ficam só neste navegador.</p>'
        : `<p class="muted">Músicas, shows e atividades ficam no arquivo <code>${esc(window.APP_CONFIG.DATA_FILE_NAME)}</code> da pasta
          ${folder ? `<a href="https://drive.google.com/drive/folders/${esc(folder.id)}" target="_blank" rel="noopener">${esc(folder.name)}</a>` : esc(ROOT_NAME)} no Drive.
          Cada alteração é salva sozinha e, a cada 30 segundos, o app busca o que o resto da banda mudou.
          ${st.lastSavedAt ? `Última gravação: ${new Date(st.lastSavedAt).toLocaleString('pt-BR')}${st.lastEditor ? ' por ' + esc(st.lastEditor) : ''}.` : ''}</p>
          <div id="members" class="members"></div>`}
      <div class="card-actions">
        ${isDemo() ? '' : '<button class="btn small primary" data-data="share">Compartilhar com a banda</button><button class="btn small ghost" data-data="pull">↻ Buscar mudanças</button>'}
        <button class="btn small ghost" data-data="export">Exportar JSON</button>
        <label class="btn small ghost">Importar JSON<input type="file" accept="application/json,.json" data-data="import" hidden></label>
        <span class="spacer"></span>
        ${isDemo() ? '<button class="btn small ghost" data-data="demo">Restaurar exemplo</button>' : ''}
        <button class="btn small ghost danger" data-data="clear">Apagar tudo</button>
      </div>
    </section>`;
  }

  async function loadMembers(view) {
    const box = $('#members', view);
    if (!box || !Sync.state.folder) return;
    try {
      const perms = await D.listPermissions(Sync.state.folder.id);
      const people = perms.filter(p => p.emailAddress);
      box.innerHTML = people.length ? `<small class="muted">Com acesso à pasta:</small><ul>${people.map(p => `<li>${esc(p.displayName || p.emailAddress)} <small class="muted">${esc(p.emailAddress)} · ${p.role === 'owner' ? 'dono' : p.role === 'writer' ? 'pode editar' : 'pode ver'}</small></li>`).join('')}</ul>` : '';
    } catch (e) { box.innerHTML = ''; }
  }

  function shareForm() {
    openForm({
      title: 'Compartilhar com a banda',
      fields: [
        { name: 'msg', type: 'hint', html: `A pessoa recebe um e-mail do Google e passa a poder editar a pasta <strong>${esc(ROOT_NAME)}</strong>: dados, letras, demos e gravações. Ela também precisa estar na lista de usuários de teste do app no Google Cloud enquanto ele estiver em modo de teste.` },
        { name: 'email', label: 'E-mail (Google) da pessoa', type: 'email', required: true, placeholder: 'nome@gmail.com' }
      ],
      submitLabel: 'Compartilhar',
      onSubmit: v => {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) { toast('E-mail inválido', 'error'); return false; }
        D.shareFolder(Sync.state.folder.id, v.email)
          .then(() => { toast(`Pasta compartilhada com ${v.email}`); if (currentRoute() === 'drive') render(); })
          .catch(e => toast(e.message, 'error'));
      }
    });
  }

  function bindDataCard(view) {
    loadMembers(view);
    $$('[data-data]', view).forEach(el => {
      const k = el.dataset.data;
      if (k === 'import') { el.onchange = async e => { const f = e.target.files[0]; if (!f) return; try { S.importData(JSON.parse(await f.text())); toast('Dados importados'); } catch (err) { toast(err.message, 'error'); } }; return; }
      el.onclick = async () => {
        try {
          if (k === 'share') shareForm();
          if (k === 'pull') { await Sync.pull(); toast('Dados atualizados'); }
          if (k === 'export') {
            const blob = new Blob([JSON.stringify(S.exportData(), null, 2)], { type: 'application/json' });
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `plazaplanner-${S.todayISO()}.json`; a.click();
          }
          if (k === 'demo') confirmDelete('os dados atuais e restaurar o exemplo', () => { S.resetDemo(); toast('Exemplo restaurado'); });
          if (k === 'clear') confirmDelete(isDemo() ? 'todas as músicas, shows e atividades' : 'todas as músicas, shows e atividades da banda (para todo mundo)', () => { S.clearAll(); toast('Tudo apagado'); });
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  }

  // ---------- Inicialização ----------
  S.onChange(() => { if (appReady()) render(); });
  GCal.onChange(() => { if (appReady() && currentRoute() === 'calendario' && !document.querySelector('dialog[open]')) render(); });
  Sync.onChange(() => { syncBadge(); if (Sync.state.status === 'loading' && !appReady()) renderLogin(); });
  // Login expirou: volta para a tela de login sem perder o que está no cache.
  function checkSession() {
    if (!isDemo() && !D.isSignedIn() && !$('.app').hidden) {
      Sync.stop(); login.step = 'start'; login.error = 'Sua sessão do Google expirou. Entre de novo para continuar.'; boot();
    }
  }
  D.onChange(checkSession);
  setInterval(checkSession, 60000);
  window.addEventListener('hashchange', () => { if (appReady()) render(); });

  if (D.configured() && D.isSignedIn()) afterSignIn().catch(e => { login.step = 'start'; login.error = e.message; boot(); });
  else boot();
})();
