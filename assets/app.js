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
const TT_KEY = 'study-calendar:timetable:v1';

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

const ttEls = {
  btn: document.getElementById('timetableBtn'),
  close: document.getElementById('ttClose'),
  scrim: document.getElementById('ttScrim'),
  modal: document.getElementById('ttModal'),
  weekLabel: document.getElementById('ttWeekLabel'),
  prevWeek: document.getElementById('ttPrevWeek'),
  nextWeek: document.getElementById('ttNextWeek'),
  thisWeek: document.getElementById('ttThisWeek'),
  importBtn: document.getElementById('ttImportBtn'),
  periodsToggle: document.getElementById('ttPeriodsToggle'),
  periods: document.getElementById('ttPeriods'),
  printBtn: document.getElementById('ttPrintBtn'),
  printDayBtn: document.getElementById('ttPrintDayBtn'),
  template: document.getElementById('ttTemplate'),
  applyTarget: document.getElementById('ttApplyTarget'),
  applyTemplate: document.getElementById('ttApplyTemplate'),
  grid: document.getElementById('ttGrid'),
  blockForm: document.getElementById('ttBlockForm'),
  blockFormTitle: document.getElementById('ttBlockFormTitle'),
  blockTitle: document.getElementById('ttBlockTitle'),
  blockDate: document.getElementById('ttBlockDate'),
  blockStart: document.getElementById('ttBlockStart'),
  blockEnd: document.getElementById('ttBlockEnd'),
  blockNote: document.getElementById('ttBlockNote'),
  blockError: document.getElementById('ttBlockError'),
  blockCancel: document.getElementById('ttBlockCancel'),
  blockDelete: document.getElementById('ttBlockDelete'),
  importScrim: document.getElementById('ttImportScrim'),
  importModal: document.getElementById('ttImportModal'),
  importClose: document.getElementById('ttImportClose'),
  downloadCsv: document.getElementById('ttDownloadCsv'),
  csvFile: document.getElementById('ttCsvFile'),
  clearCourses: document.getElementById('ttClearCourses'),
  paste: document.getElementById('ttPaste'),
  importMsg: document.getElementById('ttImportMsg'),
  importParse: document.getElementById('ttImportParse'),
  importModes: Array.from(document.querySelectorAll('input[name="ttImportMode"]')),
  printArea: document.getElementById('printArea'),
  scheduleList: document.getElementById('scheduleList'),
  addBlockBtn: document.getElementById('addBlockBtn'),
};

