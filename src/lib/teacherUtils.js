/**
 * 老師後台專用輔助函式
 * - 香港時間（Asia/Hong_Kong）格式化
 * - 最後活躍時間計算與 7 日活躍判斷
 * - CSV 匯出（含 UTF-8 BOM 防止 Excel 亂碼）
 * - 批量匯入問答卡解析器（Q: / A: + --- 分隔）
 */

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const hkPartsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Hong_Kong',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function getHKParts(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = Object.fromEntries(hkPartsFmt.formatToParts(d).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return { y: parts.year, m: parts.month, d: parts.day, hh: hour, mm: parts.minute };
}

/** 香港時間：YYYY/MM/DD HH:mm */
export function formatHKTime(iso) {
  const p = getHKParts(iso);
  return p ? `${p.y}/${p.m}/${p.d} ${p.hh}:${p.mm}` : '從未';
}

/** 香港日期：YYYY/MM/DD */
export function formatHKDate(iso) {
  const p = getHKParts(iso);
  return p ? `${p.y}/${p.m}/${p.d}` : '—';
}

/** 香港日期鍵（YYYY-MM-DD），用於判斷是否同一天 */
export function hkDayKey(iso = new Date().toISOString()) {
  const p = getHKParts(iso);
  return p ? `${p.y}-${p.m}-${p.d}` : '';
}

/** 計算指定時間距今相隔日數（四捨五入向下取整） */
export function daysSince(iso, nowMs = Date.now()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((nowMs - t) / 86400000));
}

/** 計算最後活躍時間（取最近一次作答與最近一次登入中較新者；若從未作答則視乎有沒有登入紀錄） */
export function getLastActiveMs(lastReviewedAt, lastSignInAt) {
  const r = lastReviewedAt ? new Date(lastReviewedAt).getTime() : 0;
  const s = lastSignInAt ? new Date(lastSignInAt).getTime() : 0;
  const max = Math.max(Number.isNaN(r) ? 0 : r, Number.isNaN(s) ? 0 : s);
  return max > 0 ? max : null;
}

/** 超過 7 日未活躍：最後活躍時間距今 > 7 天，或註冊後從未作答 */
export function isInactiveOver7Days(lastReviewedAt, lastSignInAt, nowMs = Date.now()) {
  if (!lastReviewedAt) return true;
  const lastMs = getLastActiveMs(lastReviewedAt, lastSignInAt);
  if (!lastMs) return true;
  return nowMs - lastMs > SEVEN_DAYS_MS;
}

/** 近 7 日活躍（以最後作答或登入時間計算） */
export function isActiveWithin7Days(lastReviewedAt, lastSignInAt, nowMs = Date.now()) {
  const lastMs = getLastActiveMs(lastReviewedAt, lastSignInAt);
  if (!lastMs) return false;
  return nowMs - lastMs <= SEVEN_DAYS_MS;
}

/** CSV 欄位轉義 */
function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** 下載 CSV（自動加上 UTF-8 BOM） */
export function downloadCSV(filename, headers, rows) {
  const lines = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  const content = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * 解析批量貼上的問答卡文字
 * 支援格式：
 *   Q: 問題內容（可跨行）
 *   A: 答案內容（可跨行，支援 - 條列）
 *   ---
 *   Q: 下一題...
 *   A: ...
 *
 * 亦兼容全形冒號（Q：/ A：）及中文開頭（問：/ 答：）
 * 回傳 { items: [{ question, answer }], warnings: [string] }
 */
export function parseBatchCards(rawText) {
  const text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return { items: [], warnings: [] };

  // 先按獨立一行的 ---（或三個以上減號）切分區塊
  const blocks = text
    .split(/^\s*-{3,}\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  const items = [];
  const warnings = [];
  const Q_RE = /^\s*(?:Q|問)\s*[:：]\s*(.*)$/i;
  const A_RE = /^\s*(?:A|答)\s*[:：]\s*(.*)$/i;

  blocks.forEach((block, idx) => {
    const lines = block.split('\n');
    let mode = null; // 'q' | 'a'
    const qLines = [];
    const aLines = [];

    for (const line of lines) {
      const qm = line.match(Q_RE);
      if (qm && mode !== 'a') {
        mode = 'q';
        if (qm[1]) qLines.push(qm[1]);
        continue;
      }
      const am = line.match(A_RE);
      if (am) {
        mode = 'a';
        if (am[1]) aLines.push(am[1]);
        continue;
      }
      if (mode === 'q') qLines.push(line);
      else if (mode === 'a') aLines.push(line);
      else {
        // 未寫 Q: 前綴時，預設視為問題的第一行
        mode = 'q';
        qLines.push(line);
      }
    }

    const question = qLines.join('\n').trim();
    const answer = aLines.join('\n').trim();

    if (!question && !answer) return;
    if (!question) {
      warnings.push(`第 ${idx + 1} 組缺少問題（Q:），已略過。`);
      return;
    }
    if (!answer) {
      warnings.push(`第 ${idx + 1} 組「${question.slice(0, 18)}…」缺少答案（A:），已略過。`);
      return;
    }
    items.push({ question, answer });
  });

  return { items, warnings };
}
