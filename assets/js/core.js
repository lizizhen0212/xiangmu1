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


let memos = {};
let panelMemoDraftId = null;
let events = {};
let settings = Object.assign(
  { defaultOffsets: DEFAULT_OFFSETS.slice(), notifyEnabled: false },
  readJSON(SETTING_KEY, {})
);

let saveTimer = null;
let unread = 0;

let focuslog = {};
let pomo = null;
let pomoModalOpen = false;
let pomoNowOverride = null;
let pomoAudioCtx = null;

let timetable = null;
let ttModalOpen = false;
let ttImportOpen = false;
let ttWeekStart = null;
let ttEditingBlockId = null;
let ttLastParse = null;

let setModalOpen = false;
let backupPending = null;

let goals = {};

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

