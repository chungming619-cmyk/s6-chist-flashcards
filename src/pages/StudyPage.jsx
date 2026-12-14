import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Shuffle,
  RotateCcw,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Eye,
  Inbox,
  PartyPopper,
  Home,
  Award,
  History,
  Sparkles,
  Clock,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { getTopic, getSectionLabel, TOPICS } from '../data/curriculum';
import ProgressBar, { percent } from '../components/ProgressBar';
import AnswerText from '../components/AnswerText';
import CardModal from '../components/CardModal';
import ConfirmDialog from '../components/ConfirmDialog';
import CompletionHistoryModal from '../components/CompletionHistoryModal';
import { formatHKDate, formatHKTime } from '../lib/teacherUtils';

const FILTERS = [
  { id: 'all', label: '全部題目' },
  { id: 'needs_review', label: '未熟／答錯' },
  { id: 'unanswered', label: '未作答' },
  { id: 'custom', label: '只看自訂' },
];

function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function matchesFilter(card, status, filter) {
  if (filter === 'needs_review') return status === 'needs_review';
  if (filter === 'unanswered') return !status;
  if (filter === 'custom') return card.source === 'custom';
  return true;
}

/**
 * 溫習頁
 * mode = 'topic'：單一課題；mode = 'review'：跨課題重溫所有未熟題目
 *
 * 支援兩種單課題溫習模式：
 * 1. 一般模式：依篩選條件拍下本輪清單（sessionIds），首次達至 100% 掌握時由 DataContext 自動記錄 initial_mastery。
 * 2. 新一輪重溫模式（reviewRound）：不清除 user_progress，逐題作答該課題全部題目，全部答完才寫入 full_round 紀錄。
 */
