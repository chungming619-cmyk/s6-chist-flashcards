/**
 * 後端抽象層
 * ------------------------------------------------------------
 * 雲端模式：Supabase Auth + PostgreSQL（user_progress / custom_cards）
 * 預覽模式：以 localStorage 模擬登入及資料表，所有功能均可完整測試
 * 介面層只呼叫 auth.* 及 db.*，毋須理會目前是哪一種模式。
 */
import { supabase, isPreviewMode } from './supabase';
import { toEmail, toUsername, normalizeUsername } from './account';

// ---------- 共用工具 ----------
export function uuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // 後備方案（非安全環境，例如以區域網絡 IP 開啟 http 預覽）
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const LS_KEYS = {
  users: 's6hist_preview_users',
  session: 's6hist_preview_session',
  progress: (uid) => `s6hist_preview_progress_${uid}`,
  custom: (uid) => `s6hist_preview_custom_${uid}`,
};

function lsRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function lsWrite(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
const tick = (ms = 80) => new Promise((r) => setTimeout(r, ms));

// 預覽模式只作本機測試，此雜湊僅避免明文儲存密碼，並非安全加密
function previewHash(email, password) {
  const s = `${email}::${password}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `p${h.toString(36)}${s.length}`;
}

// ---------- 錯誤訊息（香港繁體中文）----------
export function friendlyError(err) {
  const msg = String(err?.message || err || '');
  if (/invalid login credentials/i.test(msg)) return '帳號名稱或密碼不正確，請再試一次。';
  if (/already registered|already exists|user_already_exists/i.test(msg)) return '此帳號名稱已被註冊，請直接登入，或改用其他名稱。';
  if (/email not confirmed/i.test(msg)) return '系統尚未關閉電郵確認功能，請通知老師在 Supabase 後台關閉「Confirm email」。';
  if (/rate limit|too many|429/i.test(msg)) return '嘗試次數過多，請稍等片刻再試。';
  if (/password should be at least/i.test(msg)) return '密碼最少需要 6 位。';
  if (/invalid.*email|email.*invalid/i.test(msg)) return '帳號名稱格式不被接受，請只使用英文字母、數字及底線。';
  if (/failed to fetch|network|load failed/i.test(msg)) return '網絡連線失敗，請檢查網絡後再試。';
  if (/jwt|session|not authenticated/i.test(msg)) return '登入狀態已過期，請重新登入。';
  return msg ? `發生錯誤：${msg}` : '發生未知錯誤，請稍後再試。';
}

function mapUser(u) {
  return u ? { id: u.id, email: u.email, username: toUsername(u.email) } : null;
}

// ============================================================
//  Auth
// ============================================================
const localListeners = new Set();
function emitLocal(user) {
  localListeners.forEach((cb) => cb(user));
}

export const auth = {
  async getUser() {
    if (isPreviewMode) return lsRead(LS_KEYS.session, null);
    const { data } = await supabase.auth.getSession();
    return mapUser(data.session?.user);
  },

  onChange(callback) {
    if (isPreviewMode) {
      localListeners.add(callback);
      return () => localListeners.delete(callback);
    }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      callback(mapUser(session?.user));
    });
    return () => data.subscription.unsubscribe();
  },

  async signIn(username, password) {
    const email = toEmail(username);
    if (isPreviewMode) {
      await tick();
      const users = lsRead(LS_KEYS.users, {});
      const record = users[email];
      if (!record || record.hash !== previewHash(email, password)) {
        throw new Error('Invalid login credentials');
      }
      const user = { id: record.id, email, username: normalizeUsername(username) };
      lsWrite(LS_KEYS.session, user);
      emitLocal(user);
      return user;
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return mapUser(data.user);
  },

  async signUp(username, password) {
    const email = toEmail(username);
    if (isPreviewMode) {
      await tick();
      const users = lsRead(LS_KEYS.users, {});
      if (users[email]) throw new Error('User already registered');
      const id = uuid();
      users[email] = { id, hash: previewHash(email, password), createdAt: new Date().toISOString() };
      lsWrite(LS_KEYS.users, users);
      const user = { id, email, username: normalizeUsername(username) };
      lsWrite(LS_KEYS.session, user);
      emitLocal(user);
      return user;
    }
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    // Supabase 若已啟用「防止電郵枚舉」，重複註冊會回傳沒有 identities 的假用戶
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('User already registered');
    }
    if (!data.session) {
      throw new Error('Email not confirmed');
    }
    return mapUser(data.user);
  },

  async signOut() {
    if (isPreviewMode) {
      localStorage.removeItem(LS_KEYS.session);
      emitLocal(null);
      return;
    }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },
};

// ============================================================
//  Database
// ============================================================
function rowToProgress(row) {
  return {
    status: row.status,
    reviewCount: row.review_count ?? 0,
    lastReviewedAt: row.last_reviewed_at,
  };
}

function rowToCustomCard(row) {
  return {
    id: row.id,
    topicId: row.topic_id,
    question: row.question,
    answer: row.answer,
    source: 'custom',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Supabase 每次查詢預設最多回傳 1000 行，需分頁讀取全部
async function fetchAllRows(table, columns, uid, orderColumn) {
  const pageSize = 1000;
  let from = 0;
  const rows = [];
  for (;;) {
    let query = supabase.from(table).select(columns).eq('user_id', uid).range(from, from + pageSize - 1);
    if (orderColumn) query = query.order(orderColumn, { ascending: true });
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

export const db = {
  /** 讀取學生全部進度及自訂卡片 */
  async loadAll(uid) {
    if (isPreviewMode) {
      await tick();
      return {
        progress: lsRead(LS_KEYS.progress(uid), {}),
        customCards: lsRead(LS_KEYS.custom(uid), []),
      };
    }
    const [progressRows, customRows] = await Promise.all([
      fetchAllRows('user_progress', 'card_id,status,review_count,last_reviewed_at', uid),
      fetchAllRows('custom_cards', 'id,topic_id,question,answer,created_at,updated_at', uid, 'created_at'),
    ]);
    const progress = {};
    progressRows.forEach((row) => {
      progress[row.card_id] = rowToProgress(row);
    });
    return { progress, customCards: customRows.map(rowToCustomCard) };
  },

  async upsertProgress(uid, cardId, entry) {
    if (isPreviewMode) {
      await tick(30);
      const all = lsRead(LS_KEYS.progress(uid), {});
      all[cardId] = entry;
      lsWrite(LS_KEYS.progress(uid), all);
      return;
    }
    const { error } = await supabase.from('user_progress').upsert(
      {
        user_id: uid,
        card_id: cardId,
        status: entry.status,
        review_count: entry.reviewCount,
        last_reviewed_at: entry.lastReviewedAt,
      },
      { onConflict: 'user_id,card_id' }
    );
    if (error) throw error;
  },

  async deleteProgress(uid, cardIds) {
    if (!cardIds.length) return;
    if (isPreviewMode) {
      await tick(30);
      const all = lsRead(LS_KEYS.progress(uid), {});
      cardIds.forEach((id) => delete all[id]);
      lsWrite(LS_KEYS.progress(uid), all);
      return;
    }
    // 分批刪除，避免 URL 過長
    for (let i = 0; i < cardIds.length; i += 200) {
      const chunk = cardIds.slice(i, i + 200);
      const { error } = await supabase.from('user_progress').delete().eq('user_id', uid).in('card_id', chunk);
      if (error) throw error;
    }
  },

  async insertCustom(uid, card) {
    if (isPreviewMode) {
      await tick(30);
      const list = lsRead(LS_KEYS.custom(uid), []);
      list.push(card);
      lsWrite(LS_KEYS.custom(uid), list);
      return card;
    }
    const { data, error } = await supabase
      .from('custom_cards')
      .insert({
        id: card.id,
        user_id: uid,
        topic_id: card.topicId,
        question: card.question,
        answer: card.answer,
        created_at: card.createdAt,
        updated_at: card.updatedAt,
      })
      .select('id,topic_id,question,answer,created_at,updated_at')
      .single();
    if (error) throw error;
    return rowToCustomCard(data);
  },

  async updateCustom(uid, id, fields) {
    if (isPreviewMode) {
      await tick(30);
      const list = lsRead(LS_KEYS.custom(uid), []);
      lsWrite(
        LS_KEYS.custom(uid),
        list.map((c) => (c.id === id ? { ...c, ...fields } : c))
      );
      return;
    }
    const { error } = await supabase
      .from('custom_cards')
      .update({
        topic_id: fields.topicId,
        question: fields.question,
        answer: fields.answer,
        updated_at: fields.updatedAt,
      })
      .eq('user_id', uid)
      .eq('id', id);
    if (error) throw error;
  },

  async deleteCustom(uid, id) {
    if (isPreviewMode) {
      await tick(30);
      const list = lsRead(LS_KEYS.custom(uid), []);
      lsWrite(
        LS_KEYS.custom(uid),
        list.filter((c) => c.id !== id)
      );
      const all = lsRead(LS_KEYS.progress(uid), {});
      delete all[id];
      lsWrite(LS_KEYS.progress(uid), all);
      return;
    }
    const { error } = await supabase.from('custom_cards').delete().eq('user_id', uid).eq('id', id);
    if (error) throw error;
    // 同時清除該卡的熟練度紀錄（失敗亦不影響，因孤立紀錄會被忽略）
    await supabase.from('user_progress').delete().eq('user_id', uid).eq('card_id', id);
  },
};
