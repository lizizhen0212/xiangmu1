'use strict';

/* ============================================================
   学习工作台 · shell
   主题（浅色/深色）、左侧导航视图切换、全局快捷键与初始化
   ============================================================ */

const THEME_KEY = 'study-calendar:theme:v1';

const VIEW_META = {
  calendar: { title: '日历', sub: '模块 A · 学习日历' },
  memos: { title: '备忘录', sub: '每天可多条 · 联动日历与日程表' },
  timetable: { title: '日程表', sub: '模块 B · 每日日程表' },
  pomodoro: { title: '番茄钟', sub: '模块 D · 番茄学习钟' },
  goals: { title: '目标', sub: '长期目标与短期目标' },
  settings: { title: '设置', sub: '数据备份与偏好' },
  about: { title: '关于', sub: '学习工作台' },
};

let currentView = 'calendar';

function showView(name) {
  if (!VIEW_META[name]) name = 'calendar';
  currentView = name;

  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('is-open', v.dataset.view === name);
  });
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.nav === name);
  });

  const titleEl = document.getElementById('viewTitle');
  const subEl = document.getElementById('viewSub');
  if (titleEl) titleEl.textContent = VIEW_META[name].title;
  if (subEl) subEl.textContent = VIEW_META[name].sub;
  document.title = BASE_TITLE;

  if (name === 'timetable' && ttModalOpen) renderTimetable();
  if (name === 'pomodoro') renderPomo();
}

function goCalendar() {
  if (ttImportOpen) closeImport();
  ttModalOpen = false;
  pomoModalOpen = false;
  setModalOpen = false;
  showView('calendar');
}

function goAbout() {
  if (ttImportOpen) closeImport();
  ttModalOpen = false;
  pomoModalOpen = false;
  setModalOpen = false;
  showView('about');
}

function navigateTo(nav) {
  if (nav === 'calendar') {
    goCalendar();
    return;
  }
  if (nav === 'timetable') {
    openTimetable(state.selected);
    return;
  }
  if (nav === 'pomodoro') {
    openPomo();
    return;
  }
  if (nav === 'settings') {
    openSettings();
    return;
  }
  if (nav === 'goals') {
    openGoals();
    return;
  }
  if (nav === 'memos') {
    openMemos();
    return;
  }
  if (nav === 'about') {
    goAbout();
  }
}

/* ---------------- 主题 ---------------- */

function systemTheme() {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
  const t = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
  const icon = document.getElementById('themeIcon');
  const label = document.getElementById('themeLabel');
  if (icon) icon.textContent = t === 'dark' ? '☀️' : '🌙';
  if (label) label.textContent = t === 'dark' ? '浅色模式' : '深色模式';
  const btn = document.getElementById('themeToggle');
  if (btn) btn.setAttribute('aria-label', t === 'dark' ? '切换到浅色模式' : '切换到深色模式');
}

function initTheme() {
  const saved = readJSON(THEME_KEY, {});
  const initial = saved && (saved.theme === 'dark' || saved.theme === 'light') ? saved.theme : systemTheme();
  applyTheme(initial);

  const btn = document.getElementById('themeToggle');
  if (btn) {
    btn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const next = cur === 'dark' ? 'light' : 'dark';
      writeJSON(THEME_KEY, { theme: next });
      applyTheme(next);
    });
  }
}

function updateSidebarStat() {
  const el = document.getElementById('sideToday');
  if (!el) return;
  const sum = sumFocusForDay(todayKey());
  el.textContent = `今日专注 ${sum.count} 次 · ${sum.minutes} 分钟`;
}

/* ---------------- 全局事件 ---------------- */

function bindGlobalEvents() {
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (setModalOpen) closeSettings();
    else if (ttImportOpen) closeImport();
    else if (ttModalOpen) closeTimetable();
    else if (pomoModalOpen) closePomo();
    else if (state.selected) closePanel();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      runReminderTick();
      runPomoTick();
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.key === MEMO_KEY) {
      memos = normalizeMemos(readJSON(MEMO_KEY, {}));
      render();
      if (state.selected) {
        const items = memoItemsForDay(state.selected);
        const latest = items.length ? items[items.length - 1] : null;
        panelMemoDraftId = latest ? latest.id : null;
        dom.memo.value = latest ? latest.text : '';
      }
      if (typeof renderMemos === 'function') renderMemos();
      if (ttModalOpen) renderTimetable();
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
      updateSidebarStat();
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
    if (event.key === THEME_KEY) {
      const saved = readJSON(THEME_KEY, {});
      if (saved && (saved.theme === 'dark' || saved.theme === 'light')) applyTheme(saved.theme);
    }
    if (event.key === GOAL_KEY) {
      goals = normalizeGoals(readJSON(GOAL_KEY, {}));
      renderGoals();
    }
  });

  window.addEventListener('afterprint', () => {
    document.body.classList.remove('print-mode');
  });
}

function initShell() {
  initTheme();
  initCalendar();
  initEvents();
  initPomodoro();
  initTimetable();
  initSettings();
  initGoals();
  initMemos();

  const calBtn = document.getElementById('navCalendarBtn');
  if (calBtn) calBtn.addEventListener('click', goCalendar);

  const aboutBtn = document.getElementById('aboutBtn');
  if (aboutBtn) aboutBtn.addEventListener('click', goAbout);
  const aboutClose = document.getElementById('aboutClose');
  if (aboutClose) aboutClose.addEventListener('click', goCalendar);
  const aboutBack = document.getElementById('aboutBackBtn');
  if (aboutBack) aboutBack.addEventListener('click', goCalendar);
  const settingsAbout = document.getElementById('settingsAboutBtn');
  if (settingsAbout) settingsAbout.addEventListener('click', goAbout);

  document.querySelectorAll('.mobile-nav__item').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.nav));
  });

  bindGlobalEvents();

  dom.panel.inert = true;
  render();
  showView('calendar');
  setInterval(runReminderTick, TICK_MS);
  runReminderTick();
  renderFocusSummary();
  updateSidebarStat();
}

initShell();
