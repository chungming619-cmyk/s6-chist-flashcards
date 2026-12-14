import { useMemo, useState } from 'react';
import { Flame, ChevronDown, ChevronUp, BookOpen } from 'lucide-react';
import { SECTIONS, TOPICS, getTopic, getSectionLabel } from '../../data/curriculum';
import ProgressBar, { percent } from '../ProgressBar';

/**
 * 分頁 2：難題排行與課題診斷（自動排除測試帳號）
 */
export default function DifficultyTab({ students, progressRows, officialCards }) {
  const [expandedId, setExpandedId] = useState(null);

  const activeStudents = useMemo(() => students.filter((s) => !s.isExcluded), [students]);
  const activeStudentMap = useMemo(() => Object.fromEntries(activeStudents.map((s) => [s.id, s])), [activeStudents]);
  const activeCount = activeStudents.length;

  // 全班未熟難題排行
  const hardCards = useMemo(() => {
    const needsByCard = new Map();
    const attemptedByCard = new Map();

    progressRows.forEach((p) => {
      if (!activeStudentMap[p.userId]) return;
      if (!attemptedByCard.has(p.cardId)) attemptedByCard.set(p.cardId, new Set());
      attemptedByCard.get(p.cardId).add(p.userId);
      if (p.status === 'needs_review') {
        if (!needsByCard.has(p.cardId)) needsByCard.set(p.cardId, []);
        needsByCard.get(p.cardId).push(activeStudentMap[p.userId]);
      }
    });

    return officialCards
      .map((card) => {
        const list = (needsByCard.get(card.id) || []).sort((a, b) =>
          a.username.localeCompare(b.username, undefined, { numeric: true })
        );
        const attempted = attemptedByCard.get(card.id)?.size || 0;
        return {
          card,
          needsStudents: list,
          needsCount: list.length,
          classPct: percent(list.length, activeCount),
          attempted,
        };
      })
      .filter((x) => x.needsCount > 0)
      .sort((a, b) => b.needsCount - a.needsCount || a.card.topicId.localeCompare(b.card.topicId));
  }, [officialCards, progressRows, activeStudentMap, activeCount]);

  // 22 個課題掌握概況
  const topicDiagnostics = useMemo(() => {
    const cardsByTopic = new Map();
    officialCards.forEach((c) => {
      if (!cardsByTopic.has(c.topicId)) cardsByTopic.set(c.topicId, []);
      cardsByTopic.get(c.topicId).push(c);
    });

    // 預先統計每張卡的 mastered / needs_review 人數
    const masteredCount = new Map();
    const needsCount = new Map();
    progressRows.forEach((p) => {
      if (!activeStudentMap[p.userId]) return;
      if (p.status === 'mastered') masteredCount.set(p.cardId, (masteredCount.get(p.cardId) || 0) + 1);
      else if (p.status === 'needs_review') needsCount.set(p.cardId, (needsCount.get(p.cardId) || 0) + 1);
    });

    return TOPICS.map((topic) => {
      const cards = cardsByTopic.get(topic.id) || [];
      const totalPairs = cards.length * activeCount;
      let totalMastered = 0;
      let totalNeeds = 0;
      let hotspot = null;

      cards.forEach((c) => {
        const m = masteredCount.get(c.id) || 0;
        const n = needsCount.get(c.id) || 0;
        totalMastered += m;
        totalNeeds += n;
        if (n > 0 && (!hotspot || n > hotspot.count)) {
          hotspot = { card: c, count: n };
        }
      });

      return {
        topic,
        cardCount: cards.length,
        avgPct: percent(totalMastered, totalPairs),
        totalNeeds,
        hotspot,
      };
    });
  }, [officialCards, progressRows, activeStudentMap, activeCount]);

  return (
    <div className="space-y-7">
      {/* 全班未熟難題排行 */}
      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-900">
            <Flame className="h-5 w-5 text-orange-600" />
            全班未熟難題排行
          </h2>
          <p className="text-xs text-ink-400">
            統計對象：{activeCount} 位正式學生（已自動排除測試帳號） · 點擊題目可展開未熟同學名單
          </p>
        </div>

        {hardCards.length === 0 ? (
          <div className="panel mt-3 px-6 py-10 text-center text-sm text-ink-500">
            目前未有學生標記任何官方題目為「未熟／答錯」。
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {hardCards.map((item, idx) => {
              const t = getTopic(item.card.topicId);
              const isOpen = expandedId === item.card.id;
              return (
                <div key={item.card.id} className="panel overflow-hidden">
                  <button
                    onClick={() => setExpandedId(isOpen ? null : item.card.id)}
                    className="flex w-full items-start gap-3 p-4 text-left transition hover:bg-paper/60"
                    aria-expanded={isOpen}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-xs font-bold tabular-nums text-orange-700">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                        <span className="rounded bg-ink-50 px-2 py-0.5 font-medium text-ink-700">
                          {t ? `${getSectionLabel(t.section)} · ${t.title}` : item.card.topicId}
                        </span>
                        <span className="font-semibold text-orange-700">
                          {item.needsCount} 人未熟（佔全班 {item.classPct}%）
                        </span>
                        <span className="text-ink-300">已作答 {item.attempted} 人</span>
                      </div>
                      <p className="mt-1.5 text-sm font-medium leading-relaxed text-ink-900">{item.card.question}</p>
                    </div>
                    <span className="mt-1 shrink-0 text-ink-400">
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t border-paper-line bg-paper/50 px-4 py-3">
                      <p className="text-xs font-medium text-ink-500">標記為「未熟／答錯」的同學：</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.needsStudents.map((s) => (
                          <span
                            key={s.id}
                            className="rounded-full bg-white px-2.5 py-1 text-xs font-medium uppercase text-orange-800 ring-1 ring-orange-200"
                          >
                            {s.username}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 22 個課題掌握概況 */}
      <section>
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink-900">
          <BookOpen className="h-5 w-5 text-bronze-600" />
          22 個課題掌握概況
        </h2>

        <div className="mt-3 space-y-5">
          {SECTIONS.map((sec) => {
            const rows = topicDiagnostics.filter((d) => d.topic.section === sec.id);
            return (
              <div key={sec.id} className="panel overflow-hidden">
                <div className="border-b border-paper-line bg-paper/70 px-4 py-2.5 text-xs font-semibold text-ink-700">
                  {sec.fullLabel}
                </div>
                <div className="divide-y divide-paper-line">
                  {rows.map(({ topic, cardCount, avgPct, totalNeeds, hotspot }) => (
                    <div key={topic.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                      <div className="min-w-0 sm:w-44 shrink-0">
                        <p className="font-medium text-ink-900">{topic.title}</p>
                        <p className="text-xs text-ink-400">官方題 {cardCount} 題</p>
                      </div>

                      <div className="flex items-center gap-2.5 sm:w-48 shrink-0">
                        <ProgressBar value={avgPct} max={100} size="sm" className="flex-1" />
                        <span className="w-12 text-right text-xs font-medium tabular-nums text-ink-700">
                          {avgPct}%
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 text-xs text-ink-500">
                        {hotspot ? (
                          <p className="truncate">
                            <span className="mr-1.5 rounded bg-orange-100 px-1.5 py-0.5 font-medium text-orange-700">
                              未熟熱點 · {hotspot.count} 人
                            </span>
                            {hotspot.card.question}
                          </p>
                        ) : (
                          <span className="text-ink-300">{totalNeeds === 0 ? '暫無未熟熱點' : ''}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