export default function StudyPage({ mode, topicId, navigate }) {
  const isReview = mode === 'review';
  const topic = isReview ? null : getTopic(topicId);
  const {
    allCards,
    cardMap,
    progress,
    topicStats,
    overall,
    completionsByTopic,
    recordTopicCompletion,
    markCard,
    resetProgress,
    addCustomCard,
    updateCustomCard,
    deleteCustomCard,
  } = useData();

  const [filter, setFilter] = useState('all');
  const [shuffle, setShuffle] = useState(false);
  const [round, setRound] = useState(0);
  const [sessionIds, setSessionIds] = useState([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [roundStats, setRoundStats] = useState({ mastered: 0, needs: 0 });
  const [modal, setModal] = useState(null); // { card: null | card }
  const [confirm, setConfirm] = useState(null); // { type: 'reset' } | { type: 'delete', card }
  const [historyOpen, setHistoryOpen] = useState(false);

  // 新一輪重溫模式狀態（只用於單一課題）
  // null | { roundNumber, queueIds, index, results: { [cardId]: status }, completedRecord: null | record }
  const [reviewRound, setReviewRound] = useState(null);

  // ---------- refs（供 effect 讀取最新值而不觸發重算）----------
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const allCardsRef = useRef(allCards);
  allCardsRef.current = allCards;
  const sessionRef = useRef(sessionIds);
  sessionRef.current = sessionIds;

  const topicCards = useMemo(
    () => (isReview ? [] : allCards.filter((c) => c.topicId === topicId)),
    [allCards, topicId, isReview]
  );
  const customKey = isReview ? '' : topicCards.filter((c) => c.source === 'custom').map((c) => c.id).join(',');
  const baseKey = `${filter}|${shuffle}|${round}`;

  const topicCompletions = useMemo(
    () => (isReview ? [] : completionsByTopic[topicId] || []),
    [isReview, completionsByTopic, topicId]
  );
  const completedCount = topicCompletions.length;
  const latestCompletion = topicCompletions[0] || null;

  // ---------- 目前顯示的卡片（依一般模式或新一輪重溫模式決定）----------
  const inReviewRound = !!reviewRound;

  const cards = useMemo(() => {
    const ids = inReviewRound ? reviewRound.queueIds : sessionIds;
    return ids.map((id) => cardMap[id]).filter(Boolean);
  }, [inReviewRound, reviewRound, sessionIds, cardMap]);

  const activeIndex = inReviewRound ? reviewRound.index : index;
  const safeIndex = Math.min(activeIndex, cards.length);
  const card = cards[safeIndex] || null;
  const finished = inReviewRound ? !!reviewRound.completedRecord : cards.length > 0 && safeIndex >= cards.length;

  const currentIdRef = useRef(null);
  currentIdRef.current = card?.id ?? null;
  const indexRef = useRef(safeIndex);
  indexRef.current = safeIndex;
  const prevBaseKey = useRef(null);

  // ---------- 建立／更新一般模式題目清單 ----------
  useEffect(() => {
    const p = progressRef.current;
    let pool = isReview
      ? allCardsRef.current.filter((c) => p[c.id]?.status === 'needs_review')
      : allCardsRef.current.filter((c) => c.topicId === topicId);
    if (!isReview) pool = pool.filter((c) => matchesFilter(c, p[c.id]?.status, filter));
    const ids = pool.map((c) => c.id);

    const baseChanged = prevBaseKey.current !== baseKey;
    prevBaseKey.current = baseKey;

    if (baseChanged) {
      setSessionIds(shuffle ? shuffled(ids) : ids);
      setIndex(0);
      setRevealed(false);
      setRoundStats({ mastered: 0, needs: 0 });
      return;
    }

    // 只是自訂卡片有增減：保留原有次序，新卡加在最後
    const idSet = new Set(ids);
    const kept = sessionRef.current.filter((id) => idSet.has(id));
    const keptSet = new Set(kept);
    const added = ids.filter((id) => !keptSet.has(id));
    const next = [...kept, ...added];
    setSessionIds(next);

    const curId = currentIdRef.current;
    if (curId && next.includes(curId)) {
      setIndex(next.indexOf(curId));
    } else {
      if (!curId && added.length) setIndex(next.indexOf(added[0]));
      else setIndex(Math.min(indexRef.current, next.length));
      setRevealed(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseKey, customKey, isReview, topicId]);

  // ---------- 開始／退出「新一輪重溫模式」----------
  const startReviewRound = useCallback(() => {
    if (isReview || topicCards.length === 0) return;
    const ids = topicCards.map((c) => c.id);
    const queueIds = shuffle ? shuffled(ids) : ids;
    setReviewRound({
      roundNumber: completedCount + 1,
      queueIds,
      index: 0,
      results: {},
      completedRecord: null,
    });
    setRevealed(false);
  }, [isReview, topicCards, shuffle, completedCount]);

  const exitReviewRound = useCallback((nextFilter) => {
    setReviewRound(null);
    setRevealed(false);
    if (nextFilter) {
      setFilter(nextFilter);
      setRound((r) => r + 1);
    }
  }, []);

  // ---------- 動作 ----------
  const reveal = useCallback(() => {
    if (card) setRevealed(true);
  }, [card]);

  const goNext = useCallback(() => {
    if (inReviewRound) {
      if (safeIndex < cards.length - 1) {
        setReviewRound((rr) => (rr ? { ...rr, index: safeIndex + 1 } : null));
        setRevealed(false);
      }
      return;
    }
    if (safeIndex < cards.length) {
      setIndex(safeIndex + 1);
      setRevealed(false);
    }
  }, [inReviewRound, safeIndex, cards.length]);

  const goPrev = useCallback(() => {
    if (safeIndex <= 0) return;
    if (inReviewRound) {
      setReviewRound((rr) => (rr ? { ...rr, index: safeIndex - 1 } : null));
    } else {
      setIndex(safeIndex - 1);
    }
    setRevealed(false);
  }, [inReviewRound, safeIndex]);

  const mark = useCallback(
    (status) => {
      if (!card || !revealed) return;

      if (inReviewRound) {
        // 新一輪重溫模式：更新 user_progress，但跳過情境 A 的自動 initial_mastery
        markCard(card.id, status, { skipAutoCompletion: true });

        const nextResults = { ...reviewRound.results, [card.id]: status };
        const validIds = reviewRound.queueIds.filter((id) => !!cardMap[id]);
        const isLast = safeIndex >= validIds.length - 1;
        const allAnswered = validIds.every((id) => !!nextResults[id]);

        if (isLast && allAnswered) {
          let masteredCount = 0;
          let needsReviewCount = 0;
          validIds.forEach((id) => {
            if (nextResults[id] === 'mastered') masteredCount += 1;
            else needsReviewCount += 1;
          });
          const rec = recordTopicCompletion({
            topicId,
            totalCards: validIds.length,
            masteredCount,
            needsReviewCount,
            completionType: 'full_round',
          });
          setReviewRound((rr) => (rr ? { ...rr, results: nextResults, index: validIds.length, completedRecord: rec } : null));
        } else {
          // 找出下一張未作答的卡片，或順序前進一題
          let nextIdx = safeIndex + 1;
          if (nextIdx >= validIds.length) {
            const firstUnanswered = validIds.findIndex((id) => !nextResults[id]);
            nextIdx = firstUnanswered >= 0 ? firstUnanswered : validIds.length - 1;
          }
          setReviewRound((rr) => (rr ? { ...rr, results: nextResults, index: nextIdx } : null));
        }
        setRevealed(false);
        return;
      }

      markCard(card.id, status);
      setRoundStats((s) =>
        status === 'mastered' ? { ...s, mastered: s.mastered + 1 } : { ...s, needs: s.needs + 1 }
      );
      setIndex(safeIndex + 1);
      setRevealed(false);
    },
    [card, revealed, inReviewRound, markCard, reviewRound, cardMap, safeIndex, recordTopicCompletion, topicId]
  );

  const restartRound = (nextFilter) => {
    if (nextFilter && nextFilter !== filter) setFilter(nextFilter);
    setRound((r) => r + 1);
  };

  // ---------- 鍵盤快捷鍵 ----------
  const keyRef = useRef({});
  keyRef.current = { reveal, mark, revealed, blocked: !!modal || !!confirm || historyOpen };

  useEffect(() => {
    const onKey = (e) => {
      const h = keyRef.current;
      if (h.blocked || document.querySelector('[data-modal-open]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (tag === 'BUTTON') target.blur(); // 避免同時觸發已聚焦按鈕
        h.reveal();
        return;
      }
      if (!h.revealed) return;
      if (e.key === '1' || e.key === 'ArrowLeft') {
        e.preventDefault();
        h.mark('needs_review');
      } else if (e.key === '2' || e.key === 'ArrowRight') {
        e.preventDefault();
        h.mark('mastered');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---------- 自訂卡片 ----------
  const handleSave = (data) => {
    if (modal?.card) updateCustomCard(modal.card.id, data);
    else addCustomCard(data);
    setModal(null);
  };

  const handleConfirm = () => {
    if (confirm?.type === 'reset') {
      resetProgress(topicCards.map((c) => c.id));
      setReviewRound(null);
      setRound((r) => r + 1);
    } else if (confirm?.type === 'delete') {
      deleteCustomCard(confirm.card.id);
    }
    setConfirm(null);
  };

  // ---------- 統計 ----------
  const stats = isReview ? null : topicStats[topicId];
  const isAllMastered = !isReview && stats.total > 0 && stats.mastered === stats.total;
  const canStartReviewRound = !isReview && stats.total > 0 && (isAllMastered || completedCount > 0);

  const filterCounts = useMemo(() => {
    const counts = { all: 0, needs_review: 0, unanswered: 0, custom: 0 };
    topicCards.forEach((c) => {
      const st = progress[c.id]?.status;
      FILTERS.forEach((f) => {
        if (matchesFilter(c, st, f.id)) counts[f.id] += 1;
      });
    });
    return counts;
  }, [topicCards, progress]);

  const defaultTopicForNew = isReview ? card?.topicId || TOPICS[0].id : topicId;
  const openNew = () => setModal({ card: null });

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 sm:py-6">
      {/* ===== 頂部列 ===== */}
      <div className="flex items-center gap-2">
        <button onClick={() => navigate('/')} className="btn-ghost -ml-2 px-2.5 py-2" aria-label="返回主頁">
          <ArrowLeft className="h-5 w-5" />
          <span className="hidden sm:inline">主頁</span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-400">{isReview ? '跨課題重溫' : getSectionLabel(topic.section)}</p>
          <h1 className="truncate text-lg font-bold text-ink-900 sm:text-xl">
            {isReview ? '重溫全部未熟題目' : topic.title}
          </h1>
        </div>
        <button onClick={openNew} className="btn-primary shrink-0 px-3 py-2">
          <Plus className="h-4 w-4" />
          <span className="sm:hidden">新增</span>
          <span className="hidden sm:inline">新增自訂問答卡</span>
        </button>
      </div>

      {/* 進度條 */}
      <div className="mt-3 flex items-center gap-3">
        {isReview ? (
          <>
            <ProgressBar value={Math.min(safeIndex, cards.length)} max={cards.length} tone="ink" className="flex-1" />
            <span className="shrink-0 text-xs tabular-nums text-ink-500">尚餘 {overall.needsReview} 題未熟</span>
          </>
        ) : (
          <>
            <ProgressBar value={stats.mastered} max={stats.total} className="flex-1" />
            <span className="shrink-0 text-xs tabular-nums text-ink-500">
              已掌握 {stats.mastered}/{stats.total}
            </span>
          </>
        )}
      </div>

      {/* 單課題：溫習歷程摘要列 */}
      {!isReview && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-paper-card px-2.5 py-1.5 text-ink-600 ring-1 ring-paper-line transition hover:bg-white hover:text-ink-900"
          >
            <History className="h-3.5 w-3.5 text-bronze-600" />
            <span>
              已重溫 <strong className="text-ink-900">{completedCount}</strong> 次
            </span>
            {latestCompletion && (
              <>
                <span className="text-ink-300">·</span>
                <span className="tabular-nums text-ink-500">最近完成：{formatHKDate(latestCompletion.completedAt)}</span>
              </>
            )}
            <span className="text-bronze-600 underline-offset-2 hover:underline">查看歷程</span>
          </button>

          {canStartReviewRound && !inReviewRound && !isAllMastered && (
            <button
              onClick={startReviewRound}
              className="btn border border-bronze-100 bg-bronze-50 px-3 py-1.5 text-xs font-medium text-bronze-700 hover:bg-bronze-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              再溫一次（開始第 {completedCount + 1} 輪重溫）
            </button>
          )}
        </div>
      )}

      {/* 單課題已 100% 掌握時的鼓勵橫幅 */}
      {isAllMastered && !inReviewRound && (
        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Award className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                你已掌握本課題全部題目！建議定期重溫鞏固記憶
              </p>
              <p className="mt-0.5 text-xs text-emerald-800/80">
                新一輪重溫不會清除原有進度，完成全課全部題目後會記下新的重溫日期。
              </p>
            </div>
          </div>
          <button
            onClick={startReviewRound}
            className="btn shrink-0 bg-emerald-700 px-4 py-2.5 text-sm text-white hover:bg-emerald-800"
          >
            <Sparkles className="h-4 w-4" />
            開始第 {completedCount + 1} 輪重溫
          </button>
        </div>
      )}

      {/* 新一輪重溫進行中狀態列 */}
      {inReviewRound && !finished && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-bronze-100 bg-bronze-50 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-bronze-700">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              第 {reviewRound.roundNumber} 輪重溫進行中：第 {safeIndex + 1} / {cards.length} 題
            </span>
          </div>
          <button onClick={() => exitReviewRound()} className="btn-ghost px-2.5 py-1 text-xs text-ink-600">
            退出重溫
          </button>
        </div>
      )}

      {/* ===== 篩選與控制列（新一輪重溫進行中時收起篩選，保留專注）===== */}
      {!inReviewRound && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {!isReview ? (
            <div className="-mx-4 no-scrollbar overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <div className="inline-flex gap-1 rounded-xl bg-ink-50 p-1" role="tablist" aria-label="狀態篩選">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    role="tab"
                    aria-selected={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      filter === f.id ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700'
                    }`}
                  >
                    {f.label}
                    <span className="ml-1 text-xs tabular-nums text-ink-400">{filterCounts[f.id]}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button
              role="switch"
              aria-checked={shuffle}
              onClick={() => setShuffle((v) => !v)}
              className={`btn px-3 py-1.5 ${
                shuffle
                  ? 'bg-ink-800 text-white hover:bg-ink-700'
                  : 'border border-paper-line bg-paper-card text-ink-600 hover:bg-white'
              }`}
            >
              <Shuffle className="h-4 w-4" />
              隨機出題{shuffle ? '：開' : '：關'}
            </button>
            {!isReview && (
              <button
                onClick={() => setConfirm({ type: 'reset' })}
                className="btn-ghost px-3 py-1.5 text-ink-500"
                disabled={stats.mastered + stats.needsReview === 0}
              >
                <RotateCcw className="h-4 w-4" />
                重置本課題進度
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== 主體 ===== */}
      <div className="mt-5">
        {cards.length === 0 ? (
          <EmptyState
            isReview={isReview}
            topicEmpty={!isReview && topicCards.length === 0}
            filterLabel={FILTERS.find((f) => f.id === filter)?.label}
            onShowAll={() => setFilter('all')}
            onAdd={openNew}
            onHome={() => navigate('/')}
            showAllAvailable={!isReview && filter !== 'all'}
          />
        ) : finished ? (
          inReviewRound ? (
            <ReviewRoundFinished
              topicTitle={topic?.title}
              roundNumber={reviewRound.roundNumber}
              record={reviewRound.completedRecord}
              onReviewNeeds={() => exitReviewRound('needs_review')}
              onAgain={startReviewRound}
              onHome={() => navigate('/')}
            />
          ) : (
            <FinishedState
              isReview={isReview}
              stats={roundStats}
              total={cards.length}
              needsInScope={isReview ? overall.needsReview : stats.needsReview}
              canStartReviewRound={canStartReviewRound}
              nextRoundNumber={completedCount + 1}
              onStartReviewRound={startReviewRound}
              onRestart={() => restartRound()}
              onReviewNeeds={() => restartRound('needs_review')}
              onHome={() => navigate('/')}
              onAdd={openNew}
            />
          )
        ) : (
          <>
            <div className="mb-2 flex items-center justify-between text-xs text-ink-400">
              <span className="tabular-nums">
                第 {safeIndex + 1} / {cards.length} 題
              </span>
              {inReviewRound && (
                <span className="tabular-nums text-bronze-600">
                  本輪已作答 {Object.keys(reviewRound.results).length} / {cards.length} 題
                </span>
              )}
            </div>

            <FlashCard
              key={card.id}
              card={card}
              status={progress[card.id]?.status}
              revealed={revealed}
              onReveal={reveal}
              showTopic={isReview}
              onEdit={() => setModal({ card })}
              onDelete={() => setConfirm({ type: 'delete', card })}
            />

            {/* 自評／揭開按鈕 */}
            <div className="mt-4">
              {revealed ? (
                <div className="grid grid-cols-2 gap-3 animate-reveal">
                  <button
                    onClick={() => mark('needs_review')}
                    className="btn bg-orange-600 py-3.5 text-base text-white hover:bg-orange-700"
                  >
                    <X className="h-5 w-5" />
                    未熟／答錯
                    <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 text-xs sm:inline">1</kbd>
                  </button>
                  <button
                    onClick={() => mark('mastered')}
                    className="btn bg-emerald-600 py-3.5 text-base text-white hover:bg-emerald-700"
                  >
                    <Check className="h-5 w-5" />
                    已掌握
                    <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 text-xs sm:inline">2</kbd>
                  </button>
                </div>
              ) : (
                <button onClick={reveal} className="btn-primary w-full py-3.5 text-base">
                  <Eye className="h-5 w-5" />
                  揭開答案
                  <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 text-xs sm:inline">空白鍵</kbd>
                </button>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between">
              <button onClick={goPrev} disabled={safeIndex === 0} className="btn-ghost px-3 py-2">
                <ChevronLeft className="h-4 w-4" />
                上一題
              </button>
              {inReviewRound ? (
                <button
                  onClick={goNext}
                  disabled={safeIndex >= cards.length - 1}
                  className="btn-ghost px-3 py-2"
                >
                  下一題
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button onClick={goNext} className="btn-ghost px-3 py-2">
                  {safeIndex === cards.length - 1 ? '完成本輪' : '下一題'}
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>

            <p className="mt-4 hidden text-center text-xs text-ink-300 sm:block">
              快捷鍵：空白鍵 揭開答案 · 1 或 ← 未熟 · 2 或 → 已掌握
            </p>
          </>
        )}
      </div>

      <CardModal
        open={!!modal}
        card={modal?.card || null}
        defaultTopicId={defaultTopicForNew}
        onClose={() => setModal(null)}
        onSave={handleSave}
      />

      {!isReview && (
        <CompletionHistoryModal
          open={historyOpen}
          topicId={topicId}
          completions={topicCompletions}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        danger
        title={confirm?.type === 'reset' ? '重置本課題進度？' : '刪除此自訂問答卡？'}
        message={
          confirm?.type === 'reset'
            ? `「${topic?.title}」所有題目的「已掌握／未熟」紀錄將會清除，題目（包括自訂卡片）與過往完成歷史會保留。此操作無法復原。`
            : '刪除後無法復原，該卡的溫習紀錄亦會一併清除。'
        }
        confirmText={confirm?.type === 'reset' ? '確定重置' : '確定刪除'}
        onConfirm={handleConfirm}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

// ============================================================
//  問答卡
// ============================================================
function FlashCard({ card, status, revealed, onReveal, showTopic, onEdit, onDelete }) {
  const isCustom = card.source === 'custom';
  const topic = getTopic(card.topicId);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={revealed}
      aria-label={revealed ? '問答卡（已揭開答案）' : '問答卡，點擊揭開答案'}
      onClick={() => !revealed && onReveal()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !revealed) {
          e.preventDefault();
          onReveal();
        }
      }}
      className={`panel relative min-h-[260px] p-5 animate-pop focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-400 sm:min-h-[300px] sm:p-7 ${
        revealed ? 'cursor-default' : 'cursor-pointer hover:border-ink-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isCustom ? (
            <span className="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-sky-200">
              個人自訂
            </span>
          ) : (
            <span className="rounded-md bg-bronze-50 px-2 py-0.5 text-xs font-medium text-bronze-700 ring-1 ring-bronze-100">
              老師必考
            </span>
          )}
          {showTopic && topic && (
            <span className="rounded-md bg-ink-50 px-2 py-0.5 text-xs text-ink-600">{topic.title}</span>
          )}
          {status === 'mastered' && (
            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">已掌握</span>
          )}
          {status === 'needs_review' && (
            <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs text-orange-700">未熟</span>
          )}
        </div>

        {isCustom && (
          <div className="-mr-2 -mt-1 flex shrink-0 items-center">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              className="btn-ghost p-2"
              aria-label="編輯"
              title="編輯"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="btn-ghost p-2 hover:bg-red-50 hover:text-red-700"
              aria-label="刪除"
              title="刪除"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <p className="mt-4 whitespace-pre-wrap break-words text-lg font-semibold leading-relaxed text-ink-900 sm:text-xl">
        {card.question}
      </p>

      {revealed ? (
        <div className="mt-5 border-t border-dashed border-paper-line pt-5 animate-reveal">
          <p className="mb-2 text-xs font-medium tracking-wider text-bronze-600">參考答案</p>
          <AnswerText text={card.answer} />
        </div>
      ) : (
        <div className="mt-10 flex flex-col items-center gap-2 pb-4 text-center text-sm text-ink-400">
          <Eye className="h-5 w-5" />
          <p>口頭作答後，點擊卡片揭開答案</p>
          <p className="hidden text-xs text-ink-300 sm:block">（或按空白鍵）</p>
        </div>
      )}
    </div>
  );
}

// ============================================================
//  新一輪重溫完成畫面
// ============================================================
function ReviewRoundFinished({ topicTitle, roundNumber, record, onReviewNeeds, onAgain, onHome }) {
  const mastered = record?.masteredCount ?? 0;
  const needs = record?.needsReviewCount ?? 0;
  const total = record?.totalCards ?? mastered + needs;
  const rate = percent(mastered, total);

  return (
    <div className="panel px-6 py-10 text-center animate-pop">
      <PartyPopper className="mx-auto h-11 w-11 text-emerald-600" />
      <h2 className="mt-3 text-xl font-bold text-ink-900">
        恭喜完成！這是你第 {roundNumber} 次完成《{topicTitle}》
      </h2>
      <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-ink-500">
        <Clock className="h-3.5 w-3.5" />
        完成時間（香港）：{formatHKTime(record?.completedAt)}
      </p>

      <div className="mx-auto mt-5 grid max-w-sm grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-paper px-3 py-3">
          <p className="text-2xl font-bold tabular-nums text-ink-900">{rate}%</p>
          <p className="text-xs text-ink-500">本輪掌握率</p>
        </div>
        <div className="rounded-xl bg-emerald-50 px-3 py-3">
          <p className="text-2xl font-bold tabular-nums text-emerald-700">{mastered}</p>
          <p className="text-xs text-emerald-800">已掌握</p>
        </div>
        <div className="rounded-xl bg-orange-50 px-3 py-3">
          <p className="text-2xl font-bold tabular-nums text-orange-600">{needs}</p>
          <p className="text-xs text-orange-800">未熟／答錯</p>
        </div>
      </div>

      <div className="mt-7 flex flex-wrap justify-center gap-2">
        {needs > 0 ? (
          <>
            <button onClick={onReviewNeeds} className="btn bg-orange-600 text-white hover:bg-orange-700">
              <RotateCcw className="h-4 w-4" />
              立即補溫本輪未熟題目（{needs}）
            </button>
            <button onClick={onHome} className="btn-secondary">
              <Home className="h-4 w-4" />
              返回主頁
            </button>
          </>
        ) : (
          <>
            <button onClick={onHome} className="btn-primary">
              <Home className="h-4 w-4" />
              返回主頁
            </button>
            <button onClick={onAgain} className="btn-secondary">
              <Sparkles className="h-4 w-4" />
              再溫多一次
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================
//  空狀態／一般完成狀態
// ============================================================
function EmptyState({ isReview, topicEmpty, filterLabel, onShowAll, onAdd, onHome, showAllAvailable }) {
  if (isReview) {
    return (
      <div className="panel px-6 py-12 text-center">
        <PartyPopper className="mx-auto h-10 w-10 text-emerald-600" />
        <h2 className="mt-3 text-lg font-semibold text-ink-900">太好了！目前沒有未熟題目</h2>
        <p className="mt-1 text-sm text-ink-500">回到主頁揀選課題，繼續溫習新題目吧。</p>
        <button onClick={onHome} className="btn-primary mt-6">
          <Home className="h-4 w-4" />
          返回主頁
        </button>
      </div>
    );
  }
  return (
    <div className="panel px-6 py-12 text-center">
      <Inbox className="mx-auto h-10 w-10 text-ink-300" />
      <h2 className="mt-3 text-lg font-semibold text-ink-900">
        {topicEmpty ? '此課題暫時未有題目' : `沒有符合「${filterLabel}」的題目`}
      </h2>
      <p className="mt-1 text-sm text-ink-500">
        {topicEmpty ? '老師稍後會加入官方題目，你亦可先加入自己的問答卡。' : '試試切換其他篩選，或新增自訂問答卡。'}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {showAllAvailable && !topicEmpty && (
          <button onClick={onShowAll} className="btn-secondary">
            顯示全部題目
          </button>
        )}
        <button onClick={onAdd} className="btn-primary">
          <Plus className="h-4 w-4" />
          新增自訂問答卡
        </button>
      </div>
    </div>
  );
}

function FinishedState({
  isReview,
  stats,
  total,
  needsInScope,
  canStartReviewRound,
  nextRoundNumber,
  onStartReviewRound,
  onRestart,
  onReviewNeeds,
  onHome,
  onAdd,
}) {
  const answered = stats.mastered + stats.needs;
  return (
    <div className="panel px-6 py-10 text-center">
      <PartyPopper className="mx-auto h-10 w-10 text-bronze-600" />
      <h2 className="mt-3 text-xl font-semibold text-ink-900">本輪完成！</h2>
      <p className="mt-1 text-sm text-ink-500">
        本輪共 {total} 題{answered < total ? `，已自評 ${answered} 題` : ''}
      </p>
      <div className="mx-auto mt-5 grid max-w-xs grid-cols-2 gap-3">
        <div className="rounded-xl bg-emerald-50 px-3 py-3">
          <p className="text-2xl font-bold tabular-nums text-emerald-700">{stats.mastered}</p>
          <p className="text-xs text-emerald-800">已掌握</p>
        </div>
        <div className="rounded-xl bg-orange-50 px-3 py-3">
          <p className="text-2xl font-bold tabular-nums text-orange-600">{stats.needs}</p>
          <p className="text-xs text-orange-800">未熟／答錯</p>
        </div>
      </div>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        {needsInScope > 0 && (
          <button onClick={isReview ? onRestart : onReviewNeeds} className="btn bg-orange-600 text-white hover:bg-orange-700">
            <RotateCcw className="h-4 w-4" />
            {isReview ? `再重溫餘下 ${needsInScope} 題未熟` : `只溫未熟題目（${needsInScope}）`}
          </button>
        )}
        {!isReview && canStartReviewRound && (
          <button onClick={onStartReviewRound} className="btn bg-emerald-700 text-white hover:bg-emerald-800">
            <Sparkles className="h-4 w-4" />
            再溫一次（第 {nextRoundNumber} 輪）
          </button>
        )}
        {!isReview && (
          <button onClick={onRestart} className="btn-secondary">
            <RotateCcw className="h-4 w-4" />
            重新開始本輪
          </button>
        )}
        {!isReview && (
          <button onClick={onAdd} className="btn-secondary">
            <Plus className="h-4 w-4" />
            新增自訂問答卡
          </button>
        )}
        <button onClick={onHome} className="btn-ghost">
          <Home className="h-4 w-4" />
          返回主頁
        </button>
      </div>
    </div>
  );
}
