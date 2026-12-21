'use strict';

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

const TT_HOUR_PX = 56;

function timeToMinutes(value) {
  if (!isValidTime(value)) return 0;
  const parts = value.split(':').map(Number);
  return parts[0] * 60 + parts[1];
}

function minutesToTime(mins) {
  const total = Math.max(0, Math.min(24 * 60, Math.round(mins)));
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

function layoutDayEntries(list) {
  const items = list.map((entry) => ({
    ...entry,
    s: timeToMinutes(entry.start),
    e: Math.max(timeToMinutes(entry.start) + 15, timeToMinutes(entry.end)),
  }));

  items.sort((a, b) => a.s - b.s || b.e - a.e);

  const clusters = [];
  let cur = [];
  let curEnd = -1;

  items.forEach((it) => {
    if (cur.length && it.s >= curEnd) {
      clusters.push(cur);
      cur = [];
      curEnd = -1;
    }
    cur.push(it);
    curEnd = Math.max(curEnd, it.e);
  });
  if (cur.length) clusters.push(cur);

  clusters.forEach((cluster) => {
    const cols = [];
    cluster.forEach((it) => {
      let idx = cols.findIndex((end) => end <= it.s);
      if (idx === -1) {
        idx = cols.length;
        cols.push(0);
      }
      cols[idx] = it.e;
      it.col = idx;
    });
    const total = cols.length;
    cluster.forEach((it) => { it.totalCols = total; });
  });

  return items;
}

let ttViewRange = { startHour: 8, endHour: 23 };

function computeWeekRange(days) {
  let minStart = 8 * 60;
  let maxEnd = 23 * 60;

  days.forEach((d) => {
    entriesForDay(toKey(d)).forEach((entry) => {
      minStart = Math.min(minStart, timeToMinutes(entry.start));
      maxEnd = Math.max(maxEnd, timeToMinutes(entry.end));
    });
  });

  const startHour = Math.max(0, Math.floor(minStart / 60));
  let endHour = Math.min(24, Math.ceil(maxEnd / 60));
  if (endHour <= startHour) endHour = startHour + 1;

  ttViewRange = { startHour, endHour };
  return ttViewRange;
}

function updateTtNowLine() {
  const lines = document.querySelectorAll('.tt-now');
  if (!lines.length) return;

  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const startMin = ttViewRange.startHour * 60;
  const endMin = ttViewRange.endHour * 60;
  const visible = mins >= startMin && mins <= endMin;
  const top = ((mins - startMin) / 60) * TT_HOUR_PX;

  lines.forEach((line) => {
    if (!visible) {
      line.hidden = true;
      return;
    }
    line.hidden = false;
    line.style.top = top + 'px';
  });
}

function daysBetweenKeys(fromKey, toKeyValue) {
  const a = ttDateFromKey(fromKey);
  const b = ttDateFromKey(toKeyValue);
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}

function buildMemoLane(days) {
  if (typeof memoItemsForDay !== 'function') return null;
  const cells = [];
  days.forEach((d, idx) => {
    const key = toKey(d);
    const items = memoItemsForDay(key);
    if (items.length) cells.push({ key, idx, items });
  });
  if (!cells.length) return null;

  const lane = document.createElement('div');
  lane.className = 'tt-goal-lane tt-memo-lane';

  const label = document.createElement('div');
  label.className = 'tt-goal-lane__label';
  label.textContent = '备忘';

  const track = document.createElement('div');
  track.className = 'tt-goal-lane__track';

  cells.forEach(({ key, idx, items }) => {
    const bar = document.createElement('div');
    bar.className = 'tt-memo-bar';
    bar.style.gridColumn = `${idx + 1} / ${idx + 2}`;
    bar.dataset.memoKey = key;
    bar.title = items.map((item) => item.text).join('\n');
    bar.textContent = items.map((item) => item.text.replace(/\s+/g, ' ').trim()).join(' / ');
    track.appendChild(bar);
  });

  lane.append(label, track);
  return lane;
}

function buildGoalLane(days) {
  if (typeof goals === 'undefined' || typeof goalStartKey !== 'function') return null;
  const weekStart = toKey(days[0]);
  const weekEnd = toKey(days[6]);

  const items = Object.values(goals).filter((g) => {
    if (!g.deadline) return false;
    const start = goalStartKey(g);
    return g.deadline >= weekStart && start <= weekEnd;
  });
  if (!items.length) return null;

  const lane = document.createElement('div');
  lane.className = 'tt-goal-lane';

  const label = document.createElement('div');
  label.className = 'tt-goal-lane__label';
  label.textContent = '目标';

  const track = document.createElement('div');
  track.className = 'tt-goal-lane__track';

  items.forEach((g) => {
    const start = g.type === 'short' && !g.startDate ? g.deadline : goalStartKey(g);
    const sIdx = Math.max(0, daysBetweenKeys(weekStart, start));
    const eIdx = Math.min(6, daysBetweenKeys(weekStart, g.deadline));
    if (eIdx < 0 || sIdx > 6 || sIdx > eIdx) return;

    const bar = document.createElement('div');
    bar.className = 'tt-goal-bar' + (g.type === 'long' ? ' tt-goal-bar--long' : ' tt-goal-bar--short') + (g.done ? ' is-done' : '');
    bar.style.gridColumn = `${sIdx + 1} / ${eIdx + 2}`;
    bar.title = `${g.title} · ${start} → ${g.deadline}`;
    bar.textContent = g.title;
    track.appendChild(bar);
  });

  if (!track.childElementCount) return null;

  lane.append(label, track);
  return lane;
}

function renderWeekGrid() {
  const days = ttWeekDates();
  const today = todayKey();
  const range = computeWeekRange(days);
  const startMin = range.startHour * 60;
  const totalHours = range.endHour - range.startHour;
  const colHeight = totalHours * TT_HOUR_PX;

  const timeline = document.createElement('div');
  timeline.className = 'tt-timeline';
  timeline.style.setProperty('--tt-hours', String(totalHours));

  const head = document.createElement('div');
  head.className = 'tt-timeline__head';

  const corner = document.createElement('div');
  corner.className = 'tt-timeline__corner';
  head.appendChild(corner);

  days.forEach((d) => {
    const key = toKey(d);
    const headCell = document.createElement('div');
    headCell.className = 'tt-day__head' + (key === today ? ' is-today' : '');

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
    headCell.append(titleWrap, tools);
    head.appendChild(headCell);
  });

  const body = document.createElement('div');
  body.className = 'tt-timeline__body';

  const axis = document.createElement('div');
  axis.className = 'tt-axis';
  axis.style.height = colHeight + 'px';
  for (let h = range.startHour; h <= range.endHour; h += 1) {
    const label = document.createElement('span');
    label.className = 'tt-axis__label';
    label.style.top = (h - range.startHour) * TT_HOUR_PX + 'px';
    label.textContent = pad2(h) + ':00';
    axis.appendChild(label);
  }
  body.appendChild(axis);

  days.forEach((d) => {
    const key = toKey(d);
    const col = document.createElement('div');
    col.className = 'tt-day' + (key === today ? ' is-today' : '');
    col.dataset.day = key;
    col.style.height = colHeight + 'px';

    const list = layoutDayEntries(entriesForDay(key));
    list.forEach((entry) => {
      const card = document.createElement('div');
      card.className = 'tt-card' + (entry.type === 'course' ? ' tt-card--course' : ' tt-card--block');
      if (entry.type === 'block') {
        card.dataset.editBlock = entry.id;
        card.title = '点击编辑';
      }

      const top = ((entry.s - startMin) / 60) * TT_HOUR_PX;
      const height = Math.max(20, ((entry.e - entry.s) / 60) * TT_HOUR_PX - 2);
      const colPct = entry.totalCols ? 100 / entry.totalCols : 100;

      card.style.top = top + 'px';
      card.style.height = height + 'px';
      card.style.left = `calc(${entry.col * colPct}% + 2px)`;
      card.style.width = `calc(${colPct}% - 4px)`;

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

      col.appendChild(card);
    });

    if (key === today) {
      const nowLine = document.createElement('div');
      nowLine.className = 'tt-now';
      col.appendChild(nowLine);
    }

    body.appendChild(col);
  });

  timeline.append(head);
  const memoLane = buildMemoLane(days);
  if (memoLane) timeline.appendChild(memoLane);
  const goalLane = buildGoalLane(days);
  if (goalLane) timeline.appendChild(goalLane);
  timeline.appendChild(body);
  ttEls.grid.replaceChildren(timeline);
  updateTtNowLine();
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

function openBlockForm(id, prefillDate, prefillStart, prefillEnd) {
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
    ttEls.blockStart.value = prefillStart || '08:00';
    ttEls.blockEnd.value = prefillEnd || '09:00';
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
  pomoModalOpen = false;
  setModalOpen = false;

  const base = focusKey ? ttDateFromKey(focusKey) : new Date();
  ttWeekStart = mondayOf(base);

  showView('timetable');
  ttEls.modal.classList.add('is-open');
  ttEls.modal.setAttribute('aria-hidden', 'false');
  ttEls.modal.inert = false;

  renderTimetable();
  renderPeriodsEditor();

  if (editBlockId) openBlockForm(editBlockId);
  else if (openForm) openBlockForm(null, focusKey || todayKey());
  else closeBlockForm();
}

function closeTimetable() {
  ttModalOpen = false;
  closeBlockForm();
  ttEls.modal.classList.remove('is-open');
  ttEls.modal.setAttribute('aria-hidden', 'true');
  ttEls.modal.inert = true;
  showView('calendar');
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

  const memo = typeof memoTextForDay === 'function' ? memoTextForDay(key) : '';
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
    const memoBar = event.target.closest('.tt-memo-bar');
    if (memoBar) {
      openMemoAt(memoBar.dataset.memoKey);
      return;
    }
    const goalBar = event.target.closest('.tt-goal-bar');
    if (goalBar) {
      openGoals();
      return;
    }
    const addBtn = event.target.closest('[data-add-day]');
    if (addBtn) {
      openBlockForm(null, addBtn.dataset.addDay);
      return;
    }
    const card = event.target.closest('[data-edit-block]');
    if (card) {
      openBlockForm(card.dataset.editBlock);
      return;
    }
    const col = event.target.closest('.tt-timeline .tt-day');
    if (col && !event.target.closest('.tt-card')) {
      const rect = col.getBoundingClientRect();
      if (rect.height <= 0) return;
      const { startHour, endHour } = ttViewRange;
      const totalMin = (endHour - startHour) * 60;
      let mins = startHour * 60 + ((event.clientY - rect.top) / rect.height) * totalMin;
      mins = Math.floor(mins / 30) * 30;
      const maxStart = endHour * 60 - 30;
      if (mins > maxStart) mins = maxStart;
      const start = minutesToTime(mins);
      const end = minutesToTime(Math.min(endHour * 60 - 1, mins + 60));
      openBlockForm(null, col.dataset.day, start, end);
    }
  });

  setInterval(updateTtNowLine, 30000);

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

