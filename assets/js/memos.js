'use strict';

/* ============================================================
   学习工作台 · 备忘录
   每天可多条；沿用 study-calendar:memos:v1，旧数据自动迁移
   ============================================================ */

let memoEditingId = null;

const memoEls = {
  btn: document.getElementById('memosBtn'),
  view: document.getElementById('memosView'),
  close: document.getElementById('memosClose'),
  form: document.getElementById('memoForm'),
  date: document.getElementById('memoDate'),
  text: document.getElementById('memoText'),
  search: document.getElementById('memoSearch'),
  list: document.getElementById('memoList'),
  newBtn: document.getElementById('memoNewBtn'),
  error: document.getElementById('memoError'),
  hint: document.getElementById('memoHint'),
  editorTitle: document.getElementById('memoEditorTitle'),
  panelList: document.getElementById('panelMemoList'),
  panelNewBtn: document.getElementById('panelMemoNewBtn'),
};

function makeMemoId() {
  return 'memo_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
}

function normalizeMemos(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;

  Object.keys(raw).forEach((key) => {
    if (!isValidDateKey(key)) return;
    const value = raw[key];
    const items = [];

    if (typeof value === 'string') {
      if (value.trim()) {
        const now = Date.now();
        items.push({
          id: 'memo_legacy_' + key,
          text: value,
          createdAt: now,
          updatedAt: now,
        });
      }
    } else if (Array.isArray(value)) {
      value.forEach((item) => {
        if (!item || typeof item.text !== 'string' || !item.text.trim()) return;
        const created = Number.isFinite(item.createdAt) ? item.createdAt : Date.now();
        items.push({
          id: typeof item.id === 'string' && item.id ? item.id : makeMemoId(),
          text: item.text,
          createdAt: created,
          updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : created,
        });
      });
    }

    if (items.length) out[key] = items;
  });

  return out;
}

function memoItemsForDay(key) {
  return Array.isArray(memos[key]) ? memos[key] : [];
}

function allMemoItems() {
  const out = [];
  Object.keys(memos).forEach((date) => {
    memoItemsForDay(date).forEach((item) => {
      out.push({ date, item });
    });
  });
  out.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return b.item.createdAt - a.item.createdAt;
  });
  return out;
}

function memoTextForDay(key) {
  return memoItemsForDay(key).map((item) => item.text).join('\n');
}

function findMemoItem(dateKey, id) {
  return memoItemsForDay(dateKey).find((item) => item.id === id) || null;
}

function createMemoItem(dateKey, text) {
  const now = Date.now();
  const item = { id: makeMemoId(), text, createdAt: now, updatedAt: now };
  if (!Array.isArray(memos[dateKey])) memos[dateKey] = [];
  memos[dateKey].push(item);
  return item;
}

function removeMemoItem(dateKey, id) {
  const list = memoItemsForDay(dateKey);
  const next = list.filter((item) => item.id !== id);
  if (next.length) memos[dateKey] = next;
  else delete memos[dateKey];
}

function persistMemos() {
  Object.keys(memos).forEach((key) => {
    if (!Array.isArray(memos[key]) || !memos[key].length) delete memos[key];
  });
  writeJSON(MEMO_KEY, memos);
}

function refreshMemoViews() {
  if (typeof render === 'function') render();
  renderMemos();
  if (typeof ttModalOpen !== 'undefined' && ttModalOpen && typeof renderTimetable === 'function') {
    renderTimetable();
  }
}

