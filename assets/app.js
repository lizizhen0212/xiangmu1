'use strict';

/* ============================================================
   学习工作台
   模块 A · 日历（月视图 + 当天备忘）
   模块 C · 事件与到期提醒（多档提醒 + 补发 + 系统通知）
   纯静态、零依赖、localStorage，无后端
   ============================================================ */

const MEMO_KEY = 'study-calendar:memos:v1';
const EVENT_KEY = 'study-calendar:events:v1';
const SETTING_KEY = 'study-calendar:settings:v1';
const POMO_KEY = 'study-calendar:pomodoro:v1';
const FOCUSLOG_KEY = 'study-calendar:focuslog:v1';

const BASE_TITLE = '学习工作台 · 日历';
const WEEKDAY_CN = ['日', '一', '二', '三', '四', '五', '六'];
const AUTOSAVE_DELAY = 350;
const TICK_MS = 20000;
const MISSED_WINDOW_MS = 2 * 60 * 60 * 1000;
const DEFAULT_OFFSETS = [720, 180, 60, 30];
const OFFSET_LABEL = { 720: '12 小时', 180: '3 小时', 60: '1 小时', 30: '30 分钟' };

/* ---------------- DOM ---------------- */

const dom = {
  monthLabel: document.getElementById('monthLabel'),
  monthMeta: document.getElementById('monthMeta'),
  grid: document.getElementById('grid'),
  emptyHint: document.getElementById('emptyHint'),
  panel: document.getElementById('panel'),
  panelDate: document.getElementById('panelDate'),
  memo: document.getElementById('memo'),
  saveHint: document.getElementById('saveHint'),
  scrim: document.getElementById('scrim'),
  notice: document.getElementById('notice'),
  noticeText: document.getElementById('noticeText'),
  noticeClose: document.getElementById('noticeClose'),
  toasts: document.getElementById('toasts'),
  agendaList: document.getElementById('agendaList'),
  addEventBtn: document.getElementById('addEventBtn'),
  eventForm: document.getElementById('eventForm'),
  evtTitle: document.getElementById('evtTitle'),
  evtDue: document.getElementById('evtDue'),
  formError: document.getElementById('formError'),
  evtCancel: document.getElementById('evtCancel'),
  notifyBtn: document.getElementById('notifyBtn'),
  offsetInputs: Array.from(document.querySelectorAll('.offsets input[type="checkbox"]')),
};

const pomoEls = {
  btn: document.getElementById('pomodoroBtn'),
  close: document.getElementById('pomoClose'),
  scrim: document.getElementById('pomoScrim'),
  modal: document.getElementById('pomoModal'),
  tabs: Array.from(document.querySelectorAll('.pomo-tab')),
  phase: document.getElementById('pomoPhase'),
  time: document.getElementById('pomoTime'),
  progressWrap: document.getElementById('pomoProgressWrap'),
  progress: document.getElementById('pomoProgress'),
  start: document.getElementById('pomoStart'),
  reset: document.getElementById('pomoReset'),
  skip: document.getElementById('pomoSkip'),
  end: document.getElementById('pomoEnd'),
  event: document.getElementById('pomoEvent'),
  configPomodoro: document.getElementById('pomoConfigPomodoro'),
  configCountdown: document.getElementById('pomoConfigCountdown'),
  configCountup: document.getElementById('pomoConfigCountup'),
  focus: document.getElementById('pomoFocus'),
  short: document.getElementById('pomoShort'),
  long: document.getElementById('pomoLong'),
  rounds: document.getElementById('pomoRounds'),
  customMin: document.getElementById('pomoCustomMin'),
  sound: document.getElementById('pomoSound'),
  today: document.getElementById('pomoToday'),
};

/* ---------------- 状态 ---------------- */

const state = {
  view: firstOfMonth(new Date()),
  selected: null,
};

let memos = readJSON(MEMO_KEY, {});
let events = normalizeEvents(readJSON(EVENT_KEY, {}));
let settings = Object.assign(
  { defaultOffsets: DEFAULT_OFFSETS.slice(), notifyEnabled: false },
  readJSON(SETTING_KEY, {})
);

let saveTimer = null;
let unread = 0;

/* ---------------- 模块 D 状态 ---------------- */

