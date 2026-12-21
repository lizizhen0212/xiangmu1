'use strict';

events = normalizeEvents(readJSON(EVENT_KEY, {}));

function normalizeEvents(raw) {
  const out = {};
  Object.keys(raw).forEach((id) => {
    const e = raw[id];
    if (!e || typeof e !== 'object' || !Number.isFinite(e.dueAt)) return;
    out[id] = {
      id,
      title: typeof e.title === 'string' ? e.title : '未命名事件',
      dueAt: e.dueAt,
      createdAt: Number.isFinite(e.createdAt) ? e.createdAt : Date.now(),
      done: Boolean(e.done),
      offsets: Array.isArray(e.offsets) ? e.offsets.filter((m) => Number.isFinite(m)) : [],
      fired: e.fired && typeof e.fired === 'object' ? e.fired : {},
    };
  });
  return out;
}

function persistEvents() {
  writeJSON(EVENT_KEY, events);
}

/* ---------------- 事件查询 ---------------- */

function eventsOnDay(key) {
  return Object.values(events)
    .filter((e) => eventDateKey(e) === key)
    .sort((a, b) => a.dueAt - b.dueAt);
}

function pendingCountsIn(year, month) {
  const counts = {};
  Object.values(events).forEach((e) => {
    if (e.done) return;
    const d = new Date(e.dueAt);
    if (d.getFullYear() !== year || d.getMonth() !== month) return;
    const key = toKey(d);
    counts[key] = (counts[key] || 0) + 1;
  });
  return counts;
}

function countEventsIn(year, month) {
  return Object.values(events).filter((e) => {
    const d = new Date(e.dueAt);
    return d.getFullYear() === year && d.getMonth() === month;
  }).length;
}

/* ---------------- 事件列表渲染 ---------------- */

function buildEventItem(evt) {
  const li = document.createElement('li');
  li.className = 'agenda__item agenda__item--event' + (evt.done ? ' is-done' : '');
  li.dataset.id = evt.id;

  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'evt-check';
  check.dataset.action = 'toggle';
  check.setAttribute('aria-pressed', String(Boolean(evt.done)));
  check.setAttribute('aria-label', evt.done ? '标记为未完成' : '标记为已完成');

  const main = document.createElement('div');
  main.className = 'evt-main';

  const title = document.createElement('p');
  title.className = 'evt-title';
  title.textContent = evt.title;

  const meta = document.createElement('p');
  meta.className = 'evt-meta';
  const offsetText = evt.offsets.length
    ? evt.offsets.map((m) => OFFSET_LABEL[m] || m + ' 分钟').join(' / ')
    : '不提醒';
  meta.textContent = `${fmtDateTime(evt.dueAt)} 截止 · ${offsetText}`;

  main.append(title, meta);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'evt-del';
  del.dataset.action = 'delete';
  del.textContent = '✕';
  del.setAttribute('aria-label', '删除事件');

  li.append(check, main, del);
  return li;
}

function renderAgenda() {
  if (!state.selected) {
    dom.agendaList.replaceChildren();
    return;
  }

  const list = eventsOnDay(state.selected);
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'agenda__item agenda__item--muted';
    li.textContent = '这一天还没有事件。';
    dom.agendaList.replaceChildren(li);
    return;
  }

  dom.agendaList.replaceChildren(...list.map(buildEventItem));
}

/* ---------------- 事件表单 ---------------- */

function openEventForm() {
  if (!state.selected) return;

  dom.evtTitle.value = '';
  dom.evtDue.value = `${state.selected}T23:59`;
  dom.formError.hidden = true;
  dom.formError.textContent = '';

  const defaults = Array.isArray(settings.defaultOffsets) ? settings.defaultOffsets : DEFAULT_OFFSETS;
  dom.offsetInputs.forEach((input) => {
    input.checked = defaults.includes(Number(input.value));
  });

  updateNotifyButton();
  dom.eventForm.hidden = false;
  dom.addEventBtn.hidden = true;
  dom.evtTitle.focus({ preventScroll: true });

  if (typeof dom.eventForm.scrollIntoView === 'function') {
    dom.eventForm.scrollIntoView({ block: 'nearest' });
  } else {
    dom.panel.scrollTop = dom.panel.scrollHeight;
  }
}

function closeEventForm() {
  dom.eventForm.hidden = true;
  dom.addEventBtn.hidden = false;
  dom.formError.hidden = true;
}

function readCheckedOffsets() {
  return dom.offsetInputs
    .filter((input) => input.checked)
    .map((input) => Number(input.value))
    .sort((a, b) => b - a);
}

function showFormError(message) {
  dom.formError.textContent = message;
  dom.formError.hidden = false;
}

function markTriggersAlreadyPast(evt, now) {
  evt.offsets.forEach((m) => {
    if (evt.fired[m]) return;
    if (evt.dueAt - m * 60000 <= now) evt.fired[m] = now;
  });
}

