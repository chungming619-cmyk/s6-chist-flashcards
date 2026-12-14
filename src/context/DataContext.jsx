import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { TOPICS, TOPIC_MAP, getTopic } from '../data/curriculum';
import { hkDayKey } from '../lib/teacherUtils';
import { db, official, friendlyError, uuid, newOfficialId } from '../lib/backend';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const DataContext = createContext(null);

/**
 * 學生個人資料（熟練度 + 自訂卡片）
 * 所有寫入均採用樂觀更新：先即時改動介面，再於背景同步；
 * 若同步失敗則還原並提示。
 */
export function DataProvider({ children }) {
  const { user } = useAuth();
  const notify = useToast();
  const uid = user?.id;

  const [progress, setProgress] = useState({});
  const [customCards, setCustomCards] = useState([]);
  const [officialCards, setOfficialCards] = useState([]);
  const [topicCompletions, setTopicCompletions] = useState([]);
  const [officialFallback, setOfficialFallback] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const customRef = useRef(customCards);
  customRef.current = customCards;
  const completionsRef = useRef(topicCompletions);
  completionsRef.current = topicCompletions;

  useEffect(() => {
    if (!uid) {
      setProgress({});
      setCustomCards([]);
      setOfficialCards([]);
      setTopicCompletions([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError(null);
    // 官方題庫（雲端 official_cards）與學生個人資料同時載入
    Promise.all([db.loadAll(uid), official.load()])
      .then(([{ progress: p, customCards: c, topicCompletions: tc }, off]) => {
        if (!active) return;
        setProgress(p);
        setCustomCards(c);
        setTopicCompletions(tc || []);
        setOfficialCards(off.cards);
        setOfficialFallback(off.fallback);
      })
      .catch((err) => active && setLoadError(friendlyError(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [uid, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // ---------- 衍生資料 ----------
  const allCards = useMemo(() => {
    // 自訂卡片若所屬課題已不存在，則略過
    const validCustom = customCards.filter((c) => TOPIC_MAP[c.topicId]);
    return [...officialCards, ...validCustom];
  }, [officialCards, customCards]);

  const allCardsRef = useRef(allCards);
  allCardsRef.current = allCards;

  const cardMap = useMemo(() => Object.fromEntries(allCards.map((c) => [c.id, c])), [allCards]);

  // 按課題分組的完成紀錄（每組按時間倒序）
  const completionsByTopic = useMemo(() => {
    const map = {};
    topicCompletions.forEach((r) => {
      if (!map[r.topicId]) map[r.topicId] = [];
      map[r.topicId].push(r);
    });
    Object.values(map).forEach((arr) => {
      arr.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
    });
    return map;
  }, [topicCompletions]);

  const topicStats = useMemo(() => {
    const stats = Object.fromEntries(
      TOPICS.map((t) => [t.id, { total: 0, official: 0, custom: 0, mastered: 0, needsReview: 0 }])
    );
    allCards.forEach((card) => {
      const s = stats[card.topicId];
      if (!s) return;
      s.total += 1;
      if (card.source === 'official') s.official += 1;
      else s.custom += 1;
      const status = progress[card.id]?.status;
      if (status === 'mastered') s.mastered += 1;
      else if (status === 'needs_review') s.needsReview += 1;
    });
    return stats;
  }, [allCards, progress]);

  const overall = useMemo(() => {
    let total = 0;
    let mastered = 0;
    let needsReview = 0;
    Object.values(topicStats).forEach((s) => {
      total += s.total;
      mastered += s.mastered;
      needsReview += s.needsReview;
    });
    return { total, mastered, needsReview, unanswered: total - mastered - needsReview };
  }, [topicStats]);

  // ---------- 課題完成／重溫紀錄 ----------
  const recordTopicCompletion = useCallback(
    ({ topicId, totalCards, masteredCount, needsReviewCount = 0, completionType = 'full_round' }) => {
      if (!uid || !topicId) return null;
      const record = {
        id: uuid(),
        userId: uid,
        topicId,
        completedAt: new Date().toISOString(),
        totalCards,
        masteredCount,
        needsReviewCount,
        completionType,
      };
      setTopicCompletions((list) => [record, ...list]);
      db.insertCompletion(uid, record).catch((err) => {
        setTopicCompletions((list) => list.filter((r) => r.id !== record.id));
        notify(`未能同步完成紀錄：${friendlyError(err)}`, 'error');
      });
      return record;
    },
    [uid, notify]
  );

  // ---------- 熟練度 ----------
  const markCard = useCallback(
    (cardId, status, { skipAutoCompletion = false } = {}) => {
      if (!uid) return;
      const prevMap = progressRef.current;
      const prev = prevMap[cardId];
      const entry = {
        status,
        reviewCount: (prev?.reviewCount || 0) + 1,
        lastReviewedAt: new Date().toISOString(),
      };
      setProgress((p) => ({ ...p, [cardId]: entry }));
      db.upsertProgress(uid, cardId, entry).catch((err) => {
        setProgress((p) => {
          if (p[cardId] !== entry) return p; // 已被較新的操作覆蓋
          const next = { ...p };
          if (prev) next[cardId] = prev;
          else delete next[cardId];
          return next;
        });
        notify(`未能同步進度：${friendlyError(err)}`, 'error');
      });

      // 情境 A：由「未達 100%」變成「全課題皆為 mastered」時自動寫入 initial_mastery
      if (status === 'mastered' && !skipAutoCompletion) {
        const card = allCardsRef.current.find((c) => c.id === cardId);
        if (card) {
          const tCards = allCardsRef.current.filter((c) => c.topicId === card.topicId);
          if (tCards.length > 0) {
            const wasAllMastered = tCards.every((c) => prevMap[c.id]?.status === 'mastered');
            const nowAllMastered = tCards.every((c) => (c.id === cardId ? true : prevMap[c.id]?.status === 'mastered'));
            if (!wasAllMastered && nowAllMastered) {
              const existing = completionsRef.current.filter((r) => r.topicId === card.topicId);
              const today = hkDayKey();
              const hasTodayInitial = existing.some(
                (r) => r.completionType === 'initial_mastery' && hkDayKey(r.completedAt) === today
              );
              if (existing.length === 0 || !hasTodayInitial) {
                recordTopicCompletion({
                  topicId: card.topicId,
                  totalCards: tCards.length,
                  masteredCount: tCards.length,
                  needsReviewCount: 0,
                  completionType: 'initial_mastery',
                });
                const title = getTopic(card.topicId)?.title || '';
                notify(`恭喜完成《${title}》全部題目！已記下今日完成日期。`);
              }
            }
          }
        }
      }
    },
    [uid, notify, recordTopicCompletion]
  );

  const resetProgress = useCallback(
    async (cardIds) => {
      if (!uid || !cardIds.length) return;
      const snapshot = progressRef.current;
      setProgress((p) => {
        const next = { ...p };
        cardIds.forEach((id) => delete next[id]);
        return next;
      });
      try {
        await db.deleteProgress(uid, cardIds);
        notify('已重置本課題進度');
      } catch (err) {
        setProgress(snapshot);
        notify(`重置失敗：${friendlyError(err)}`, 'error');
      }
    },
    [uid, notify]
  );

  // ---------- 自訂卡片 ----------
  const addCustomCard = useCallback(
    ({ topicId, question, answer }) => {
      if (!uid) return null;
      const now = new Date().toISOString();
      const card = {
        id: uuid(),
        topicId,
        question,
        answer,
        source: 'custom',
        createdAt: now,
        updatedAt: now,
      };
      setCustomCards((list) => [...list, card]);
      db.insertCustom(uid, card)
        .then(() => notify('已新增自訂問答卡'))
        .catch((err) => {
          setCustomCards((list) => list.filter((c) => c.id !== card.id));
          notify(`未能儲存卡片：${friendlyError(err)}`, 'error');
        });
      return card;
    },
    [uid, notify]
  );

  const updateCustomCard = useCallback(
    (id, { topicId, question, answer }) => {
      if (!uid) return;
      const prev = customRef.current.find((c) => c.id === id);
      if (!prev) return;
      const fields = { topicId, question, answer, updatedAt: new Date().toISOString() };
      setCustomCards((list) => list.map((c) => (c.id === id ? { ...c, ...fields } : c)));
      db.updateCustom(uid, id, fields)
        .then(() => notify('已更新自訂問答卡'))
        .catch((err) => {
          setCustomCards((list) => list.map((c) => (c.id === id ? prev : c)));
          notify(`未能更新卡片：${friendlyError(err)}`, 'error');
        });
    },
    [uid, notify]
  );

  const deleteCustomCard = useCallback(
    (id) => {
      if (!uid) return;
      const prevList = customRef.current;
      const prevProgress = progressRef.current[id];
      setCustomCards((list) => list.filter((c) => c.id !== id));
      setProgress((p) => {
        if (!p[id]) return p;
        const next = { ...p };
        delete next[id];
        return next;
      });
      db.deleteCustom(uid, id)
        .then(() => notify('已刪除自訂問答卡'))
        .catch((err) => {
          setCustomCards(prevList);
          if (prevProgress) setProgress((p) => ({ ...p, [id]: prevProgress }));
          notify(`未能刪除卡片：${friendlyError(err)}`, 'error');
        });
    },
    [uid, notify]
  );

  // ---------- 官方題庫管理（只限老師；RLS 會在伺服器端再次把關）----------
  const officialRef = useRef(officialCards);
  officialRef.current = officialCards;

  const nextSortOrder = (topicId) =>
    officialRef.current.filter((c) => c.topicId === topicId).reduce((m, c) => Math.max(m, c.sortOrder ?? 0), 0) + 1;

  /** 新增一張或多張官方題目；items: [{ topicId, question, answer }] */
  const addOfficialCards = useCallback(
    async (items) => {
      const counters = {};
      const cards = items.map((item, i) => {
        counters[item.topicId] = counters[item.topicId] ?? nextSortOrder(item.topicId);
        const sortOrder = counters[item.topicId]++;
        return {
          id: `${newOfficialId(item.topicId)}${items.length > 1 ? `_${i + 1}` : ''}`,
          topicId: item.topicId,
          question: item.question,
          answer: item.answer,
          sortOrder,
        };
      });
      try {
        const inserted = await official.insertMany(cards);
        setOfficialCards((list) => [...list, ...inserted]);
        notify(inserted.length > 1 ? `已新增 ${inserted.length} 張官方問答卡` : '已新增官方問答卡');
        return inserted;
      } catch (err) {
        notify(`未能新增官方題目：${friendlyError(err)}`, 'error');
        throw err;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [notify]
  );

  const updateOfficialCard = useCallback(
    async (id, fields) => {
      try {
        const updated = await official.update(id, fields);
        setOfficialCards((list) => list.map((c) => (c.id === id ? { ...c, ...updated, source: 'official' } : c)));
        notify('已更新官方問答卡');
      } catch (err) {
        notify(`未能更新官方題目：${friendlyError(err)}`, 'error');
        throw err;
      }
    },
    [notify]
  );

  const deleteOfficialCard = useCallback(
    async (id) => {
      try {
        await official.remove(id);
        setOfficialCards((list) => list.filter((c) => c.id !== id));
        notify('已刪除官方問答卡');
      } catch (err) {
        notify(`未能刪除官方題目：${friendlyError(err)}`, 'error');
        throw err;
      }
    },
    [notify]
  );

  const value = {
    officialCards,
    officialFallback,
    addOfficialCards,
    updateOfficialCard,
    deleteOfficialCard,
    loading,
    loadError,
    reload,
    progress,
    customCards,
    allCards,
    cardMap,
    topicStats,
    overall,
    topicCompletions,
    completionsByTopic,
    recordTopicCompletion,
    markCard,
    resetProgress,
    addCustomCard,
    updateCustomCard,
    deleteCustomCard,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  return useContext(DataContext);
}
