'use strict';

/* ============================================================
   学习工作台 · 目标管理
   长期目标 + 短期目标（可挂在长期目标下，也可独立）
   数据存 localStorage: study-calendar:goals:v1
   ============================================================ */

const GOAL_KEY = 'study-calendar:goals:v1';

let goalEditingId = null;
let goalEditingType = 'long';
let goalDeletePending = null;

const goalEls = {
  btn: document.getElementById('goalsBtn'),
  view: document.getElementById('goalsView'),
  close: document.getElementById('goalsClose'),
  addLongBtn: document.getElementById('addLongGoalBtn'),
  addShortBtn: document.getElementById('addShortGoalBtn'),
  longList: document.getElementById('longGoalList'),
  shortList: document.getElementById('shortGoalList'),
  form: document.getElementById('goalForm'),
  formTitle: document.getElementById('goalFormTitle'),
  typeInput: document.getElementById('goalType'),
  title: document.getElementById('goalTitle'),
  start: document.getElementById('goalStart'),
  deadline: document.getElementById('goalDeadline'),
  note: document.getElementById('goalNote'),
  parentRow: document.getElementById('goalParentRow'),
  parentSelect: document.getElementById('goalParent'),
  error: document.getElementById('goalError'),
  cancelBtn: document.getElementById('goalCancel'),
  saveBtn: document.getElementById('goalSave'),
  deletePanel: document.getElementById('goalDeletePanel'),
  deleteText: document.getElementById('goalDeleteText'),
  deleteChildren: document.getElementById('goalDeleteChildren'),
  deleteConfirm: document.getElementById('goalDeleteConfirm'),
  deleteCancel: document.getElementById('goalDeleteCancel'),
};

function normalizeGoals(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((id) => {
    const g = raw[id];
    if (!g || typeof g !== 'object') return;
    const type = g.type === 'short' ? 'short' : 'long';
    out[id] = {
      id,
      type,
      title: typeof g.title === 'string' && g.title.trim() ? g.title.trim() : '未命名目标',
      note: typeof g.note === 'string' ? g.note : '',
      startDate: isValidDateKey(g.startDate) ? g.startDate : null,
      deadline: isValidDateKey(g.deadline) ? g.deadline : null,
      parentId: type === 'short' && typeof g.parentId === 'string' && g.parentId ? g.parentId : null,
      done: Boolean(g.done),
      createdAt: Number.isFinite(g.createdAt) ? g.createdAt : Date.now(),
      completedAt: Number.isFinite(g.completedAt) ? g.completedAt : null,
    };
  });
  // 修正 parentId：短期目标的父项必须是存在的长期目标
  Object.values(out).forEach((g) => {
    if (g.parentId && (!out[g.parentId] || out[g.parentId].type !== 'long')) g.parentId = null;
  });
  return out;
}

function persistGoals() {
  writeJSON(GOAL_KEY, goals);
}

