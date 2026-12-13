import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { officialCards } from '../data/officialCards';
import { TOPICS, TOPIC_MAP } from '../data/curriculum';
import { db, friendlyError, uuid } from '../lib/backend';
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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const customRef = useRef(customCards);
  customRef.current = customCards;

  useEffect(() => {
    if (!uid) {
      setProgress({});
      setCustomCards([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError(null);
    db.loadAll(uid)
      .then(({ progress: p, customCards: c }) => {
        if (!active) return;
        setProgress(p);
        setCustomCards(c);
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
  }, [customCards]);

  const cardMap = useMemo(() => Object.fromEntries(allCards.map((c) => [c.id, c])), [allCards]);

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

  // ---------- 熟練度 ----------
  const markCard = useCallback(
    (cardId, status) => {
      if (!uid) return;
      const prev = progressRef.current[cardId];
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
    },
    [uid, notify]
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

  const value = {
    loading,
    loadError,
    reload,
    progress,
    customCards,
    allCards,
    cardMap,
    topicStats,
    overall,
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