function submitEvent(event) {
  event.preventDefault();

  const title = dom.evtTitle.value.trim();
  const dueValue = dom.evtDue.value;

  if (!title) {
    showFormError('先写个标题吧');
    return;
  }
  if (!dueValue) {
    showFormError('选一个截止时间');
    return;
  }

  const dueAt = new Date(dueValue).getTime();
  if (!Number.isFinite(dueAt)) {
    showFormError('截止时间格式不对');
    return;
  }

  const now = Date.now();
  const id = 'evt_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  const evt = {
    id,
    title,
    dueAt,
    createdAt: now,
    done: false,
    offsets: readCheckedOffsets(),
    fired: {},
  };
  markTriggersAlreadyPast(evt, now);

  events[id] = evt;
  persistEvents();

  if (evt.offsets.length) {
    settings.defaultOffsets = evt.offsets.slice();
    writeJSON(SETTING_KEY, settings);
  }

  closeEventForm();
  renderAgenda();
  render();
  if (pomoModalOpen) refreshPomoEventOptions();

  const targetDay = eventDateKey(evt);
  if (targetDay !== state.selected) {
    flash(`已保存到 ${fmtDayCn(evt.dueAt)}`);
  }
}

function toggleEvent(id) {
  const evt = events[id];
  if (!evt) return;
  evt.done = !evt.done;
  persistEvents();
  renderAgenda();
  render();
  if (pomoModalOpen) refreshPomoEventOptions();
}

function removeEvent(id) {
  if (!events[id]) return;
  delete events[id];
  persistEvents();
  renderAgenda();
  render();
  if (pomoModalOpen) refreshPomoEventOptions();
}

function notifyDesktop(evt, label) {
  if (!settings.notifyEnabled) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    new Notification('学习工作台 · 提醒', {
      body: `${evt.title}\n${label}后到期（${fmtDateTime(evt.dueAt)}）`,
      tag: `${evt.id}:${label}`,
    });
  } catch (err) {
    console.warn('系统通知发送失败', err);
  }
}

function updateNotifyButton() {
  const supported = 'Notification' in window;
  const granted = supported && Notification.permission === 'granted';
  dom.notifyBtn.hidden = !supported || granted;
  dom.notifyBtn.textContent = '开启系统通知（可选）';
}

/* ---------------- 提醒引擎 ---------------- */

function humanRemaining(dueAt) {
  const diff = dueAt - Date.now();
  const minutes = Math.round(Math.abs(diff) / 60000);
  const span = minutes < 60 ? `${minutes} 分钟` : `${Math.floor(minutes / 60)} 小时`;
  if (diff >= 0) return `${minutes < 1 ? '不到 1 分钟' : span}后到期`;
  return `已超时 ${minutes < 1 ? '不到 1 分钟' : span}`;
}

function fireReminder(evt, minutes) {
  const label = OFFSET_LABEL[minutes] || `${minutes} 分钟`;
  addToast({
    title: `⏰ ${evt.title}`,
    meta: `${humanRemaining(evt.dueAt)} · ${fmtDateTime(evt.dueAt)} 截止`,
  });
  bumpUnread();
  notifyDesktop(evt, label);
}

function showMissedNotice(missed) {
  const names = missed.slice(0, 2).map((item) => `${item.evt.title}（${item.label}前）`);
  const more = missed.length > 2 ? ` 等 ${missed.length} 条` : '';
  dom.noticeText.textContent = `有 ${missed.length} 条提醒已过期：${names.join('、')}${more}`;
  dom.notice.hidden = false;
}

function runReminderTick() {
  const now = Date.now();
  let changed = false;
  const missed = [];

  Object.values(events).forEach((evt) => {
    if (evt.done) return;
    evt.offsets.forEach((minutes) => {
      if (evt.fired[minutes]) return;
      const triggerAt = evt.dueAt - minutes * 60000;
      if (now < triggerAt) return;

      evt.fired[minutes] = now;
      changed = true;

      if (now - triggerAt <= MISSED_WINDOW_MS) {
        fireReminder(evt, minutes);
      } else {
        missed.push({ evt, label: OFFSET_LABEL[minutes] || `${minutes} 分钟` });
      }
    });
  });

  if (changed) persistEvents();
  if (missed.length) showMissedNotice(missed);
  return missed.length;
}


/* ---------------- 初始化 ---------------- */

function initEvents() {
  dom.agendaList.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const item = btn.closest('.agenda__item--event');
    if (!item) return;
    if (btn.dataset.action === 'toggle') toggleEvent(item.dataset.id);
    else if (btn.dataset.action === 'delete') removeEvent(item.dataset.id);
  });

  dom.addEventBtn.addEventListener('click', openEventForm);
  dom.evtCancel.addEventListener('click', closeEventForm);
  dom.eventForm.addEventListener('submit', submitEvent);

  dom.notifyBtn.addEventListener('click', () => {
    if (!('Notification' in window)) return;
    Notification.requestPermission().then((permission) => {
      if (permission === 'granted') {
        settings.notifyEnabled = true;
        writeJSON(SETTING_KEY, settings);
        dom.notifyBtn.hidden = true;
        flash('已开启系统通知');
      } else {
        dom.notifyBtn.textContent = '系统通知被拒绝，只能用页面内提醒';
      }
    });
  });

  dom.noticeClose.addEventListener('click', () => {
    dom.notice.hidden = true;
  });

  window.addEventListener('focus', () => {
    unread = 0;
    document.title = BASE_TITLE;
  });
}