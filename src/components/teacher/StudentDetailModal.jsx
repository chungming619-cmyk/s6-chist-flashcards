import { useMemo } from 'react';
import { AlertCircle, Award, BookOpen, Clock, UserRound } from 'lucide-react';
import Modal from '../Modal';
import AnswerText from '../AnswerText';
import { TOPICS, getTopic, getSectionLabel } from '../../data/curriculum';
import { formatHKDate, formatHKTime } from '../../lib/teacherUtils';

/**
 * 學生個別詳情彈窗：展示該生的「未熟官方題目清單」及「個人自訂問答卡（按課題分組）」
 */
export default function StudentDetailModal({ open, student, officialCards, progressRows, customCards, topicCompletions = [], onClose }) {
  const { needsReviewCards, customByTopic, completionsByTopic, totalStudentCompletions } = useMemo(() => {
    if (!student) return { needsReviewCards: [], customByTopic: [], completionsByTopic: [], totalStudentCompletions: 0 };

    const officialMap = Object.fromEntries(officialCards.map((c) => [c.id, c]));
    const needs = progressRows
      .filter((p) => p.userId === student.id && p.status === 'needs_review' && officialMap[p.cardId])
      .map((p) => ({
        card: officialMap[p.cardId],
        reviewCount: p.reviewCount,
        lastReviewedAt: p.lastReviewedAt,
      }))
      .sort((a, b) => String(b.lastReviewedAt || '').localeCompare(String(a.lastReviewedAt || '')));

    const myCustom = customCards.filter((c) => c.userId === student.id);
    const grouped = new Map();
    myCustom.forEach((c) => {
      if (!grouped.has(c.topicId)) grouped.set(c.topicId, []);
      grouped.get(c.topicId).push(c);
    });

    const orderedGroups = TOPICS.filter((t) => grouped.has(t.id)).map((t) => ({
      topic: t,
      cards: grouped.get(t.id),
    }));

    const myComps = topicCompletions
      .filter((tc) => tc.userId === student.id)
      .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
    const compMap = new Map();
    myComps.forEach((tc) => {
      if (!compMap.has(tc.topicId)) compMap.set(tc.topicId, []);
      compMap.get(tc.topicId).push(tc);
    });
    const orderedComps = TOPICS.filter((t) => compMap.has(t.id)).map((t) => ({
      topic: t,
      records: compMap.get(t.id),
    }));

    return {
      needsReviewCards: needs,
      customByTopic: orderedGroups,
      completionsByTopic: orderedComps,
      totalStudentCompletions: myComps.length,
    };
  }, [student, officialCards, progressRows, customCards, topicCompletions]);

  if (!student) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={`學生詳情：${student.username.toUpperCase()}`}
      footer={
        <button className="btn-secondary" onClick={onClose}>
          關閉
        </button>
      }
    >
      <div className="space-y-6">
        {/* 基本摘要 */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl bg-paper p-3">
            <p className="flex items-center gap-1 text-xs text-ink-400">
              <UserRound className="h-3.5 w-3.5" /> 帳號
            </p>
            <p className="mt-1 font-semibold uppercase text-ink-900">
              {student.username}
              {student.isExcluded && (
                <span className="ml-1.5 rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-normal text-ink-600">
                  測試帳號
                </span>
              )}
            </p>
          </div>
          <div className="rounded-xl bg-paper p-3">
            <p className="text-xs text-ink-400">官方題已掌握</p>
            <p className="mt-1 font-semibold tabular-nums text-emerald-700">
              {student.mastered} / {student.totalOfficial}（{student.pct}%）
            </p>
          </div>
          <div className="rounded-xl bg-paper p-3">
            <p className="text-xs text-ink-400">未熟題數</p>
            <p className="mt-1 font-semibold tabular-nums text-orange-600">{student.needsReview} 題</p>
          </div>
          <div className="rounded-xl bg-paper p-3">
            <p className="flex items-center gap-1 text-xs text-ink-400">
              <Clock className="h-3.5 w-3.5" /> 最後活躍
            </p>
            <p className="mt-1 text-xs font-medium text-ink-700">{formatHKTime(student.lastActiveIso)}</p>
          </div>
        </div>

        {/* 課題完成與重溫紀錄 */}
        <section>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
            <Award className="h-4 w-4 text-bronze-600" />
            課題完成與重溫紀錄（累計 {totalStudentCompletions} 輪）
          </h3>
          {completionsByTopic.length === 0 ? (
            <p className="mt-2 rounded-xl border border-paper-line bg-paper/60 px-4 py-3 text-sm text-ink-500">
              此同學暫未有課題完成紀錄。
            </p>
          ) : (
            <div className="mt-2.5 space-y-2">
              {completionsByTopic.map(({ topic, records }) => (
                <div key={topic.id} className="rounded-xl border border-paper-line bg-white p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink-900">
                      {getSectionLabel(topic.section)} · {topic.title}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                      共完成 {records.length} 次
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {records.map((r, i) => (
                      <span
                        key={r.id}
                        className="rounded-lg bg-paper px-2.5 py-1 text-xs tabular-nums text-ink-600"
                        title={formatHKTime(r.completedAt)}
                      >
                        第 {records.length - i} 次：{formatHKDate(r.completedAt)}（{r.masteredCount}/{r.totalCards}）
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 未熟官方題目清單 */}
        <section>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
            <AlertCircle className="h-4 w-4 text-orange-600" />
            未熟官方題目（{needsReviewCards.length} 題）
          </h3>
          {needsReviewCards.length === 0 ? (
            <p className="mt-2 rounded-xl border border-paper-line bg-paper/60 px-4 py-3 text-sm text-ink-500">
              目前沒有標記為「未熟／答錯」的官方題目。
            </p>
          ) : (
            <div className="mt-2.5 space-y-2">
              {needsReviewCards.map(({ card, reviewCount, lastReviewedAt }) => {
                const t = getTopic(card.topicId);
                return (
                  <div key={card.id} className="rounded-xl border border-orange-100 bg-orange-50/40 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-ink-700 ring-1 ring-paper-line">
                        {t ? `${getSectionLabel(t.section)} · ${t.title}` : card.topicId}
                      </span>
                      <span>
                        重溫 {reviewCount} 次 · {formatHKTime(lastReviewedAt)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium leading-relaxed text-ink-900">{card.question}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 個人自訂問答卡（按課題分組） */}
        <section>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
            <BookOpen className="h-4 w-4 text-sky-700" />
            個人自訂問答卡（{student.customCount} 張）
          </h3>
          {customByTopic.length === 0 ? (
            <p className="mt-2 rounded-xl border border-paper-line bg-paper/60 px-4 py-3 text-sm text-ink-500">
              此同學暫未建立個人自訂問答卡。
            </p>
          ) : (
            <div className="mt-2.5 space-y-4">
              {customByTopic.map(({ topic, cards }) => (
                <div key={topic.id} className="space-y-2">
                  <p className="text-xs font-semibold text-ink-500">
                    {getSectionLabel(topic.section)} · {topic.title}（{cards.length}）
                  </p>
                  {cards.map((c) => (
                    <div key={c.id} className="rounded-xl border border-paper-line bg-white p-3.5">
                      <p className="text-sm font-semibold text-ink-900">{c.question}</p>
                      <div className="mt-2 border-t border-dashed border-paper-line pt-2">
                        <AnswerText text={c.answer} />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