function childGoals(longId) {
  return Object.values(goals)
    .filter((g) => g.type === 'short' && g.parentId === longId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

function longGoalList() {
  return Object.values(goals)
    .filter((g) => g.type === 'long')
    .sort((a, b) => a.createdAt - b.createdAt);
}

function standaloneShortGoals() {
  return Object.values(goals)
    .filter((g) => g.type === 'short' && !g.parentId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

function syncLongGoalStatus(longId) {
  const g = goals[longId];
  if (!g || g.type !== 'long') return;
  const children = childGoals(longId);
  if (!children.length) return;
  const allDone = children.every((c) => c.done);
  g.done = allDone;
  g.completedAt = allDone ? Date.now() : null;
}

function goalStartKey(g) {
  return g.startDate || toKey(new Date(g.createdAt));
}

function hasGoalDueOn(key) {
  return Object.values(goals).some((g) => g.deadline === key);
}

function countGoalsDueInMonth(year, month) {
  const prefix = `${year}-${pad2(month + 1)}-`;
  return Object.values(goals).filter((g) => g.deadline && g.deadline.startsWith(prefix)).length;
}

function goalsForDay(key) {
  const due = Object.values(goals).filter((g) => g.deadline === key);
  const activeLong = Object.values(goals).filter((g) => {
    if (g.type !== 'long') return false;
    if (g.deadline === key) return false;
    const start = goalStartKey(g);
    return start <= key && (!g.deadline || key <= g.deadline);
  });
  return due.concat(activeLong).sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
}

function renderPanelGoals() {
  const list = document.getElementById('panelGoalList');
  if (!list) return;
  if (!state.selected) {
    list.replaceChildren();
    return;
  }
  const items = goalsForDay(state.selected);
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'agenda__item agenda__item--muted';
    li.textContent = '这一天没有目标。';
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(...items.map((g) => {
    const li = document.createElement('li');
    li.className = 'agenda__item agenda__item--goal' + (g.done ? ' is-done' : '');
    const title = document.createElement('div');
    title.className = 'goal-panel__title';
    title.textContent = g.title;
    const meta = document.createElement('div');
    meta.className = 'goal-panel__meta';
    meta.textContent = g.deadline === state.selected ? '今天截止' : `进行中 · 截止 ${g.deadline || '未设'}`;
    li.append(title, meta);
    return li;
  }));
}

function refreshGoalLinks() {
  if (typeof render === 'function') render();
  renderPanelGoals();
  if (typeof ttModalOpen !== 'undefined' && ttModalOpen && typeof renderTimetable === 'function') renderTimetable();
}

function goalMetaText(g) {
  const parts = [];
  if (g.startDate) parts.push(`开始 ${g.startDate}`);
  if (g.deadline) parts.push(`截止 ${g.deadline}`);
  if (g.note) parts.push(g.note);
  return parts.join(' · ');
}

function buildGoalRow(g, isChild) {
  const row = document.createElement('div');
  row.className = 'goal-item' + (g.done ? ' is-done' : '') + (isChild ? ' goal-item--child' : '');
  row.dataset.goalId = g.id;

  const check = document.createElement('input');
  check.type = 'checkbox';
  check.className = 'goal-check';
  check.checked = Boolean(g.done);
  check.dataset.action = 'toggle';
  check.setAttribute('aria-label', g.done ? '标记为未完成' : '标记为已完成');

  const main = document.createElement('div');
  main.className = 'goal-item__main';

  const title = document.createElement('div');
  title.className = 'goal-item__title';
  title.textContent = g.title;

  const meta = document.createElement('div');
  meta.className = 'goal-item__meta';
  meta.textContent = goalMetaText(g);

  main.append(title, meta);

  const actions = document.createElement('div');
  actions.className = 'goal-item__actions';

  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'btn btn--mini goal-mini';
  edit.dataset.action = 'edit';
  edit.textContent = '编辑';

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn btn--mini goal-mini';
  del.dataset.action = 'delete';
  del.textContent = '删除';

  actions.append(edit, del);
  row.append(check, main, actions);
  return row;
}

function buildLongCard(g) {
  const children = childGoals(g.id);
  const doneCount = children.filter((c) => c.done).length;

  const card = document.createElement('div');
  card.className = 'goal-card goal-card--long' + (g.done ? ' is-done' : '');
  card.dataset.goalId = g.id;

  const head = document.createElement('div');
  head.className = 'goal-card__head';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'goal-card__title-wrap';

  const titleRow = document.createElement('div');
  titleRow.className = 'goal-card__title-row';

  if (!children.length) {
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'goal-check';
    check.checked = Boolean(g.done);
    check.dataset.action = 'toggle';
    check.setAttribute('aria-label', g.done ? '标记为未完成' : '标记为已完成');
    titleRow.appendChild(check);
  }

  const title = document.createElement('span');
  title.className = 'goal-card__title';
  title.textContent = g.title;
  titleRow.appendChild(title);

  const meta = document.createElement('div');
  meta.className = 'goal-card__meta';
  meta.textContent = goalMetaText(g);

  titleWrap.append(titleRow, meta);

  const right = document.createElement('div');
  right.className = 'goal-card__right';

  if (children.length) {
    const label = document.createElement('span');
    label.className = 'goal-progress__label';
    label.textContent = `${doneCount}/${children.length}`;
    right.appendChild(label);
  }

  head.append(titleWrap, right);
  card.appendChild(head);

  if (children.length) {
    const progress = document.createElement('div');
    progress.className = 'goal-progress';
    const bar = document.createElement('span');
    const pct = children.length ? Math.round((doneCount / children.length) * 100) : 0;
    bar.style.width = pct + '%';
    progress.appendChild(bar);
    card.appendChild(progress);

    const list = document.createElement('div');
    list.className = 'goal-children';
    children.forEach((c) => list.appendChild(buildGoalRow(c, true)));
    card.appendChild(list);
  }

  const actions = document.createElement('div');
  actions.className = 'goal-card__actions';

  const addChild = document.createElement('button');
  addChild.type = 'button';
  addChild.className = 'btn btn--mini';
  addChild.dataset.action = 'add-child';
  addChild.textContent = '＋ 短期目标';

  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'btn btn--mini';
  edit.dataset.action = 'edit';
  edit.textContent = '编辑';

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn btn--mini';
  del.dataset.action = 'delete';
  del.textContent = '删除';

  actions.append(addChild, edit, del);
  card.appendChild(actions);

  return card;
}

function renderGoals() {
  if (!goalEls.view) return;

  // 同步长期目标状态（原有子目标全完成时自动完成）
  longGoalList().forEach((g) => {
    const children = childGoals(g.id);
    if (children.length) syncLongGoalStatus(g.id);
  });

  const longs = longGoalList();
  const standalone = standaloneShortGoals();

  goalEls.longList.replaceChildren();
  if (!longs.length) {
    const empty = document.createElement('p');
    empty.className = 'goal-empty';
    empty.textContent = '还没有长期目标。';
    goalEls.longList.appendChild(empty);
  } else {
    longs.forEach((g) => goalEls.longList.appendChild(buildLongCard(g)));
  }

  goalEls.shortList.replaceChildren();
  if (!standalone.length) {
    const empty = document.createElement('p');
    empty.className = 'goal-empty';
    empty.textContent = '还没有独立短期目标。';
    goalEls.shortList.appendChild(empty);
  } else {
    standalone.forEach((g) => goalEls.shortList.appendChild(buildGoalRow(g, false)));
  }

  renderPanelGoals();
}

function populateParentSelect(selectedId) {
  goalEls.parentSelect.replaceChildren();

  const none = document.createElement('option');
  none.value = '';
  none.textContent = '不归属（独立短期目标）';
  goalEls.parentSelect.appendChild(none);

  longGoalList().forEach((g) => {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.title;
    goalEls.parentSelect.appendChild(opt);
  });

  goalEls.parentSelect.value = selectedId || '';
}

function openGoalForm(type, parentId, editId) {
  goalEditingId = editId || null;
  goalEditingType = type === 'short' ? 'short' : 'long';

  goalEls.error.hidden = true;
  goalEls.error.textContent = '';

  const isEdit = Boolean(editId && goals[editId]);

  if (isEdit) {
    const g = goals[editId];
    goalEditingType = g.type;
    goalEls.formTitle.textContent = '编辑目标';
    goalEls.typeInput.value = g.type;
    goalEls.title.value = g.title;
    goalEls.start.value = g.startDate || '';
    goalEls.deadline.value = g.deadline || '';
    goalEls.note.value = g.note || '';
    populateParentSelect(g.parentId || '');
  } else {
    goalEls.formTitle.textContent = goalEditingType === 'long' ? '新建长期目标' : '新建短期目标';
    goalEls.typeInput.value = goalEditingType;
    goalEls.title.value = '';
    goalEls.start.value = '';
    goalEls.deadline.value = '';
    goalEls.note.value = '';
    populateParentSelect(parentId || '');
  }

  goalEls.parentRow.hidden = goalEditingType !== 'short';
  goalEls.form.hidden = false;
  goalEls.title.focus({ preventScroll: true });
  if (typeof goalEls.form.scrollIntoView === 'function') {
    goalEls.form.scrollIntoView({ block: 'nearest' });
  }
}

function closeGoalForm() {
  goalEls.form.hidden = true;
  goalEditingId = null;
}

function submitGoalForm(event) {
  event.preventDefault();

  const title = goalEls.title.value.trim();
  const startDate = goalEls.start.value;
  const deadline = goalEls.deadline.value;
  const note = goalEls.note.value.trim();
  const parentId = goalEls.parentSelect.value || '';

  if (!title) {
    goalEls.error.textContent = '先写个目标吧';
    goalEls.error.hidden = false;
    return;
  }
  if ((startDate && !isValidDateKey(startDate)) || (deadline && !isValidDateKey(deadline))) {
    goalEls.error.textContent = '日期格式不对';
    goalEls.error.hidden = false;
    return;
  }
  if (startDate && deadline && startDate > deadline) {
    goalEls.error.textContent = '开始日期不能晚于截止日期';
    goalEls.error.hidden = false;
    return;
  }
  if (goalEditingType === 'short' && parentId && (!goals[parentId] || goals[parentId].type !== 'long')) {
    goalEls.error.textContent = '所选长期目标不存在';
    goalEls.error.hidden = false;
    return;
  }

  if (goalEditingId && goals[goalEditingId]) {
    const g = goals[goalEditingId];
    const oldParent = g.parentId;
    g.title = title;
    g.startDate = startDate || null;
    g.deadline = deadline || null;
    g.note = note;
    if (g.type === 'short') {
      g.parentId = parentId || null;
      if (oldParent && oldParent !== g.parentId) syncLongGoalStatus(oldParent);
      if (g.parentId) syncLongGoalStatus(g.parentId);
    }
  } else {
    const id = 'goal_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    goals[id] = {
      id,
      type: goalEditingType,
      title,
      note,
      startDate: startDate || null,
      deadline: deadline || null,
      parentId: goalEditingType === 'short' && parentId ? parentId : null,
      done: false,
      createdAt: Date.now(),
      completedAt: null,
    };
    if (goals[id].parentId) syncLongGoalStatus(goals[id].parentId);
  }

  persistGoals();
  closeGoalForm();
  renderGoals();
  refreshGoalLinks();
}

function toggleGoal(id) {
  const g = goals[id];
  if (!g) return;

  if (g.type === 'long' && childGoals(g.id).length) {
    flash('长期目标由子目标自动完成');
    return;
  }

  g.done = !g.done;
  g.completedAt = g.done ? Date.now() : null;

  if (g.type === 'short' && g.parentId) {
    syncLongGoalStatus(g.parentId);
  }

  persistGoals();
  renderGoals();
  refreshGoalLinks();
}

function removeShortGoal(id) {
  const g = goals[id];
  if (!g) return;
  const parentId = g.parentId;
  delete goals[id];
  if (parentId) syncLongGoalStatus(parentId);
  persistGoals();
  renderGoals();
  refreshGoalLinks();
}

function askDeleteLong(id) {
  const g = goals[id];
  if (!g) return;
  const children = childGoals(id);

  goalDeletePending = { longId: id };
  goalEls.deleteText.textContent = children.length
    ? `删除长期目标「${g.title}」？勾选要保留的子目标（保留后变为独立短期目标），未勾选的会随长期目标一起删除。`
    : `删除长期目标「${g.title}」？`;

  goalEls.deleteChildren.replaceChildren();
  children.forEach((c) => {
    const label = document.createElement('label');
    label.className = 'goal-delete__item';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.childId = c.id;

    const span = document.createElement('span');
    span.textContent = c.title;

    label.append(input, span);
    goalEls.deleteChildren.appendChild(label);
  });

  goalEls.deletePanel.hidden = false;
}

function cancelDeleteLong() {
  goalDeletePending = null;
  goalEls.deletePanel.hidden = true;
  goalEls.deleteChildren.replaceChildren();
}

function confirmDeleteLong() {
  if (!goalDeletePending) return;
  const longId = goalDeletePending.longId;
  const g = goals[longId];
  if (!g) {
    cancelDeleteLong();
    return;
  }

  const children = childGoals(longId);
  const keep = new Set();
  goalEls.deleteChildren.querySelectorAll('input[data-child-id]').forEach((input) => {
    if (input.checked) keep.add(input.dataset.childId);
  });

  children.forEach((c) => {
    if (keep.has(c.id)) {
      c.parentId = null;
    } else {
      delete goals[c.id];
    }
  });
  delete goals[longId];

  goalDeletePending = null;
  goalEls.deletePanel.hidden = true;
  goalEls.deleteChildren.replaceChildren();

  persistGoals();
  renderGoals();
  refreshGoalLinks();
}

function openGoals() {
  if (ttImportOpen) closeImport();
  ttModalOpen = false;
  pomoModalOpen = false;
  setModalOpen = false;
  showView('goals');
  renderGoals();
}

function closeGoals() {
  showView('calendar');
}

function initGoals() {
  goals = normalizeGoals(readJSON(GOAL_KEY, {}));

  if (goalEls.btn) goalEls.btn.addEventListener('click', openGoals);
  if (goalEls.close) goalEls.close.addEventListener('click', closeGoals);

  goalEls.addLongBtn.addEventListener('click', () => openGoalForm('long', '', null));
  goalEls.addShortBtn.addEventListener('click', () => openGoalForm('short', '', null));
  goalEls.cancelBtn.addEventListener('click', closeGoalForm);
  goalEls.form.addEventListener('submit', submitGoalForm);

  goalEls.view.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const item = btn.closest('[data-goal-id]');
    if (!item) return;
    const goal = goals[item.dataset.goalId];
    if (!goal) return;

    if (action === 'toggle') {
      toggleGoal(goal.id);
    } else if (action === 'edit') {
      openGoalForm(goal.type, goal.parentId, goal.id);
    } else if (action === 'delete') {
      if (goal.type === 'long') askDeleteLong(goal.id);
      else removeShortGoal(goal.id);
    } else if (action === 'add-child') {
      openGoalForm('short', goal.id, null);
    }
  });

  goalEls.deleteCancel.addEventListener('click', cancelDeleteLong);
  goalEls.deleteConfirm.addEventListener('click', confirmDeleteLong);

  goalEls.form.hidden = true;
  goalEls.deletePanel.hidden = true;
  renderGoals();
}
