'use strict';

focuslog = normalizeFocuslog(readJSON(FOCUSLOG_KEY, {}));
pomo = loadPomo();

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
  const side = document.getElementById('sideToday');
  if (side) {
    side.textContent = `今日专注 ${todaySum.count} 次 · ${todaySum.minutes} 分钟`;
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
  ttModalOpen = false;
  setModalOpen = false;
  showView('pomodoro');
  pomoEls.modal.classList.add('is-open');
  pomoEls.modal.setAttribute('aria-hidden', 'false');
  pomoEls.modal.inert = false;
  refreshPomoEventOptions();
  syncPomoInputs();
  renderPomo();
}

function closePomo() {
  pomoModalOpen = false;
  pomoEls.modal.classList.remove('is-open');
  pomoEls.modal.setAttribute('aria-hidden', 'true');
  pomoEls.modal.inert = true;
  showView('calendar');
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

