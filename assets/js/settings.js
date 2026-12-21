'use strict';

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
  pomoModalOpen = false;
  ttModalOpen = false;
  backupPending = null;
  hideBackupMsg();
  setEls.confirm.hidden = true;
  setEls.importFile.value = '';
  showView('settings');
  setEls.modal.classList.add('is-open');
  setEls.modal.setAttribute('aria-hidden', 'false');
  setEls.modal.inert = false;
}

function closeSettings() {
  setModalOpen = false;
  backupPending = null;
  setEls.modal.classList.remove('is-open');
  setEls.modal.setAttribute('aria-hidden', 'true');
  setEls.modal.inert = true;
  showView('calendar');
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