const setEls = {
  btn: document.getElementById('settingsBtn'),
  close: document.getElementById('setClose'),
  scrim: document.getElementById('setScrim'),
  modal: document.getElementById('setModal'),
  exportBtn: document.getElementById('backupExport'),
  importFile: document.getElementById('backupImportFile'),
  msg: document.getElementById('backupMsg'),
  confirm: document.getElementById('backupConfirm'),
  confirmText: document.getElementById('backupConfirmText'),
  confirmCancel: document.getElementById('backupConfirmCancel'),
  confirmYes: document.getElementById('backupConfirmYes'),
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

/* ---------------- 模块 B 状态 ---------------- */

let timetable = null;
let ttModalOpen = false;
let ttImportOpen = false;
let ttWeekStart = null;
let ttEditingBlockId = null;
let ttLastParse = null;

/* ---------------- 设置/备份状态 ---------------- */

let setModalOpen = false;
let backupPending = null;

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

    if (timetable && hasScheduleOn(key)) {
      const bar = document.createElement('span');
      bar.className = 'day__sched';
      cell.appendChild(bar);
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
  const schedCount = timetable ? countScheduleEntriesInMonth(year, month) : 0;

  const parts = [];
  if (memoCount) parts.push(`${memoCount} 条备忘`);
  if (evtCount) parts.push(`${evtCount} 个事件`);
  if (schedCount) parts.push(`${schedCount} 个日程`);
  dom.monthMeta.textContent = parts.length ? `本月 ${parts.join(' · ')}` : '';
  dom.emptyHint.hidden = memoCount > 0 || evtCount > 0 || schedCount > 0;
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
  renderScheduleList();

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

/* ---------------- 模块 B：每日日程表 ---------------- */

const DEFAULT_TT_PERIODS = [
  { start: '08:00', end: '08:45' },
  { start: '08:55', end: '09:40' },
  { start: '10:00', end: '10:45' },
  { start: '10:55', end: '11:40' },
  { start: '14:00', end: '14:45' },
  { start: '14:55', end: '15:40' },
  { start: '16:00', end: '16:45' },
  { start: '16:55', end: '17:40' },
  { start: '19:00', end: '19:45' },
  { start: '19:55', end: '20:40' },
  { start: '20:50', end: '21:35' },
  { start: '21:45', end: '22:30' },
];

const TT_TEMPLATES = {
  study: {
    name: '学习日',
    blocks: [
      { start: '07:30', end: '08:00', title: '早读' },
      { start: '08:00', end: '11:30', title: '上午学习' },
      { start: '14:00', end: '17:30', title: '下午学习' },
      { start: '19:00', end: '22:00', title: '晚自习' },
    ],
  },
  classday: {
    name: '上课日',
    blocks: [
      { start: '08:00', end: '11:40', title: '上午上课' },
      { start: '14:00', end: '17:40', title: '下午上课' },
      { start: '19:00', end: '21:35', title: '晚自习' },
    ],
  },
  weekend: {
    name: '周末',
    blocks: [
      { start: '09:00', end: '11:30', title: '上午复习' },
      { start: '14:00', end: '17:00', title: '下午学习' },
      { start: '19:00', end: '21:00', title: '晚间复习' },
    ],
  },
  empty: { name: '空白', blocks: [] },
};

function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isValidDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function defaultTimetable() {
  return {
    periods: DEFAULT_TT_PERIODS.map((p) => ({ start: p.start, end: p.end })),
    courses: {},
    blocks: {},
  };
}

function normalizeTimetable(raw) {
  const def = defaultTimetable();
  if (!raw || typeof raw !== 'object') return def;

  const periods = Array.isArray(raw.periods) && raw.periods.length === DEFAULT_TT_PERIODS.length
    ? raw.periods.map((p, i) => ({
        start: p && isValidTime(p.start) ? p.start : DEFAULT_TT_PERIODS[i].start,
        end: p && isValidTime(p.end) ? p.end : DEFAULT_TT_PERIODS[i].end,
      }))
    : def.periods;

  const courses = {};
  if (raw.courses && typeof raw.courses === 'object') {
    Object.keys(raw.courses).forEach((id) => {
      const c = raw.courses[id];
      if (!c || typeof c !== 'object') return;
      const weekday = clampInt(c.weekday, 0, 0, 7);
      const startPeriod = clampInt(c.startPeriod, 0, 1, periods.length);
      const endPeriod = clampInt(c.endPeriod, 0, 1, periods.length);
      if (!weekday || !startPeriod || !endPeriod || startPeriod > endPeriod) return;
      courses[id] = {
        id,
        name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : '未命名课程',
        teacher: typeof c.teacher === 'string' ? c.teacher : '',
        location: typeof c.location === 'string' ? c.location : '',
        weekday,
        startPeriod,
        endPeriod,
      };
    });
  }

  const blocks = {};
  if (raw.blocks && typeof raw.blocks === 'object') {
    Object.keys(raw.blocks).forEach((id) => {
      const b = raw.blocks[id];
      if (!b || typeof b !== 'object') return;
      if (!isValidDateKey(b.date) || !isValidTime(b.start) || !isValidTime(b.end)) return;
      blocks[id] = {
        id,
        date: b.date,
        start: b.start,
        end: b.end,
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : '未命名日程',
        note: typeof b.note === 'string' ? b.note : '',
      };
    });
  }

  return { periods, courses, blocks };
}

function loadTimetable() {
  return normalizeTimetable(readJSON(TT_KEY, null));
}

function persistTimetable() {
  writeJSON(TT_KEY, timetable);
}

function ttDateFromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const off = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - off);
  return d;
}

function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

function ttWeekDates() {
  const out = [];
  for (let i = 0; i < 7; i += 1) out.push(addDays(ttWeekStart, i));
  return out;
}

function ttDayIndex(key) {
  const wd = ttDateFromKey(key).getDay();
  return wd === 0 ? 7 : wd;
}

function blockEntriesForDay(key) {
  return Object.values(timetable.blocks)
    .filter((b) => b.date === key)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((b) => ({
      type: 'block',
      id: b.id,
      title: b.title,
      start: b.start,
      end: b.end,
      note: b.note || '',
      meta: b.note || '',
    }));
}

function courseEntriesForDay(key) {
  const wd = ttDayIndex(key);
  return Object.values(timetable.courses)
    .filter((c) => c.weekday === wd)
    .sort((a, b) => a.startPeriod - b.startPeriod)
    .map((c) => ({
      type: 'course',
      id: c.id,
      title: c.name,
      start: timetable.periods[c.startPeriod - 1].start,
      end: timetable.periods[c.endPeriod - 1].end,
      note: '',
      meta: [c.location, c.teacher, `第 ${c.startPeriod}–${c.endPeriod} 节`].filter(Boolean).join(' · '),
    }));
}

function entriesForDay(key) {
  if (!timetable) return [];
  return courseEntriesForDay(key)
    .concat(blockEntriesForDay(key))
    .sort((a, b) => a.start.localeCompare(b.start));
}

function hasScheduleOn(key) {
  return timetable ? entriesForDay(key).length > 0 : false;
}

function countScheduleEntriesInMonth(year, month) {
  if (!timetable) return 0;
  let total = 0;
  const days = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= days; d += 1) {
    total += entriesForDay(toKey(new Date(year, month, d))).length;
  }
  return total;
}

function fmtScheduleTime(entry) {
  return `${entry.start}–${entry.end}`;
}