function memoDateLabel(key) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${key} · 周${WEEKDAY_CN[date.getDay()]}`;
}

function updateMemoEditorTitle() {
  if (!memoEls.editorTitle) return;
  const key = memoEls.date && memoEls.date.value;
  const prefix = memoEditingId ? '编辑备忘' : '新增备忘';
  memoEls.editorTitle.textContent = key ? `${prefix} · ${memoDateLabel(key)}` : prefix;
}

function updateMemoHint(text) {
  if (memoEls.hint) memoEls.hint.textContent = text;
}

function loadMemoForEdit(dateKey, id) {
  const item = findMemoItem(dateKey, id);
  if (!item) return;
  memoEditingId = id;
  memoEls.date.value = dateKey;
  memoEls.text.value = item.text;
  memoEls.error.hidden = true;
  updateMemoEditorTitle();
  updateMemoHint('正在编辑这条备忘，保存后更新');
  memoEls.text.focus({ preventScroll: true });
}

function clearMemoEditor() {
  memoEditingId = null;
  memoEls.text.value = '';
  if (!memoEls.date.value) memoEls.date.value = todayKey();
  memoEls.error.hidden = true;
  updateMemoEditorTitle();
  updateMemoHint('保存后自动同步到日历和日程表');
  memoEls.text.focus({ preventScroll: true });
}

function renderMemoList() {
  if (!memoEls.list) return;
  const q = (memoEls.search.value || '').trim().toLowerCase();
  const items = allMemoItems().filter(({ date, item }) => {
    if (!q) return true;
    return date.toLowerCase().indexOf(q) >= 0 || item.text.toLowerCase().indexOf(q) >= 0;
  });

  memoEls.list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'memo-empty';
    empty.textContent = q ? '没有匹配的备忘。' : '还没有备忘，写一条吧。';
    memoEls.list.appendChild(empty);
    return;
  }

  items.forEach(({ date, item }) => {
    const card = document.createElement('div');
    card.className = 'memo-card';
    card.dataset.memoDate = date;
    card.dataset.memoId = item.id;

    const head = document.createElement('div');
    head.className = 'memo-card__head';

    const dateEl = document.createElement('span');
    dateEl.className = 'memo-card__date';
    dateEl.textContent = memoDateLabel(date);

    const actions = document.createElement('span');
    actions.className = 'memo-card__actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn--mini';
    editBtn.dataset.memoAction = 'edit';
    editBtn.textContent = '编辑';

    const calendarBtn = document.createElement('button');
    calendarBtn.type = 'button';
    calendarBtn.className = 'btn btn--mini';
    calendarBtn.dataset.memoAction = 'calendar';
    calendarBtn.textContent = '在日历查看';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn--mini';
    delBtn.dataset.memoAction = 'delete';
    delBtn.textContent = '删除';

    actions.append(editBtn, calendarBtn, delBtn);
    head.append(dateEl, actions);

    const text = document.createElement('p');
    text.className = 'memo-card__text';
    text.textContent = item.text;

    card.append(head, text);
    memoEls.list.appendChild(card);
  });
}

function renderPanelMemos() {
  if (!memoEls.panelList) return;
  if (!state.selected) {
    memoEls.panelList.replaceChildren();
    return;
  }

  const items = memoItemsForDay(state.selected);
  memoEls.panelList.replaceChildren();
  if (!items.length) return;

  items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'panel-memo';
    li.dataset.memoId = item.id;

    const span = document.createElement('span');
    span.className = 'panel-memo__text';
    span.textContent = item.text;

    const actions = document.createElement('span');
    actions.className = 'panel-memo__actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn--mini';
    editBtn.dataset.panelMemoAction = 'edit';
    editBtn.textContent = '编辑';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn--mini';
    delBtn.dataset.panelMemoAction = 'delete';
    delBtn.textContent = '删除';

    actions.append(editBtn, delBtn);
    li.append(span, actions);
    memoEls.panelList.appendChild(li);
  });
}

function renderMemos() {
  updateMemoEditorTitle();
  renderMemoList();
  renderPanelMemos();
}

function openMemos() {
  if (ttImportOpen) closeImport();
  ttModalOpen = false;
  pomoModalOpen = false;
  setModalOpen = false;
  showView('memos');
  if (!memoEls.date.value) memoEls.date.value = state.selected || todayKey();
  memoEditingId = null;
  memoEls.text.value = '';
  memoEls.search.value = '';
  memoEls.error.hidden = true;
  updateMemoEditorTitle();
  updateMemoHint('保存后自动同步到日历和日程表');
  renderMemos();
}

function openMemoAt(key) {
  openMemos();
  memoEls.date.value = key;
  memoEls.search.value = key;
  updateMemoEditorTitle();
  renderMemos();
}

function closeMemos() {
  showView('calendar');
}

function saveMemoFromEditor(event) {
  event.preventDefault();
  const date = memoEls.date.value;
  const text = memoEls.text.value.trim();

  if (!isValidDateKey(date)) {
    memoEls.error.textContent = '先选一个日期';
    memoEls.error.hidden = false;
    return;
  }
  if (!text) {
    memoEls.error.textContent = '写点内容再保存';
    memoEls.error.hidden = false;
    return;
  }

  if (memoEditingId) {
    let found = null;
    Object.keys(memos).forEach((key) => {
      const item = findMemoItem(key, memoEditingId);
      if (item) found = { key, item };
    });
    if (found) {
      if (found.key !== date) {
        memos[found.key] = memoItemsForDay(found.key).filter((item) => item.id !== memoEditingId);
        if (!memos[found.key].length) delete memos[found.key];
        if (!Array.isArray(memos[date])) memos[date] = [];
        memos[date].push(found.item);
      }
      found.item.text = text;
      found.item.updatedAt = Date.now();
    } else {
      const item = createMemoItem(date, text);
      memoEditingId = item.id;
    }
  } else {
    const item = createMemoItem(date, text);
    memoEditingId = item.id;
  }

  persistMemos();
  memoEls.error.hidden = true;
  updateMemoEditorTitle();
  updateMemoHint('已保存，已同步到日历和日程表');
  refreshMemoViews();
}

function deleteMemoFromList(dateKey, id) {
  removeMemoItem(dateKey, id);
  if (memoEditingId === id) {
    memoEditingId = null;
    memoEls.text.value = '';
    updateMemoEditorTitle();
  }
  persistMemos();
  refreshMemoViews();
}

function openCalendarDayForMemo(key) {
  const [y, m, d] = key.split('-').map(Number);
  state.view = firstOfMonth(new Date(y, m - 1, d));
  showView('calendar');
  render();
  openPanel(key);
}

function refreshPanelMemoDraft() {
  if (!state.selected) return;
  const items = memoItemsForDay(state.selected);
  if (panelMemoDraftId && findMemoItem(state.selected, panelMemoDraftId)) {
    const current = findMemoItem(state.selected, panelMemoDraftId);
    dom.memo.value = current.text;
    return;
  }
  panelMemoDraftId = null;
}

function initMemos() {
  const raw = readJSON(MEMO_KEY, {});
  memos = normalizeMemos(raw);
  if (JSON.stringify(raw) !== JSON.stringify(memos)) writeJSON(MEMO_KEY, memos);

  if (memoEls.btn) memoEls.btn.addEventListener('click', openMemos);
  if (memoEls.close) memoEls.close.addEventListener('click', closeMemos);

  if (memoEls.date) {
    if (!memoEls.date.value) memoEls.date.value = todayKey();
    memoEls.date.addEventListener('change', () => {
      updateMemoEditorTitle();
    });
  }

  if (memoEls.newBtn) {
    memoEls.newBtn.addEventListener('click', () => {
      memoEditingId = null;
      memoEls.text.value = '';
      memoEls.date.value = todayKey();
      memoEls.error.hidden = true;
      updateMemoEditorTitle();
      updateMemoHint('保存后自动同步到日历和日程表');
      memoEls.text.focus({ preventScroll: true });
    });
  }

  if (memoEls.form) memoEls.form.addEventListener('submit', saveMemoFromEditor);
  if (memoEls.search) memoEls.search.addEventListener('input', renderMemoList);

  if (memoEls.list) {
    memoEls.list.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-memo-action]');
      if (!btn) return;
      const card = btn.closest('[data-memo-id]');
      if (!card) return;
      const date = card.dataset.memoDate;
      const id = card.dataset.memoId;
      const action = btn.dataset.memoAction;
      if (action === 'edit') loadMemoForEdit(date, id);
      else if (action === 'calendar') openCalendarDayForMemo(date);
      else if (action === 'delete') deleteMemoFromList(date, id);
    });
  }

  if (memoEls.panelList) {
    memoEls.panelList.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-panel-memo-action]');
      if (!btn) return;
      const li = btn.closest('[data-memo-id]');
      if (!li || !state.selected) return;
      const id = li.dataset.memoId;
      const action = btn.dataset.panelMemoAction;

      if (action === 'edit') {
        flushSave();
        const item = findMemoItem(state.selected, id);
        if (item) {
          panelMemoDraftId = id;
          dom.memo.value = item.text;
          dom.saveHint.textContent = '正在编辑这条备忘';
          dom.memo.focus({ preventScroll: true });
        }
      } else if (action === 'delete') {
        flushSave();
        removeMemoItem(state.selected, id);
        if (panelMemoDraftId === id) {
          panelMemoDraftId = null;
          dom.memo.value = '';
          dom.saveHint.textContent = '输入即自动保存为一条备忘';
        }
        persistMemos();
        updateDayVisual(state.selected);
        refreshMemoViews();
      }
    });
  }

  if (memoEls.panelNewBtn) {
    memoEls.panelNewBtn.addEventListener('click', () => {
      flushSave();
      panelMemoDraftId = null;
      dom.memo.value = '';
      dom.saveHint.textContent = '输入即自动保存为一条备忘';
      dom.memo.focus({ preventScroll: true });
    });
  }

  renderMemos();
}
