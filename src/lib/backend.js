/**
 * 後端抽象層
 * ------------------------------------------------------------
 * 雲端模式：Supabase Auth + PostgreSQL（user_progress / custom_cards）
 * 預覽模式：以 localStorage 模擬登入及資料表，所有功能均可完整測試
 * 介面層只呼叫 auth.* 及 db.*，毋須理會目前是哪一種模式。
 */
import { supabase, isPreviewMode } from './supabase';
import { toEmail, toUsername, normalizeUsername } from './account';
import { officialCards as bundledOfficialCards } from '../data/officialCards';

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
  completions: (uid) => `s6hist_preview_completions_${uid}`,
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

function rowToCompletion(row) {
  return {
    id: row.id,
    userId: row.user_id,
    topicId: row.topic_id,
    completedAt: row.completed_at,
    totalCards: row.total_cards ?? 0,
    masteredCount: row.mastered_count ?? 0,
    needsReviewCount: row.needs_review_count ?? 0,
    completionType: row.completion_type || 'full_round',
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
  /** 讀取學生全部進度、自訂卡片及課題完成紀錄 */
  async loadAll(uid) {
    if (isPreviewMode) {
      await tick();
      const completions = lsRead(LS_KEYS.completions(uid), []);
      completions.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
      return {
        progress: lsRead(LS_KEYS.progress(uid), {}),
        customCards: lsRead(LS_KEYS.custom(uid), []),
        topicCompletions: completions,
      };
    }
    const loadCompletions = async () => {
      try {
        const rows = await fetchAllRows(
          'topic_completions',
          'id,user_id,topic_id,completed_at,total_cards,mastered_count,needs_review_count,completion_type',
          uid,
          'completed_at'
        );
        return rows.map(rowToCompletion).reverse();
      } catch (err) {
        if (isMissingRelation(err)) return [];
        throw err;
      }
    };
    const [progressRows, customRows, topicCompletions] = await Promise.all([
      fetchAllRows('user_progress', 'card_id,status,review_count,last_reviewed_at', uid),
      fetchAllRows('custom_cards', 'id,topic_id,question,answer,created_at,updated_at', uid, 'created_at'),
      loadCompletions(),
    ]);
    const progress = {};
    progressRows.forEach((row) => {
      progress[row.card_id] = rowToProgress(row);
    });
    return { progress, customCards: customRows.map(rowToCustomCard), topicCompletions };
  },

  async insertCompletion(uid, record) {
    if (isPreviewMode) {
      await tick(30);
      const list = lsRead(LS_KEYS.completions(uid), []);
      const next = [record, ...list];
      lsWrite(LS_KEYS.completions(uid), next);
      return record;
    }
    const { data, error } = await supabase
      .from('topic_completions')
      .insert({
        id: record.id,
        user_id: uid,
        topic_id: record.topicId,
        completed_at: record.completedAt,
        total_cards: record.totalCards,
        mastered_count: record.masteredCount,
        needs_review_count: record.needsReviewCount,
        completion_type: record.completionType,
      })
      .select('id,user_id,topic_id,completed_at,total_cards,mastered_count,needs_review_count,completion_type')
      .single();
    if (error) {
      if (isMissingRelation(error)) return record;
      throw error;
    }
    return rowToCompletion(data);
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

// ============================================================
//  官方題庫（雲端 public.official_cards；預覽模式用 localStorage）
// ============================================================
const LS_OFFICIAL = 's6hist_preview_official';
const LS_EXCLUDED = 's6hist_preview_excluded';

// 通用分頁讀取：makeQuery() 每次回傳新的查詢（可為 rpc）
async function paginate(makeQuery) {
  const pageSize = 1000;
  let from = 0;
  const rows = [];
  for (;;) {
    const { data, error } = await makeQuery().range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

function bundledOfficial() {
  const order = {};
  return bundledOfficialCards.map((c) => {
    order[c.topicId] = (order[c.topicId] || 0) + 1;
    return { ...c, sortOrder: order[c.topicId], createdAt: null, updatedAt: null };
  });
}

function rowToOfficial(row) {
  return {
    id: row.id,
    topicId: row.topic_id,
    question: row.question,
    answer: row.answer,
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: 'official',
  };
}

function compareOfficial(a, b) {
  return (
    (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
    String(a.createdAt || '').localeCompare(String(b.createdAt || '')) ||
    a.id.localeCompare(b.id)
  );
}

function isMissingRelation(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === '42P01' || code === 'PGRST205' || code === 'PGRST202' || /does not exist|could not find the (table|function)/i.test(msg);
}

/** 新官方題目的固定唯一 id：課題_時間戳_隨機碼 */
export function newOfficialId(topicId) {
  return `${topicId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function previewOfficialList() {
  let list = lsRead(LS_OFFICIAL, null);
  if (!Array.isArray(list)) {
    list = bundledOfficial();
    lsWrite(LS_OFFICIAL, list);
  }
  return list;
}

export const official = {
  /**
   * 讀取官方題庫。雲端模式下若尚未執行 SUPABASE_TEACHER_SETUP.sql（資料表不存在），
   * 會自動退回使用程式內建的 officialCards.js，學生功能不受影響。
   */
  async load() {
    if (isPreviewMode) {
      await tick(40);
      return { cards: previewOfficialList().map((c) => ({ ...c, source: 'official' })).sort(compareOfficial), fallback: false };
    }
    try {
      const rows = await paginate(() =>
        supabase
          .from('official_cards')
          .select('id,topic_id,question,answer,sort_order,created_at,updated_at')
          .order('id', { ascending: true })
      );
      return { cards: rows.map(rowToOfficial).sort(compareOfficial), fallback: false };
    } catch (err) {
      if (isMissingRelation(err)) return { cards: bundledOfficial(), fallback: true };
      throw err;
    }
  },

  /** 批次新增；cards: [{ id, topicId, question, answer, sortOrder }] */
  async insertMany(cards) {
    if (!cards.length) return [];
    const now = new Date().toISOString();
    if (isPreviewMode) {
      await tick(60);
      const list = previewOfficialList();
      const existing = new Set(list.map((c) => c.id));
      const added = cards
        .filter((c) => !existing.has(c.id))
        .map((c) => ({ ...c, source: 'official', createdAt: now, updatedAt: now }));
      lsWrite(LS_OFFICIAL, [...list, ...added]);
      return added;
    }
    const inserted = [];
    for (let i = 0; i < cards.length; i += 200) {
      const chunk = cards.slice(i, i + 200).map((c) => ({
        id: c.id,
        topic_id: c.topicId,
        question: c.question,
        answer: c.answer,
        sort_order: c.sortOrder ?? 0,
      }));
      const { data, error } = await supabase
        .from('official_cards')
        .insert(chunk)
        .select('id,topic_id,question,answer,sort_order,created_at,updated_at');
      if (error) throw error;
      inserted.push(...data.map(rowToOfficial));
    }
    return inserted;
  },

  /** 編輯：保留原 id，學生進度不受影響 */
  async update(id, { topicId, question, answer }) {
    if (isPreviewMode) {
      await tick(40);
      const now = new Date().toISOString();
      const list = previewOfficialList().map((c) =>
        c.id === id ? { ...c, topicId, question, answer, updatedAt: now } : c
      );
      lsWrite(LS_OFFICIAL, list);
      return list.find((c) => c.id === id);
    }
    const { data, error } = await supabase
      .from('official_cards')
      .update({ topic_id: topicId, question, answer })
      .eq('id', id)
      .select('id,topic_id,question,answer,sort_order,created_at,updated_at');
    if (error) throw error;
    if (!data?.length) throw new Error('沒有權限修改官方題目（請確認帳號已加入 teachers 名單）');
    return rowToOfficial(data[0]);
  },

  async remove(id) {
    if (isPreviewMode) {
      await tick(40);
      lsWrite(
        LS_OFFICIAL,
        previewOfficialList().filter((c) => c.id !== id)
      );
      return;
    }
    const { data, error } = await supabase.from('official_cards').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('沒有權限刪除官方題目（請確認帳號已加入 teachers 名單）');
  },
};

// ============================================================
//  老師後台 API
// ============================================================

// ---- 預覽模式示範學生（固定偽隨機，重新整理結果一致）----
function seededValue(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h % 100;
}

const DEMO_STUDENTS = [
  { id: 'demo-student-6a03', username: '6a03', regDaysAgo: 30, signInDaysAgo: 0 },
  { id: 'demo-student-6b12', username: '6b12', regDaysAgo: 28, signInDaysAgo: 10 },
  { id: 'demo-student-6c07', username: '6c07', regDaysAgo: 3, signInDaysAgo: 3 },
];

function buildPreviewTeacherData(currentUserId) {
  const now = Date.now();
  const day = 86400000;
  const iso = (ms) => new Date(ms).toISOString();
  const cards = previewOfficialList();
  const excluded = lsRead(LS_EXCLUDED, {});

  const students = [];
  const progress = [];
  const customCards = [];
  const topicCompletions = [];

  // 3 位示範學生
  DEMO_STUDENTS.forEach((s) => {
    students.push({
      id: s.id,
      username: s.username,
      createdAt: iso(now - s.regDaysAgo * day),
      lastSignInAt: iso(now - s.signInDaysAgo * day),
      isExcluded: !!excluded[s.id],
    });
  });
  cards.forEach((c) => {
    const a = seededValue(`a:${c.id}`);
    if (a < 80) {
      progress.push({
        userId: 'demo-student-6a03',
        cardId: c.id,
        status: a < 60 ? 'mastered' : 'needs_review',
        reviewCount: 1 + (a % 4),
        lastReviewedAt: iso(now - (a % 48) * 3600000),
      });
    }
    const b = seededValue(`b:${c.id}`);
    if (b < 55) {
      progress.push({
        userId: 'demo-student-6b12',
        cardId: c.id,
        status: b < 25 ? 'mastered' : 'needs_review',
        reviewCount: 1 + (b % 3),
        lastReviewedAt: iso(now - 10 * day - b * 3600000),
      });
    }
  });
  customCards.push(
    {
      id: 'demo-custom-1',
      userId: 'demo-student-6a03',
      topicId: 'a_qin',
      question: '秦朝推行郡縣制有何作用？',
      answer: '- 加強中央集權\n- 防止地方割據\n- 官吏由中央任免，不得世襲',
      createdAt: iso(now - 5 * day),
      updatedAt: iso(now - 2 * day),
    },
    {
      id: 'demo-custom-2',
      userId: 'demo-student-6a03',
      topicId: 'b_opium_war',
      question: '虎門銷煙發生在哪一年？由誰主持？',
      answer: '1839 年，由欽差大臣林則徐主持。',
      createdAt: iso(now - 4 * day),
      updatedAt: iso(now - 4 * day),
    },
    {
      id: 'demo-custom-3',
      userId: 'demo-student-6b12',
      topicId: 'p2_confucius',
      question: '孔子「有教無類」是甚麼意思？',
      answer: '不論貧富貴賤、出身地域，人人都可以接受教育。',
      createdAt: iso(now - 12 * day),
      updatedAt: iso(now - 12 * day),
    }
  );

  // 示範課題完成與重溫紀錄
  topicCompletions.push(
    {
      id: 'demo-comp-1',
      userId: 'demo-student-6a03',
      topicId: 'a_qin',
      completedAt: iso(now - 18 * day),
      totalCards: 3,
      masteredCount: 3,
      needsReviewCount: 0,
      completionType: 'initial_mastery',
    },
    {
      id: 'demo-comp-2',
      userId: 'demo-student-6a03',
      topicId: 'a_qin',
      completedAt: iso(now - 9 * day),
      totalCards: 4,
      masteredCount: 3,
      needsReviewCount: 1,
      completionType: 'full_round',
    },
    {
      id: 'demo-comp-3',
      userId: 'demo-student-6a03',
      topicId: 'a_qin',
      completedAt: iso(now - 2 * day),
      totalCards: 4,
      masteredCount: 4,
      needsReviewCount: 0,
      completionType: 'full_round',
    },
    {
      id: 'demo-comp-4',
      userId: 'demo-student-6a03',
      topicId: 'b_opium_war',
      completedAt: iso(now - 16 * day),
      totalCards: 3,
      masteredCount: 3,
      needsReviewCount: 0,
      completionType: 'initial_mastery',
    },
    {
      id: 'demo-comp-5',
      userId: 'demo-student-6b12',
      topicId: 'p2_confucius',
      completedAt: iso(now - 12 * day),
      totalCards: 3,
      masteredCount: 3,
      needsReviewCount: 0,
      completionType: 'initial_mastery',
    }
  );

  // 本機已註冊的其他預覽帳號（目前登入者視為老師，不列入）
  const users = lsRead(LS_KEYS.users, {});
  Object.entries(users).forEach(([email, rec]) => {
    if (rec.id === currentUserId) return;
    students.push({
      id: rec.id,
      username: toUsername(email),
      createdAt: rec.createdAt || null,
      lastSignInAt: null,
      isExcluded: !!excluded[rec.id],
    });
    Object.entries(lsRead(LS_KEYS.progress(rec.id), {})).forEach(([cardId, e]) => {
      progress.push({ userId: rec.id, cardId, status: e.status, reviewCount: e.reviewCount, lastReviewedAt: e.lastReviewedAt });
    });
    lsRead(LS_KEYS.custom(rec.id), []).forEach((c) => {
      customCards.push({ ...c, userId: rec.id });
    });
    lsRead(LS_KEYS.completions(rec.id), []).forEach((tc) => {
      topicCompletions.push({ ...tc, userId: rec.id });
    });
  });

  topicCompletions.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
  return { students, progress, customCards, topicCompletions };
}

export const teacher = {
  async isTeacher() {
    if (isPreviewMode) return true; // 預覽模式模擬老師身份
    const { data, error } = await supabase.rpc('is_teacher');
    if (error) return false; // 未執行老師 SQL 時，一律視為非老師
    return data === true;
  },

  /** 讀取全班資料（已自動排除老師帳號） */
  async loadAll(currentUserId) {
    if (isPreviewMode) {
      await tick(120);
      return buildPreviewTeacherData(currentUserId);
    }
    const loadAllCompletions = async () => {
      try {
        return await paginate(() => supabase.rpc('teacher_get_all_topic_completions'));
      } catch (err) {
        if (isMissingRelation(err)) return [];
        throw err;
      }
    };
    const [studentRows, progressRows, customRows, completionRows] = await Promise.all([
      paginate(() => supabase.rpc('teacher_get_students')),
      paginate(() => supabase.rpc('teacher_get_all_progress')),
      paginate(() => supabase.rpc('teacher_get_all_custom_cards')),
      loadAllCompletions(),
    ]);
    return {
      students: studentRows.map((r) => ({
        id: r.user_id,
        username: r.username,
        createdAt: r.created_at,
        lastSignInAt: r.last_sign_in_at,
        isExcluded: !!r.is_excluded,
      })),
      progress: progressRows.map((r) => ({
        userId: r.user_id,
        cardId: r.card_id,
        status: r.status,
        reviewCount: r.review_count ?? 0,
        lastReviewedAt: r.last_reviewed_at,
      })),
      customCards: customRows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        topicId: r.topic_id,
        question: r.question,
        answer: r.answer,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      topicCompletions: completionRows.map(rowToCompletion),
    };
  },

  /** 標記／取消標記測試帳號 */
  async setExcluded(userId, excluded, note = '') {
    if (isPreviewMode) {
      await tick(40);
      const map = lsRead(LS_EXCLUDED, {});
      if (excluded) map[userId] = note || 'test';
      else delete map[userId];
      lsWrite(LS_EXCLUDED, map);
      return;
    }
    if (excluded) {
      const { error } = await supabase
        .from('excluded_students')
        .upsert({ user_id: userId, note }, { onConflict: 'user_id', ignoreDuplicates: true });
      if (error) throw error;
    } else {
      const { error } = await supabase.from('excluded_students').delete().eq('user_id', userId);
      if (error) throw error;
    }
  },
};