function buildScheduleItem(entry) {
  const li = document.createElement('li');
  li.className = 'agenda__item agenda__item--sched';
  li.dataset.type = entry.type;
  li.dataset.id = entry.id;
  if (entry.type === 'block') li.dataset.editBlock = entry.id;

  const time = document.createElement('span');
  time.className = 'sched-time';
  time.textContent = fmtScheduleTime(entry);

  const main = document.createElement('div');
  main.className = 'sched-main';

  const title = document.createElement('p');
  title.className = 'sched-title';
  title.textContent = entry.title;

  const meta = document.createElement('p');
  meta.className = 'sched-meta';
  meta.textContent = entry.type === 'course' ? entry.meta : (entry.note || '');

  main.append(title, meta);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'sched-del';
  del.dataset.del = '1';
  del.textContent = '✕';
  del.setAttribute('aria-label', '删除日程');

  li.append(time, main, del);
  return li;
}

function renderScheduleList() {
  if (!ttEls.scheduleList) return;
  if (!state.selected) {
    ttEls.scheduleList.replaceChildren();
    return;
  }
  const list = entriesForDay(state.selected);
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'agenda__item agenda__item--muted';
    li.textContent = '这一天还没有日程。';
    ttEls.scheduleList.replaceChildren(li);
    return;
  }
  ttEls.scheduleList.replaceChildren(...list.map(buildScheduleItem));
}

function fmtDateRange(monday) {
  const end = addDays(monday, 6);
  const y1 = monday.getFullYear();
  const m1 = monday.getMonth() + 1;
  const d1 = monday.getDate();
  const y2 = end.getFullYear();
  const m2 = end.getMonth() + 1;
  const d2 = end.getDate();
  return `${y1} 年 ${m1} 月 ${d1} 日 – ${y2 === y1 ? '' : y2 + ' 年 '}${m2} 月 ${d2} 日`;
}

function refreshApplyTargets() {
  if (!ttEls.applyTarget) return;
  const prev = ttEls.applyTarget.value;
  const days = ttWeekDates();
  const today = todayKey();

  ttEls.applyTarget.replaceChildren();
  days.forEach((d) => {
    const key = toKey(d);
    const opt = document.createElement('option');
    opt.value = 'day:' + key;
    opt.textContent = `周${WEEKDAY_CN[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}`;
    ttEls.applyTarget.appendChild(opt);
  });
  const weekOpt = document.createElement('option');
  weekOpt.value = 'week';
  weekOpt.textContent = '整周';
  ttEls.applyTarget.appendChild(weekOpt);

  if (prev && Array.from(ttEls.applyTarget.options).some((o) => o.value === prev)) {
    ttEls.applyTarget.value = prev;
  } else if (state.selected && days.some((d) => toKey(d) === state.selected)) {
    ttEls.applyTarget.value = 'day:' + state.selected;
  } else if (days.some((d) => toKey(d) === today)) {
    ttEls.applyTarget.value = 'day:' + today;
  } else {
    ttEls.applyTarget.value = 'day:' + toKey(days[0]);
  }
}

function renderWeekGrid() {
  const days = ttWeekDates();
  const today = todayKey();
  const frag = document.createDocumentFragment();

  days.forEach((d) => {
    const key = toKey(d);
    const col = document.createElement('div');
    col.className = 'tt-day' + (key === today ? ' is-today' : '');
    col.dataset.day = key;

    const head = document.createElement('div');
    head.className = 'tt-day__head';

    const titleWrap = document.createElement('strong');
    titleWrap.textContent = `周${WEEKDAY_CN[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}`;

    const tools = document.createElement('span');
    tools.className = 'tt-day__tools';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'tt-day__add';
    addBtn.dataset.addDay = key;
    addBtn.textContent = '＋';
    addBtn.setAttribute('aria-label', `在 ${d.getMonth() + 1} 月 ${d.getDate()} 日新增日程`);

    tools.appendChild(addBtn);
    head.append(titleWrap, tools);
    col.appendChild(head);

    const items = document.createElement('div');
    items.className = 'tt-day__items';

    const list = entriesForDay(key);
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'tt-empty';
      empty.textContent = '—';
      items.appendChild(empty);
    } else {
      list.forEach((entry) => {
        const card = document.createElement('div');
        card.className = 'tt-card' + (entry.type === 'course' ? ' tt-card--course' : ' tt-card--block');

        if (entry.type === 'block') {
          card.dataset.editBlock = entry.id;
          card.title = '点击编辑';
        }

        const time = document.createElement('span');
        time.className = 'tt-card__time';
        time.textContent = fmtScheduleTime(entry);

        const name = document.createElement('span');
        name.className = 'tt-card__title';
        name.textContent = entry.title;

        card.append(time, name);

        if (entry.meta) {
          const meta = document.createElement('span');
          meta.className = 'tt-card__meta';
          meta.textContent = entry.meta;
          card.appendChild(meta);
        }

        items.appendChild(card);
      });
    }

    col.appendChild(items);
    frag.appendChild(col);
  });

  ttEls.grid.replaceChildren(frag);
}

function renderTimetable() {
  if (!ttModalOpen || !timetable) return;
  ttEls.weekLabel.textContent = fmtDateRange(ttWeekStart);
  refreshApplyTargets();
  renderWeekGrid();
}

