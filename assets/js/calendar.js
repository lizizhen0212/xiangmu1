'use strict';

/* ---------------- 备忘 ---------------- */

function hasMemo(key) {
  if (typeof memoItemsForDay === 'function') return memoItemsForDay(key).length > 0;
  return false;
}

function countMemosIn(year, month) {
  const prefix = `${year}-${pad2(month + 1)}-`;
  if (typeof memoItemsForDay !== 'function') return 0;
  return Object.keys(memos)
    .filter((k) => k.startsWith(prefix))
    .reduce((sum, key) => sum + memoItemsForDay(key).length, 0);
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

    if (typeof hasGoalDueOn === 'function' && hasGoalDueOn(key)) {
      const flag = document.createElement('span');
      flag.className = 'day__goal';
      flag.title = '有目标在今天截止';
      cell.appendChild(flag);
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
  const goalCount = typeof countGoalsDueInMonth === 'function' ? countGoalsDueInMonth(year, month) : 0;

  const parts = [];
  if (memoCount) parts.push(`${memoCount} 条备忘`);
  if (evtCount) parts.push(`${evtCount} 个事件`);
  if (schedCount) parts.push(`${schedCount} 个日程`);
  if (goalCount) parts.push(`${goalCount} 个目标截止`);
  dom.monthMeta.textContent = parts.length ? `本月 ${parts.join(' · ')}` : '';
  dom.emptyHint.hidden = memoCount > 0 || evtCount > 0 || schedCount > 0 || goalCount > 0;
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
  const dayMemos = typeof memoItemsForDay === 'function' ? memoItemsForDay(key) : [];
  const latestMemo = dayMemos.length ? dayMemos[dayMemos.length - 1] : null;
  panelMemoDraftId = latestMemo ? latestMemo.id : null;
  dom.memo.value = latestMemo ? latestMemo.text : '';
  dom.saveHint.textContent = latestMemo ? '输入即自动保存' : '输入即自动保存为一条备忘';

  closeEventForm();
  render();
  renderAgenda();
  renderFocusSummary();
  renderScheduleList();
  if (typeof renderPanelGoals === 'function') renderPanelGoals();
  if (typeof renderPanelMemos === 'function') renderPanelMemos();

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

  if (value.trim() === '') {
    if (panelMemoDraftId) {
      removeMemoItem(key, panelMemoDraftId);
      panelMemoDraftId = null;
      persistMemos();
      updateDayVisual(key);
      if (typeof refreshMemoViews === 'function') refreshMemoViews();
      dom.saveHint.textContent = '已清空这条备忘';
    }
    return;
  }

  if (panelMemoDraftId) {
    const item = findMemoItem(key, panelMemoDraftId);
    if (item) {
      item.text = value;
      item.updatedAt = Date.now();
    } else {
      const created = createMemoItem(key, value);
      panelMemoDraftId = created.id;
    }
  } else {
    const created = createMemoItem(key, value);
    panelMemoDraftId = created.id;
  }

  persistMemos();
  updateDayVisual(key);
  if (typeof refreshMemoViews === 'function') refreshMemoViews();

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


/* ---------------- 初始化 ---------------- */

function initCalendar() {
  dom.grid.addEventListener('click', (event) => {
    const cell = event.target.closest('.day');
    if (!cell) return;
    openPanel(cell.dataset.date);
  });

  dom.memo.addEventListener('input', scheduleSave);
  dom.memo.addEventListener('blur', flushSave);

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
}