let focuslog = normalizeFocuslog(readJSON(FOCUSLOG_KEY, {}));
let pomo = loadPomo();
let pomoModalOpen = false;
let pomoNowOverride = null;
let pomoAudioCtx = null;

/* ---------------- 存储 ---------------- */

function readJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : fallback;
  } catch (err) {
    console.warn('读取 ' + key + ' 失败，按空数据启动', err);
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('保存 ' + key + ' 失败', err);
  }
}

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

/* ---------------- 日期工具 ---------------- */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function firstOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function todayKey() {
  return toKey(new Date());
}

function fmtDateTime(ts) {
  const d = new Date(ts);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function fmtDayCn(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

function eventDateKey(evt) {
  return toKey(new Date(evt.dueAt));
}

/* ---------------- 备忘 ---------------- */

function hasMemo(key) {
  const value = memos[key];
  return typeof value === 'string' && value.trim() !== '';
}

function countMemosIn(year, month) {
  const prefix = `${year}-${pad2(month + 1)}-`;
  return Object.keys(memos).filter((k) => k.startsWith(prefix) && hasMemo(k)).length;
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

/* ---------------- 日历渲染 ---------------- */

function render() {
  const year = state.view.getFullYear();
  const month = state.view.getMonth();
  const today = todayKey();
  const counts = pendingCountsIn(year, month);

  dom.monthLabel.textContent = `${year} 年 ${month + 1} 月`;

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // 周一 = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7;

  const frag = document.createDocumentFragment();

  for (let i = 0; i < cellCount; i += 1) {
    const date = new Date(year, month, 1 - offset + i);
    const key = toKey(date);

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'day';
    cell.dataset.date = key;
    cell.setAttribute(
      'aria-label',
      `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 周${WEEKDAY_CN[date.getDay()]}`
    );

    if (date.getMonth() !== month) cell.classList.add('is-outside');
    if (key === today) cell.classList.add('is-today');
    if (key === state.selected) cell.classList.add('is-selected');

    const num = document.createElement('span');
    num.className = 'day__num';
    num.textContent = String(date.getDate());
    cell.appendChild(num);

    if (hasMemo(key)) {
      const dot = document.createElement('span');
      dot.className = 'day__dot';
      cell.appendChild(dot);
    }

    if (counts[key]) {
      const badge = document.createElement('span');
      badge.className = 'day__count';
      badge.textContent = String(counts[key]);
      cell.appendChild(badge);
    }

    frag.appendChild(cell);
  }

  dom.grid.replaceChildren(frag);
  updateMonthMeta();
}

function updateMonthMeta() {
  const year = state.view.getFullYear();
  const month = state.view.getMonth();
  const memoCount = countMemosIn(year, month);
  const evtCount = countEventsIn(year, month);

  const parts = [];
  if (memoCount) parts.push(`${memoCount} 条备忘`);
  if (evtCount) parts.push(`${evtCount} 个事件`);
  dom.monthMeta.textContent = parts.length ? `本月 ${parts.join(' · ')}` : '';
  dom.emptyHint.hidden = memoCount > 0 || evtCount > 0;
}

function updateDayVisual(key) {
  const cell = dom.grid.querySelector(`.day[data-date="${key}"]`);
  if (cell) {
    const dot = cell.querySelector('.day__dot');
    const shouldShow = hasMemo(key);
    if (shouldShow && !dot) {
      const newDot = document.createElement('span');
      newDot.className = 'day__dot';
      cell.appendChild(newDot);
    } else if (!shouldShow && dot) {
      dot.remove();
    }
  }
  updateMonthMeta();
}

/* ---------------- 面板 ---------------- */

function openPanel(key) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);

  if (date.getFullYear() !== state.view.getFullYear() || date.getMonth() !== state.view.getMonth()) {
    state.view = firstOfMonth(date);
  }

  state.selected = key;

  const isToday = key === todayKey();
  dom.panelDate.textContent =
    `${m} 月 ${d} 日 · 周${WEEKDAY_CN[date.getDay()]}${isToday ? ' · 今天' : ''}`;
  dom.memo.value = memos[key] || '';
  dom.saveHint.textContent = '输入即自动保存';

  closeEventForm();
  render();
  renderAgenda();
  renderFocusSummary();

  dom.panel.classList.add('is-open');
  dom.panel.setAttribute('aria-hidden', 'false');
  dom.panel.inert = false;
  dom.scrim.hidden = false;
  document.body.classList.add('has-panel');

  dom.memo.focus({ preventScroll: true });
}

function closePanel() {
  flushSave();
  state.selected = null;
  closeEventForm();

  dom.panel.classList.remove('is-open');
  dom.panel.setAttribute('aria-hidden', 'true');
  dom.panel.inert = true;
  dom.scrim.hidden = true;
  document.body.classList.remove('has-panel');

  render();
}

/* ---------------- 备忘保存 ---------------- */

function saveNow() {
  if (!state.selected) return;

  const key = state.selected;
  const value = dom.memo.value;

  if (value.trim() === '') delete memos[key];
  else memos[key] = value;

  writeJSON(MEMO_KEY, memos);
  updateDayVisual(key);

  const now = new Date();
  dom.saveHint.textContent = `已保存 ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, AUTOSAVE_DELAY);
}

function flushSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    saveNow();
  }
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

/* ---------------- 通知与提示条 ---------------- */

function bumpUnread() {
  unread += 1;
  document.title = `(${unread}) ${BASE_TITLE}`;
}

function addToast({ title, meta, info = false, autoCloseMs = 0 }) {
  const el = document.createElement('div');
  el.className = 'toast' + (info ? ' toast--info' : '');

  const t = document.createElement('p');
  t.className = 'toast__title';
  t.textContent = title;

  const m = document.createElement('p');
  m.className = 'toast__meta';
  m.textContent = meta;

  const actions = document.createElement('div');
  actions.className = 'toast__actions';

  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'btn btn--mini';
  ok.textContent = '知道了';
  ok.addEventListener('click', () => el.remove());

  actions.appendChild(ok);
  el.append(t, m, actions);
  dom.toasts.appendChild(el);

  if (autoCloseMs > 0) setTimeout(() => el.remove(), autoCloseMs);
  return el;
}

function flash(message) {
  addToast({ title: message, meta: '', info: true, autoCloseMs: 2600 });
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

/* ---------------- 模块 D：番茄学习钟 ---------------- */

const POMO_PHASE_LABEL = { focus: '专注', short: '短休', long: '长休' };

function pomoNow() {
  return pomoNowOverride === null ? Date.now() : pomoNowOverride;
}

function defaultPomo() {
  return {
    mode: 'pomodoro',
    phase: 'focus',
    round: 1,
    status: 'idle',
    endsAt: 0,
    startedAt: 0,
    remainingMs: 25 * 60000,
    elapsedMs: 0,
    eventId: '',
    customMinutes: 25,
    soundEnabled: true,
    settings: { focus: 25, short: 5, long: 15, rounds: 4 },
  };
}

function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function pomoTotalMsFor(s) {
  if (s.mode === 'pomodoro') return s.settings[s.phase] * 60000;
  if (s.mode === 'countdown') return s.customMinutes * 60000;
  return 0;
}

function pomoTotalMs() {
  return pomoTotalMsFor(pomo);
}

function loadPomo() {
  const def = defaultPomo();
  const raw = readJSON(POMO_KEY, null);
  if (!raw || typeof raw !== 'object') return def;

  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const out = {
    mode: ['pomodoro', 'countdown', 'countup'].indexOf(raw.mode) >= 0 ? raw.mode : 'pomodoro',
    phase: ['focus', 'short', 'long'].indexOf(raw.phase) >= 0 ? raw.phase : 'focus',
    round: clampInt(raw.round, 1, 1, 12),
    status: ['idle', 'running', 'paused'].indexOf(raw.status) >= 0 ? raw.status : 'idle',
    endsAt: Number.isFinite(raw.endsAt) ? raw.endsAt : 0,
    startedAt: Number.isFinite(raw.startedAt) ? raw.startedAt : 0,
    remainingMs: Number.isFinite(raw.remainingMs) ? raw.remainingMs : 0,
    elapsedMs: Number.isFinite(raw.elapsedMs) ? raw.elapsedMs : 0,
    eventId: typeof raw.eventId === 'string' ? raw.eventId : '',
    customMinutes: clampInt(raw.customMinutes, 25, 1, 600),
    soundEnabled: raw.soundEnabled !== false,
    settings: {
      focus: clampInt(s.focus, 25, 1, 180),
      short: clampInt(s.short, 5, 1, 60),
      long: clampInt(s.long, 15, 1, 180),
      rounds: clampInt(s.rounds, 4, 1, 12),
    },
  };
  if (out.round > out.settings.rounds) out.round = out.settings.rounds;
  if (out.status === 'running' && out.mode !== 'countup' && !out.endsAt) out.status = 'idle';
  if (out.status === 'idle') out.remainingMs = pomoTotalMsFor(out);
  return out;
}

function normalizeFocuslog(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((id) => {
    const r = raw[id];
    if (!r || typeof r !== 'object') return;
    out[id] = {
      date: typeof r.date === 'string' ? r.date : '',
      startedAt: Number.isFinite(r.startedAt) ? r.startedAt : 0,
      endedAt: Number.isFinite(r.endedAt) ? r.endedAt : 0,
      mode: typeof r.mode === 'string' ? r.mode : 'pomodoro',
      minutes: Number.isFinite(r.minutes) ? r.minutes : 0,
      eventId: typeof r.eventId === 'string' ? r.eventId : null,
    };
  });
  return out;
}

function persistPomo() {
  writeJSON(POMO_KEY, pomo);
}

function persistFocuslog() {
  writeJSON(FOCUSLOG_KEY, focuslog);
}

function sumFocusForDay(key) {
  let count = 0;
  let minutes = 0;
  Object.values(focuslog).forEach((r) => {
    if (!r || r.date !== key) return;
    count += 1;
    minutes += Number(r.minutes) || 0;
  });
  return { count, minutes: Math.round(minutes) };
}

function renderFocusSummary() {
  const exp = document.getElementById('focusSummary');
  if (state.selected && exp) {
    const sum = sumFocusForDay(state.selected);
    exp.textContent = `专注：${sum.count} 次 · ${sum.minutes} 分钟`;
  }
  const todaySum = sumFocusForDay(todayKey());
  if (pomoEls.today) {
    pomoEls.today.textContent = `今日专注：${todaySum.count} 次 · ${todaySum.minutes} 分钟`;
  }
}

function pomoRemainingMs() {
  if (pomo.mode === 'countup') {
    return pomo.status === 'running'
      ? Math.max(0, pomoNow() - pomo.startedAt)
      : (pomo.elapsedMs || 0);
  }
  if (pomo.status === 'running') return Math.max(0, pomo.endsAt - pomoNow());
  if (pomo.status === 'paused') return pomo.remainingMs;
  return pomoTotalMs();
}

function fmtPomo(ms, isCountup) {
  const sec = Math.max(0, isCountup ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
  return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;
}

function setInputValue(el, value) {
  if (document.activeElement !== el) el.value = String(value);
}

function syncPomoInputs() {
  setInputValue(pomoEls.focus, pomo.settings.focus);
  setInputValue(pomoEls.short, pomo.settings.short);
  setInputValue(pomoEls.long, pomo.settings.long);
  setInputValue(pomoEls.rounds, pomo.settings.rounds);
  setInputValue(pomoEls.customMin, pomo.customMinutes);
  pomoEls.sound.checked = Boolean(pomo.soundEnabled);
}

function refreshPomoEventOptions() {
  if (!pomoEls.event) return;
  const today = todayKey();
  const list = Object.values(events)
    .filter((e) => !e.done && eventDateKey(e) === today)
    .sort((a, b) => a.dueAt - b.dueAt);
  const current = pomo.eventId || '';

  pomoEls.event.replaceChildren();

  const none = document.createElement('option');
  none.value = '';
  none.textContent = '不关联';
  pomoEls.event.appendChild(none);

  list.forEach((e) => {
    const opt = document.createElement('option');
    opt.value = e.id;
    opt.textContent = `${e.title} · ${fmtDateTime(e.dueAt)}`;
    pomoEls.event.appendChild(opt);
  });

  if (current && !list.some((e) => e.id === current)) {
    pomo.eventId = '';
    persistPomo();
  }
  pomoEls.event.value = pomo.eventId || '';
}

function renderPomo() {
  if (!pomoEls.modal) return;

  pomoEls.tabs.forEach((tab) => {
    const active = tab.dataset.mode === pomo.mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  const remaining = pomoRemainingMs();
  pomoEls.time.textContent = fmtPomo(remaining, pomo.mode === 'countup');

  const statusText = pomo.status === 'running' ? '进行中' : pomo.status === 'paused' ? '已暂停' : '未开始';
  if (pomo.mode === 'pomodoro') {
    const phase = POMO_PHASE_LABEL[pomo.phase] || '专注';
    const roundText = pomo.phase === 'focus' ? ` · 第 ${pomo.round} 轮` : '';
    pomoEls.phase.textContent = `${phase} · ${statusText}${roundText}`;
  } else if (pomo.mode === 'countdown') {
    pomoEls.phase.textContent = `倒计时 · ${statusText}`;
  } else {
    pomoEls.phase.textContent = `正计时 · ${statusText}`;
  }

  pomoEls.start.textContent = pomo.status === 'running' ? '暂停' : pomo.status === 'paused' ? '继续' : '开始';
  pomoEls.reset.hidden = pomo.status === 'idle';
  pomoEls.skip.hidden = pomo.mode !== 'pomodoro';
  pomoEls.end.hidden = pomo.mode !== 'countup';

  if (pomo.mode === 'countup') {
    pomoEls.progressWrap.hidden = true;
  } else {
    pomoEls.progressWrap.hidden = false;
    const total = pomoTotalMs();
    const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0;
    pomoEls.progress.style.width = pct + '%';
  }

  pomoEls.configPomodoro.hidden = pomo.mode !== 'pomodoro';
  pomoEls.configCountdown.hidden = pomo.mode !== 'countdown';
  pomoEls.configCountup.hidden = pomo.mode !== 'countup';

  syncPomoInputs();
  renderFocusSummary();
}

function pomoBegin() {
  const now = pomoNow();
  if (pomo.status === 'paused') {
    if (pomo.mode === 'countup') pomo.startedAt = now - pomo.elapsedMs;
    else pomo.endsAt = now + pomo.remainingMs;
  } else {
    if (pomo.mode === 'countup') {
      pomo.startedAt = now;
      pomo.elapsedMs = 0;
    } else {
      const total = pomoTotalMs();
      pomo.startedAt = now;
      pomo.endsAt = now + total;
      pomo.remainingMs = total;
    }
  }
  pomo.status = 'running';
  persistPomo();
  renderPomo();
}

function pomoPause() {
  if (pomo.status !== 'running') return;
  const now = pomoNow();
  if (pomo.mode === 'countup') {
    pomo.elapsedMs = Math.max(0, now - pomo.startedAt);
    pomo.startedAt = 0;
  } else {
    pomo.remainingMs = Math.max(0, pomo.endsAt - now);
    pomo.endsAt = 0;
  }
  pomo.status = 'paused';
  persistPomo();
  renderPomo();
}

function pomoToggle() {
  if (pomo.status === 'running') pomoPause();
  else pomoBegin();
}

function pomoReset() {
  pomo.status = 'idle';
  pomo.endsAt = 0;
  pomo.startedAt = 0;
  pomo.elapsedMs = 0;
  pomo.remainingMs = pomoTotalMs();
  persistPomo();
  renderPomo();
}

function advancePomoPhase() {
  if (pomo.phase === 'focus') {
    pomo.phase = pomo.round >= pomo.settings.rounds ? 'long' : 'short';
  } else if (pomo.phase === 'short') {
    pomo.phase = 'focus';
    pomo.round = Math.min(pomo.round + 1, pomo.settings.rounds);
  } else {
    pomo.phase = 'focus';
    pomo.round = 1;
  }
  pomo.status = 'idle';
  pomo.endsAt = 0;
  pomo.startedAt = 0;
  pomo.remainingMs = pomoTotalMs();
}

function pomoSkip() {
  if (pomo.mode !== 'pomodoro') return;
  advancePomoPhase();
  persistPomo();
  renderPomo();
}

function playPomoBeep() {
  if (!pomo.soundEnabled) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!pomoAudioCtx) pomoAudioCtx = new Ctx();
    if (pomoAudioCtx.state === 'suspended') pomoAudioCtx.resume();
    const t0 = pomoAudioCtx.currentTime;
    [0, 0.32].forEach((offset) => {
      const osc = pomoAudioCtx.createOscillator();
      const gain = pomoAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.24);
      osc.connect(gain);
      gain.connect(pomoAudioCtx.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.26);
    });
  } catch (err) {
    console.warn('提示音播放失败', err);
  }
}

function notifyPomo(title, body) {
  addToast({ title, meta: body });
  bumpUnread();
  if (settings.notifyEnabled && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification('学习工作台 · 番茄钟', {
        body: `${title}\n${body}`,
        tag: 'pomo-' + Date.now(),
      });
    } catch (err) {
      console.warn('系统通知发送失败', err);
    }
  }
  playPomoBeep();
}

function addFocusRecord(record) {
  const id = 'foc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  focuslog[id] = record;
  persistFocuslog();
  renderFocusSummary();
}

function runPomoTick() {
  if (pomo.status !== 'running') return;
  const now = pomoNow();

  if (pomo.mode === 'countup') {
    if (pomoModalOpen) renderPomo();
    return;
  }

  if (now < pomo.endsAt) {
    if (pomoModalOpen) renderPomo();
    return;
  }

  const endedAt = pomo.endsAt;
  const startedAt = pomo.startedAt || (endedAt - pomoTotalMs());
  let toastTitle = '';
  let toastBody = '';

  if (pomo.mode === 'countdown') {
    const minutes = pomo.customMinutes;
    addFocusRecord({
      date: toKey(new Date(endedAt)),
      startedAt,
      endedAt,
      mode: 'countdown',
      minutes,
      eventId: pomo.eventId || null,
    });
    toastTitle = '⏱ 倒计时结束';
    toastBody = `已专注 ${minutes} 分钟`;
    pomo.status = 'idle';
    pomo.endsAt = 0;
    pomo.startedAt = 0;
    pomo.remainingMs = pomoTotalMs();
  } else {
    if (pomo.phase === 'focus') {
      const minutes = pomo.settings.focus;
      addFocusRecord({
        date: toKey(new Date(endedAt)),
        startedAt,
        endedAt,
        mode: 'pomodoro',
        minutes,
        eventId: pomo.eventId || null,
      });
      toastTitle = '🍅 专注完成';
      toastBody = `完成第 ${pomo.round} 轮专注（${minutes} 分钟），休息一下吧`;
    } else {
      toastTitle = pomo.phase === 'short' ? '☕ 短休结束' : '☕ 长休结束';
      toastBody = '开始下一轮专注吧';
    }
    advancePomoPhase();
  }

  persistPomo();
  notifyPomo(toastTitle, toastBody);
  if (pomoModalOpen) renderPomo();
  renderFocusSummary();
}

function pomoEndCountup() {
  if (pomo.mode !== 'countup') return;
  const now = pomoNow();
  const elapsed = pomo.status === 'running' ? Math.max(0, now - pomo.startedAt) : pomo.elapsedMs;
  if (elapsed >= 60000) {
    const minutes = Math.max(1, Math.round(elapsed / 60000));
    addFocusRecord({
      date: toKey(new Date(now)),
      startedAt: now - elapsed,
      endedAt: now,
      mode: 'countup',
      minutes,
      eventId: pomo.eventId || null,
    });
    notifyPomo('⏱ 正计时已记录', `本次专注 ${minutes} 分钟`);
  } else if (elapsed > 0) {
    flash('不足 1 分钟，未记录');
  }
  pomo.status = 'idle';
  pomo.endsAt = 0;
  pomo.startedAt = 0;
  pomo.elapsedMs = 0;
  pomo.remainingMs = 0;
  persistPomo();
  renderPomo();
}

function onPomoSettingChange() {
  pomo.settings.focus = clampInt(pomoEls.focus.value, 25, 1, 180);
  pomo.settings.short = clampInt(pomoEls.short.value, 5, 1, 60);
  pomo.settings.long = clampInt(pomoEls.long.value, 15, 1, 180);
  pomo.settings.rounds = clampInt(pomoEls.rounds.value, 4, 1, 12);
  if (pomo.round > pomo.settings.rounds) pomo.round = pomo.settings.rounds;
  pomo.customMinutes = clampInt(pomoEls.customMin.value, 25, 1, 600);
  if (pomo.status === 'idle') pomo.remainingMs = pomoTotalMs();
  syncPomoInputs();
  persistPomo();
  renderPomo();
}

function openPomo() {
  pomoModalOpen = true;
  pomoEls.scrim.classList.add('is-open');
  pomoEls.modal.classList.add('is-open');
  pomoEls.modal.setAttribute('aria-hidden', 'false');
  pomoEls.modal.inert = false;
  document.body.classList.add('has-pomo');
  refreshPomoEventOptions();
  syncPomoInputs();
  renderPomo();
}

function closePomo() {
  pomoModalOpen = false;
  pomoEls.scrim.classList.remove('is-open');
  pomoEls.modal.classList.remove('is-open');
  pomoEls.modal.setAttribute('aria-hidden', 'true');
  pomoEls.modal.inert = true;
  document.body.classList.remove('has-pomo');
}

function initPomodoro() {
  pomoEls.btn.addEventListener('click', openPomo);
  pomoEls.close.addEventListener('click', closePomo);
  pomoEls.scrim.addEventListener('click', closePomo);
  pomoEls.start.addEventListener('click', pomoToggle);
  pomoEls.reset.addEventListener('click', pomoReset);
  pomoEls.skip.addEventListener('click', pomoSkip);
  pomoEls.end.addEventListener('click', pomoEndCountup);

  pomoEls.event.addEventListener('change', () => {
    pomo.eventId = pomoEls.event.value || '';
    persistPomo();
  });

  [pomoEls.focus, pomoEls.short, pomoEls.long, pomoEls.rounds, pomoEls.customMin].forEach((el) => {
    el.addEventListener('change', onPomoSettingChange);
  });

  pomoEls.sound.addEventListener('change', () => {
    pomo.soundEnabled = pomoEls.sound.checked;
    persistPomo();
  });

  pomoEls.tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const next = tab.dataset.mode;
      if (!next || next === pomo.mode) return;
      if (pomo.status !== 'idle') flash('已切换模式，原计时已停止');
      pomo.mode = next;
      pomo.status = 'idle';
      pomo.endsAt = 0;
      pomo.startedAt = 0;
      pomo.elapsedMs = 0;
      if (next === 'pomodoro') {
        pomo.phase = 'focus';
        pomo.round = 1;
      }
      pomo.remainingMs = pomoTotalMs();
      persistPomo();
      syncPomoInputs();
      renderPomo();
    });
  });

  pomoEls.modal.inert = true;
  syncPomoInputs();
  renderPomo();
  setInterval(runPomoTick, 250);
}

/* ---------------- 事件绑定 ---------------- */

dom.grid.addEventListener('click', (event) => {
  const cell = event.target.closest('.day');
  if (!cell) return;
  openPanel(cell.dataset.date);
});

dom.memo.addEventListener('input', scheduleSave);
dom.memo.addEventListener('blur', flushSave);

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

document.getElementById('prevBtn').addEventListener('click', () => {
  state.view = new Date(state.view.getFullYear(), state.view.getMonth() - 1, 1);
  render();
});

document.getElementById('nextBtn').addEventListener('click', () => {
  state.view = new Date(state.view.getFullYear(), state.view.getMonth() + 1, 1);
  render();
});

document.getElementById('todayBtn').addEventListener('click', () => {
  state.view = firstOfMonth(new Date());
  openPanel(todayKey());
});

document.getElementById('closeBtn').addEventListener('click', closePanel);
dom.scrim.addEventListener('click', closePanel);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (pomoModalOpen) closePomo();
  else if (state.selected) closePanel();
});

window.addEventListener('focus', () => {
  unread = 0;
  document.title = BASE_TITLE;
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    runReminderTick();
    runPomoTick();
  }
});

window.addEventListener('storage', (event) => {
  if (event.key === MEMO_KEY) {
    memos = readJSON(MEMO_KEY, {});
    render();
    if (state.selected) dom.memo.value = memos[state.selected] || '';
  }
  if (event.key === EVENT_KEY) {
    events = normalizeEvents(readJSON(EVENT_KEY, {}));
    render();
    if (state.selected) renderAgenda();
    if (pomoModalOpen) refreshPomoEventOptions();
  }
  if (event.key === FOCUSLOG_KEY) {
    focuslog = normalizeFocuslog(readJSON(FOCUSLOG_KEY, {}));
    renderFocusSummary();
  }
  if (event.key === POMO_KEY) {
    pomo = loadPomo();
    refreshPomoEventOptions();
    syncPomoInputs();
    renderPomo();
  }
});

/* ---------------- 启动 ---------------- */

dom.panel.inert = true;
render();
setInterval(runReminderTick, TICK_MS);
runReminderTick();
initPomodoro();
renderFocusSummary();