function renderPeriodsEditor() {
  ttEls.periods.replaceChildren();
  const grid = document.createElement('div');
  grid.className = 'tt-periods__grid';

  timetable.periods.forEach((p, i) => {
    const item = document.createElement('label');
    item.className = 'tt-periods__item';
    const name = document.createElement('span');
    name.textContent = `第 ${i + 1} 节`;

    const start = document.createElement('input');
    start.type = 'time';
    start.value = p.start;
    start.dataset.period = String(i);
    start.dataset.field = 'start';

    const sep = document.createElement('span');
    sep.textContent = '–';

    const end = document.createElement('input');
    end.type = 'time';
    end.value = p.end;
    end.dataset.period = String(i);
    end.dataset.field = 'end';

    item.append(name, start, sep, end);
    grid.appendChild(item);
  });

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn btn--mini btn--primary';
  saveBtn.id = 'ttSavePeriods';
  saveBtn.textContent = '保存节次时间';
  saveBtn.addEventListener('click', savePeriods);

  ttEls.periods.append(grid, saveBtn);
}

function savePeriods() {
  const inputs = ttEls.periods.querySelectorAll('input[data-period]');
  const next = DEFAULT_TT_PERIODS.map((p) => ({ start: p.start, end: p.end }));
  let bad = null;

  inputs.forEach((input) => {
    const i = Number(input.dataset.period);
    const field = input.dataset.field;
    if (!isValidTime(input.value)) {
      bad = `第 ${i + 1} 节的时间格式不对`;
      return;
    }
    next[i][field] = input.value;
  });

  if (bad) {
    flash(bad);
    return;
  }
  if (next.some((p) => p.start >= p.end)) {
    flash('结束时间要晚于开始时间');
    return;
  }

  timetable.periods = next;
  persistTimetable();
  renderPeriodsEditor();
  renderTimetable();
  render();
  if (state.selected) renderScheduleList();
  flash('节次时间已保存');
}

function openBlockForm(id, prefillDate) {
  ttEditingBlockId = id || null;
  ttEls.blockError.hidden = true;
  ttEls.blockError.textContent = '';

  if (id && timetable.blocks[id]) {
    const b = timetable.blocks[id];
    ttEls.blockFormTitle.textContent = '编辑日程';
    ttEls.blockTitle.value = b.title;
    ttEls.blockDate.value = b.date;
    ttEls.blockStart.value = b.start;
    ttEls.blockEnd.value = b.end;
    ttEls.blockNote.value = b.note || '';
    ttEls.blockDelete.hidden = false;
  } else {
    ttEditingBlockId = null;
    ttEls.blockFormTitle.textContent = '新增日程';
    ttEls.blockTitle.value = '';
    ttEls.blockDate.value = prefillDate || (state.selected || todayKey());
    ttEls.blockStart.value = '08:00';
    ttEls.blockEnd.value = '09:00';
    ttEls.blockNote.value = '';
    ttEls.blockDelete.hidden = true;
  }

  ttEls.blockForm.hidden = false;
  ttEls.blockTitle.focus({ preventScroll: true });
  if (typeof ttEls.blockForm.scrollIntoView === 'function') {
    ttEls.blockForm.scrollIntoView({ block: 'nearest' });
  }
}

function closeBlockForm() {
  ttEls.blockForm.hidden = true;
  ttEditingBlockId = null;
}

function submitBlockForm(event) {
  event.preventDefault();
  const title = ttEls.blockTitle.value.trim();
  const date = ttEls.blockDate.value;
  const start = ttEls.blockStart.value;
  const end = ttEls.blockEnd.value;
  const note = ttEls.blockNote.value.trim();

  if (!title) {
    ttEls.blockError.textContent = '先写个标题';
    ttEls.blockError.hidden = false;
    return;
  }
  if (!isValidDateKey(date)) {
    ttEls.blockError.textContent = '选一个日期';
    ttEls.blockError.hidden = false;
    return;
  }
  if (!isValidTime(start) || !isValidTime(end)) {
    ttEls.blockError.textContent = '开始和结束时间都要填';
    ttEls.blockError.hidden = false;
    return;
  }
  if (start >= end) {
    ttEls.blockError.textContent = '结束时间要晚于开始时间';
    ttEls.blockError.hidden = false;
    return;
  }

  if (ttEditingBlockId && timetable.blocks[ttEditingBlockId]) {
    const b = timetable.blocks[ttEditingBlockId];
    b.title = title;
    b.date = date;
    b.start = start;
    b.end = end;
    b.note = note;
  } else {
    const id = 'blk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    timetable.blocks[id] = { id, date, start, end, title, note };
  }

  persistTimetable();
  closeBlockForm();
  renderTimetable();
  render();
  if (state.selected) renderScheduleList();
}

function deleteBlock(id) {
  if (!timetable.blocks[id]) return;
  delete timetable.blocks[id];
  persistTimetable();
  closeBlockForm();
  renderTimetable();
  render();
  if (state.selected) renderScheduleList();
}

function addBlockRecord(date, start, end, title, note) {
  const id = 'blk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  timetable.blocks[id] = { id, date, start, end, title, note: note || '' };
}

