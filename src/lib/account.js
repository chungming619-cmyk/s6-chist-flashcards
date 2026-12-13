/**
 * 虛擬電郵帳號機制：學生只需輸入「帳號名稱」，
 * 前端自動轉成小寫並加上固定尾碼，再交給 Supabase Email/Password Auth。
 */
export const EMAIL_SUFFIX = '@s6hist.local';

export const USERNAME_RE = /^[A-Za-z0-9_]{2,30}$/;
export const MIN_PASSWORD = 6;

export function normalizeUsername(username) {
  return String(username || '').trim().toLowerCase();
}

export function toEmail(username) {
  return `${normalizeUsername(username)}${EMAIL_SUFFIX}`;
}

export function toUsername(email) {
  if (!email) return '';
  return email.endsWith(EMAIL_SUFFIX) ? email.slice(0, -EMAIL_SUFFIX.length) : email;
}

export function validateCredentials(username, password) {
  const u = String(username || '').trim();
  if (!u) return '請輸入帳號名稱。';
  if (!USERNAME_RE.test(u)) return '帳號名稱只可使用英文字母、數字及底線（_），長度 2 至 30 個字元。';
  if (!password) return '請輸入密碼。';
  if (password.length < MIN_PASSWORD) return `密碼最少需要 ${MIN_PASSWORD} 位。`;
  return null;
}