function applyTimetableTemplate() {
  const tpl = TT_TEMPLATES[ttEls.template.value];
  if (!tpl) return;
  const target = ttEls.applyTarget.value;
  const days = ttWeekDates().map(toKey);

  if (target === 'week') {
    Object.keys(timetable.blocks).forEach((id) => {
      if (days.indexOf(timetable.blocks[id].date) >= 0) delete timetable.blocks[id];
    });
    days.forEach((key) => {
      tpl.blocks.forEach((b) => addBlockRecord(key, b.start, b.end, b.title, ''));
    });
  } else {
    const key = target.replace(/^day:/, '');
    Object.keys(timetable.blocks).forEach((id) => {
      if (timetable.blocks[id].date === key) delete timetable.blocks[id];
    });
    tpl.blocks.forEach((b) => addBlockRecord(key, b.start, b.end, b.title, ''));
  }

  persistTimetable();
  renderTimetable();
  render();
  if (state.selected) renderScheduleList();
  flash(`已套用模板「${tpl.name}」`);
}

function openTimetable(focusKey, editBlockId, openForm) {
  if (!timetable) timetable = loadTimetable();
  ttModalOpen = true;

  const base = focusKey ? ttDateFromKey(focusKey) : new Date();
  ttWeekStart = mondayOf(base);

  ttEls.scrim.classList.add('is-open');
  ttEls.modal.classList.add('is-open');
  ttEls.modal.setAttribute('aria-hidden', 'false');
  ttEls.modal.inert = false;
  document.body.classList.add('has-tt');

  renderTimetable();
  renderPeriodsEditor();

  if (editBlockId) openBlockForm(editBlockId);
  else if (openForm) openBlockForm(null, focusKey || todayKey());
  else closeBlockForm();
}

function closeTimetable() {
  ttModalOpen = false;
  closeBlockForm();
  ttEls.scrim.classList.remove('is-open');
  ttEls.modal.classList.remove('is-open');
  ttEls.modal.setAttribute('aria-hidden', 'true');
  ttEls.modal.inert = true;
  document.body.classList.remove('has-tt');
}

function openImport() {
  ttImportOpen = true;
  ttEls.importScrim.classList.add('is-open');
  ttEls.importModal.classList.add('is-open');
  ttEls.importModal.setAttribute('aria-hidden', 'false');
  ttEls.importModal.inert = false;
  ttEls.importMsg.hidden = true;
  ttEls.importMsg.textContent = '';
  ttEls.paste.value = '';
  ttEls.csvFile.value = '';
  ttEls.importModes.forEach((r) => { r.checked = r.value === 'replace'; });
  ttLastParse = null;
}

function closeImport() {
  ttImportOpen = false;
  ttEls.importScrim.classList.remove('is-open');
  ttEls.importModal.classList.remove('is-open');
  ttEls.importModal.setAttribute('aria-hidden', 'true');
  ttEls.importModal.inert = true;
}

function parseCsvLine(line, delim) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function parseWeekday(raw) {
  const s = String(raw || '').trim();
  if (/^[1-7]$/.test(s)) return Number(s);
  const map = {
    '周一': 1, '周二': 2, '周三': 3, '周四': 4, '周五': 5, '周六': 6, '周日': 7, '周天': 7,
    '星期一': 1, '星期二': 2, '星期三': 3, '星期四': 4, '星期五': 5, '星期六': 6, '星期日': 7, '星期天': 7,
  };
  return map[s] || 0;
}

function parseCourseText(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const courses = [];
  const errors = [];
  let firstNonEmpty = true;
  const maxP = timetable.periods.length;

  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    const lineNo = index + 1;
    const delim = line.indexOf('\t') >= 0 ? '\t' : ',';
    const cells = parseCsvLine(line, delim);

    if (firstNonEmpty) {
      firstNonEmpty = false;
      if (/^课程名?$/.test(cells[0]) || /^(course|课程名称)$/i.test(cells[0])) return;
    }

    if (cells.length < 6) {
      errors.push(`第 ${lineNo} 行：列数不足（需要 6 列）`);
      return;
    }

    const name = cells[0];
    const teacher = cells[1];
    const location = cells[2];
    const weekday = parseWeekday(cells[3]);
    const startPeriod = Number(cells[4]);
    const endPeriod = Number(cells[5]);

    if (!name) {
      errors.push(`第 ${lineNo} 行：课程名为空`);
      return;
    }
    if (!weekday) {
      errors.push(`第 ${lineNo} 行：星期应为 1–7 或 周一–周日`);
      return;
    }
    if (!Number.isInteger(startPeriod) || !Number.isInteger(endPeriod)
      || startPeriod < 1 || endPeriod > maxP || startPeriod > endPeriod) {
      errors.push(`第 ${lineNo} 行：节次应在 1–${maxP} 且开始≤结束`);
      return;
    }

    courses.push({ name, teacher, location, weekday, startPeriod, endPeriod });
  });

  if (!courses.length && !errors.length) errors.push('没有可导入的数据');
  return { courses, errors };
}

function applyImport() {
  const modeInput = ttEls.importModes.find((r) => r.checked);
  const mode = modeInput ? modeInput.value : 'replace';

  if (mode === 'replace') timetable.courses = {};
  ttLastParse.courses.forEach((c) => {
    const id = 'crs_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    timetable.courses[id] = {
      id,
      name: c.name,
      teacher: c.teacher,
      location: c.location,
      weekday: c.weekday,
      startPeriod: c.startPeriod,
      endPeriod: c.endPeriod,
    };
  });

  persistTimetable();
  renderTimetable();
  render();
  if (state.selected) renderScheduleList();
  closeImport();
  flash(`已导入 ${ttLastParse.courses.length} 门课程`);
}

function downloadCsvTemplate() {
  const rows = [
    ['课程名', '教师', '地点', '星期', '开始节次', '结束节次'],
    ['高等数学', '张老师', 'A101', '1', '1', '2'],
    ['大学英语', '李老师', 'B203', '3', '3', '4'],
  ];
  const text = '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '课表模板.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setPrintPageStyle(kind) {
  let style = document.getElementById('printPageStyle');
  if (!style) {
    style = document.createElement('style');
    style.id = 'printPageStyle';
    document.head.appendChild(style);
  }
  style.textContent = '@page { size: A4 ' + (kind === 'week' ? 'landscape' : 'portrait') + '; margin: 12mm; }';
}

function buildPrintWeek() {
  const wrap = document.createElement('div');

  const h1 = document.createElement('h1');
  h1.textContent = `每日日程表 · ${fmtDateRange(ttWeekStart)}`;
  wrap.appendChild(h1);

  const table = document.createElement('table');
  table.className = 'print-week';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  const days = ttWeekDates();
  days.forEach((d) => {
    const th = document.createElement('th');
    th.textContent = `周${WEEKDAY_CN[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}`;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  const row = document.createElement('tr');
  days.forEach((d) => {
    const td = document.createElement('td');
    const entries = entriesForDay(toKey(d));
    if (!entries.length) {
      td.textContent = '—';
    } else {
      entries.forEach((e) => {
        const div = document.createElement('div');
        div.className = 'print-entry';

        const time = document.createElement('span');
        time.textContent = `${fmtScheduleTime(e)} `;

        const strong = document.createElement('strong');
        strong.textContent = e.title;

        div.append(time, strong);

        const extra = e.type === 'course' ? e.meta : (e.note || '');
        if (extra) {
          const span = document.createElement('span');
          span.textContent = extra;
          div.appendChild(span);
        }
        td.appendChild(div);
      });
    }
    row.appendChild(td);
  });
  tbody.appendChild(row);
  table.appendChild(tbody);
  wrap.appendChild(table);

  return wrap;
}

function buildPrintDay(key) {
  const wrap = document.createElement('div');
  const date = ttDateFromKey(key);

  const h1 = document.createElement('h1');
  h1.textContent = `每日日程表 · ${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日 · 周${WEEKDAY_CN[date.getDay()]}`;
  wrap.appendChild(h1);

  const days = ttWeekDates().map(toKey);
  if (days.indexOf(key) >= 0) {
    const sub = document.createElement('p');
    sub.className = 'print-sub';
    sub.textContent = '（本周）';
    wrap.appendChild(sub);
  }

  const t1 = document.createElement('div');
  t1.className = 'print-day-title';
  t1.textContent = '日程';
  wrap.appendChild(t1);

  const ul = document.createElement('ul');
  ul.className = 'print-list';
  const entries = entriesForDay(key);
  if (!entries.length) {
    const li = document.createElement('li');
    li.textContent = '（无）';
    ul.appendChild(li);
  } else {
    entries.forEach((e) => {
      const li = document.createElement('li');
      const extra = e.type === 'course' ? e.meta : (e.note || '');
      li.textContent = `${fmtScheduleTime(e)}　${e.title}${extra ? ' · ' + extra : ''}`;
      ul.appendChild(li);
    });
  }
  wrap.appendChild(ul);

  const t2 = document.createElement('div');
  t2.className = 'print-day-title';
  t2.textContent = '事件';
  wrap.appendChild(t2);

  const ul2 = document.createElement('ul');
  ul2.className = 'print-list';
  const evts = eventsOnDay(key);
  if (!evts.length) {
    const li = document.createElement('li');
    li.textContent = '（无）';
    ul2.appendChild(li);
  } else {
    evts.forEach((e) => {
      const li = document.createElement('li');
      li.textContent = `${fmtDateTime(e.dueAt)} 截止　${e.title}${e.done ? '（已完成）' : ''}`;
      ul2.appendChild(li);
    });
  }
  wrap.appendChild(ul2);

  const memo = memos[key];
  if (memo && memo.trim()) {
    const t3 = document.createElement('div');
    t3.className = 'print-day-title';
    t3.textContent = '备忘';
    wrap.appendChild(t3);

    const p = document.createElement('p');
    p.className = 'print-list';
    p.textContent = memo;
    wrap.appendChild(p);
  }

  return wrap;
}

function doPrint(kind, dayKey) {
  const area = ttEls.printArea;
  area.replaceChildren();
  area.appendChild(kind === 'week' ? buildPrintWeek() : buildPrintDay(dayKey || todayKey()));
  setPrintPageStyle(kind);
  document.body.classList.add('print-mode');
  try {
    window.print();
  } catch (err) {
    console.warn('打印失败', err);
  }
  setTimeout(() => document.body.classList.remove('print-mode'), 800);
}

function initTimetable() {
  timetable = loadTimetable();

  Object.keys(TT_TEMPLATES).forEach((key) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = TT_TEMPLATES[key].name;
    ttEls.template.appendChild(opt);
  });

  ttEls.btn.addEventListener('click', () => openTimetable(state.selected));
  ttEls.close.addEventListener('click', closeTimetable);
  ttEls.scrim.addEventListener('click', closeTimetable);

  ttEls.prevWeek.addEventListener('click', () => {
    ttWeekStart = addDays(ttWeekStart, -7);
    renderTimetable();
  });
  ttEls.nextWeek.addEventListener('click', () => {
    ttWeekStart = addDays(ttWeekStart, 7);
    renderTimetable();
  });
  ttEls.thisWeek.addEventListener('click', () => {
    ttWeekStart = mondayOf(new Date());
    renderTimetable();
  });

  ttEls.importBtn.addEventListener('click', openImport);
  ttEls.periodsToggle.addEventListener('click', () => {
    ttEls.periods.hidden = !ttEls.periods.hidden;
  });
  ttEls.printBtn.addEventListener('click', () => doPrint('week'));
  ttEls.printDayBtn.addEventListener('click', () => doPrint('day', state.selected || todayKey()));
  ttEls.applyTemplate.addEventListener('click', applyTimetableTemplate);

  ttEls.grid.addEventListener('click', (event) => {
    const addBtn = event.target.closest('[data-add-day]');
    if (addBtn) {
      openBlockForm(null, addBtn.dataset.addDay);
      return;
    }
    const card = event.target.closest('[data-edit-block]');
    if (card) openBlockForm(card.dataset.editBlock);
  });

  ttEls.blockCancel.addEventListener('click', closeBlockForm);
  ttEls.blockForm.addEventListener('submit', submitBlockForm);
  ttEls.blockDelete.addEventListener('click', () => {
    if (ttEditingBlockId) deleteBlock(ttEditingBlockId);
  });

  ttEls.addBlockBtn.addEventListener('click', () => {
    if (!state.selected) return;
    openTimetable(state.selected, null, true);
  });

  ttEls.scheduleList.addEventListener('click', (event) => {
    const del = event.target.closest('[data-del]');
    const item = event.target.closest('.agenda__item--sched');
    if (!item) return;
    if (del) {
      if (item.dataset.type === 'course') {
        if (timetable.courses[item.dataset.id]) {
          delete timetable.courses[item.dataset.id];
          persistTimetable();
          renderScheduleList();
          render();
          if (ttModalOpen) renderTimetable();
        }
      } else if (item.dataset.type === 'block') {
        deleteBlock(item.dataset.id);
      }
      return;
    }
    if (item.dataset.editBlock) openTimetable(state.selected, item.dataset.editBlock);
  });

  ttEls.importClose.addEventListener('click', closeImport);
  ttEls.importScrim.addEventListener('click', closeImport);
  ttEls.downloadCsv.addEventListener('click', downloadCsvTemplate);
  ttEls.csvFile.addEventListener('change', () => {
    const file = ttEls.csvFile.files && ttEls.csvFile.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      ttEls.paste.value = String(reader.result || '');
      ttEls.csvFile.value = '';
      flash('已读入文件，点「解析并导入」');
    };
    reader.readAsText(file, 'utf-8');
  });

  ttEls.importParse.addEventListener('click', () => {
    const text = ttEls.paste.value;
    if (!text.trim()) {
      ttEls.importMsg.textContent = '还没有内容：先粘贴或选择 CSV 文件';
      ttEls.importMsg.className = 'form-error';
      ttEls.importMsg.hidden = false;
      return;
    }
    const parsed = parseCourseText(text);
    if (parsed.errors.length) {
      ttEls.importMsg.textContent = parsed.errors.join('\n');
      ttEls.importMsg.className = 'form-error';
      ttEls.importMsg.hidden = false;
      return;
    }
    ttLastParse = parsed;
    applyImport();
  });

  ttEls.clearCourses.addEventListener('click', () => {
    timetable.courses = {};
    persistTimetable();
    renderTimetable();
    render();
    if (state.selected) renderScheduleList();
    ttEls.importMsg.textContent = '课表已清空';
    ttEls.importMsg.className = 'form-ok';
    ttEls.importMsg.hidden = false;
  });

  ttEls.modal.inert = true;
  ttEls.importModal.inert = true;
  renderScheduleList();
}

/* ---------------- 设置与数据备份 ---------------- */

const BACKUP_APP = 'study-calendar';
const BACKUP_VERSION = 1;
const BACKUP_PREFIX = 'study-calendar:';

function collectBackupKeys() {
  const keys = [];
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (key && key.indexOf(BACKUP_PREFIX) === 0) keys.push(key);
  }
  return keys.sort();
}

function buildBackup() {
  const data = {};
  collectBackupKeys().forEach((key) => {
    const raw = window.localStorage.getItem(key);
    let value = raw;
    try { value = JSON.parse(raw); } catch (err) { /* 非 JSON 原样保留 */ }
    data[key] = value;
  });
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

function showBackupMsg(text, isError) {
  setEls.msg.textContent = text;
  setEls.msg.className = isError ? 'form-error' : 'form-ok';
  setEls.msg.hidden = false;
}

function hideBackupMsg() {
  setEls.msg.hidden = true;
  setEls.msg.textContent = '';
}

function exportBackup() {
  const backup = buildBackup();
  const text = JSON.stringify(backup, null, 2);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `study-backup-${toKey(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showBackupMsg(`已导出 ${Object.keys(backup.data).length} 项数据`, false);
}

function validateBackup(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return '备份内容不是有效的 JSON 对象';
  if (obj.app !== BACKUP_APP) return '这不是本应用导出的备份文件';
  if (obj.version !== BACKUP_VERSION) return `备份版本不支持（需要 version ${BACKUP_VERSION}）`;
  if (!obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) return '备份文件缺少 data 字段';
  const keys = Object.keys(obj.data);
  if (!keys.length) return '备份文件里没有任何数据';
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (key.indexOf(BACKUP_PREFIX) !== 0) return `备份包含未知的数据项：${key}`;
    const value = obj.data[key];
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return `数据项 ${key} 的格式不正确`;
    }
  }
  return '';
}

function readBackupFile(file) {
  hideBackupMsg();
  setEls.confirm.hidden = true;
  backupPending = null;

  const reader = new FileReader();
  reader.onload = () => {
    let obj;
    try {
      obj = JSON.parse(String(reader.result || ''));
    } catch (err) {
      showBackupMsg('文件不是合法的 JSON', true);
      return;
    }
    const error = validateBackup(obj);
    if (error) {
      showBackupMsg(error, true);
      return;
    }
    backupPending = obj;
    const count = Object.keys(obj.data).length;
    const when = obj.exportedAt ? new Date(obj.exportedAt) : null;
    const whenText = when && !Number.isNaN(when.getTime()) ? `（导出时间：${when.toLocaleString()}）` : '';
    setEls.confirmText.textContent = `将用备份覆盖当前全部数据（共 ${count} 项）${whenText}，确定吗？`;
    setEls.confirm.hidden = false;
  };
  reader.onerror = () => showBackupMsg('读取文件失败', true);
  reader.readAsText(file, 'utf-8');
}

function confirmBackupImport() {
  if (!backupPending) return;
  try {
    const existing = collectBackupKeys();
    existing.forEach((key) => window.localStorage.removeItem(key));
    Object.keys(backupPending.data).forEach((key) => {
      const value = backupPending.data[key];
      window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    });
    backupPending = null;
    window.location.reload();
  } catch (err) {
    showBackupMsg('恢复失败：' + (err && err.message ? err.message : err), true);
  }
}

function openSettings() {
  setModalOpen = true;
  backupPending = null;
  hideBackupMsg();
  setEls.confirm.hidden = true;
  setEls.importFile.value = '';
  setEls.scrim.classList.add('is-open');
  setEls.modal.classList.add('is-open');
  setEls.modal.setAttribute('aria-hidden', 'false');
  setEls.modal.inert = false;
}

function closeSettings() {
  setModalOpen = false;
  backupPending = null;
  setEls.scrim.classList.remove('is-open');
  setEls.modal.classList.remove('is-open');
  setEls.modal.setAttribute('aria-hidden', 'true');
  setEls.modal.inert = true;
}

function initSettings() {
  setEls.btn.addEventListener('click', openSettings);
  setEls.close.addEventListener('click', closeSettings);
  setEls.scrim.addEventListener('click', closeSettings);
  setEls.exportBtn.addEventListener('click', exportBackup);
  setEls.importFile.addEventListener('change', () => {
    const file = setEls.importFile.files && setEls.importFile.files[0];
    if (file) readBackupFile(file);
    setEls.importFile.value = '';
  });
  setEls.confirmCancel.addEventListener('click', () => {
    backupPending = null;
    setEls.confirm.hidden = true;
  });
  setEls.confirmYes.addEventListener('click', confirmBackupImport);
  setEls.modal.inert = true;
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
  if (setModalOpen) closeSettings();
  else if (ttImportOpen) closeImport();
  else if (ttModalOpen) closeTimetable();
  else if (pomoModalOpen) closePomo();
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
  if (event.key === TT_KEY) {
    timetable = loadTimetable();
    render();
    if (state.selected) renderScheduleList();
    if (ttModalOpen) renderTimetable();
  }
});

window.addEventListener('afterprint', () => {
  document.body.classList.remove('print-mode');
});

/* ---------------- 启动 ---------------- */

dom.panel.inert = true;
initTimetable();
initSettings();
render();
setInterval(runReminderTick, TICK_MS);
runReminderTick();
initPomodoro();
renderFocusSummary();
