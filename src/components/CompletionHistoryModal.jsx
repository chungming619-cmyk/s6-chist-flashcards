import { useMemo, useState } from 'react';
import { CalendarDays, Award, BookOpen, CheckCircle2, RotateCcw } from 'lucide-react';
import Modal from './Modal';
import { SECTIONS, TOPICS, getTopic, getSectionLabel } from '../data/curriculum';
import { formatHKDate, formatHKTime } from '../lib/teacherUtils';

function formatResultText(rec) {
  if (rec.needsReviewCount === 0) {
    return `全數掌握（${rec.masteredCount}/${rec.totalCards}）`;
  }
  return `重溫完成（${rec.masteredCount}/${rec.totalCards} 掌握，${rec.needsReviewCount} 題未熟）`;
}

/**
 * 溫習完成紀錄彈窗
 * - 傳入 topicId：顯示「本課題溫習歷程」（按時間倒序，顯示第 N 次、香港時間與當次結果）
 * - 不傳 topicId：顯示「全站溫習日曆／完成紀錄」（可切換「按日期倒序」與「按課題檢視」）
 */
export default function CompletionHistoryModal({ open, topicId = null, completions = [], onClose, onSelectTopic }) {
  const [view, setView] = useState('date'); // 'date' | 'topic'
  const singleTopic = topicId ? getTopic(topicId) : null;

  // 單一課題清單（倒序，最舊為第 1 次）
  const singleTopicList = useMemo(() => {
    if (!topicId) return [];
    const list = completions
      .filter((r) => r.topicId === topicId)
      .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
    return list.map((r, idx) => ({ ...r, seq: list.length - idx }));
  }, [topicId, completions]);

  // 全站按日期倒序（為每個課題計算「第幾次」）
  const allByDate = useMemo(() => {
    if (topicId) return [];
    const asc = [...completions].sort((a, b) => String(a.completedAt || '').localeCompare(String(b.completedAt || '')));
    const counter = {};
    const withSeq = asc.map((r) => {
      counter[r.topicId] = (counter[r.topicId] || 0) + 1;
      return { ...r, seq: counter[r.topicId] };
    });
    return withSeq.reverse();
  }, [topicId, completions]);

  // 全站按課題分組
  const allByTopic = useMemo(() => {
    if (topicId) return [];
    const map = {};
    completions.forEach((r) => {
      if (!map[r.topicId]) map[r.topicId] = [];
      map[r.topicId].push(r);
    });
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))
    );
    return SECTIONS.map((sec) => ({
      section: sec,
      topics: TOPICS.filter((t) => t.section === sec.id && map[t.id]?.length > 0).map((t) => ({
        topic: t,
        records: map[t.id],
      })),
    })).filter((g) => g.topics.length > 0);
  }, [topicId, completions]);

  const title = singleTopic ? `《${singleTopic.title}》溫習歷程` : '溫習日曆／完成紀錄';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={title}
      footer={
        <button className="btn-secondary" onClick={onClose}>
          關閉
        </button>
      }
    >
      {singleTopic ? (
        singleTopicList.length === 0 ? (
          <div className="py-10 text-center text-sm text-ink-500">
            暫時未有此課題的完成紀錄。完成全部題目或走完一輪重溫後，系統會自動記下日期。
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-ink-500">
              累計完成 <strong className="text-ink-800">{singleTopicList.length}</strong> 次（時間為香港時間）：
            </p>
            {singleTopicList.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paper-line bg-white px-4 py-3"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 items-center rounded-lg bg-bronze-50 px-2.5 text-xs font-semibold text-bronze-700 ring-1 ring-bronze-100">
                    第 {rec.seq} 次
                  </span>
                  <div>
                    <p className="text-sm font-medium text-ink-900">{formatResultText(rec)}</p>
                    <p className="mt-0.5 text-xs text-ink-400">
                      {rec.completionType === 'initial_mastery' ? '達至全課題掌握' : '全題重溫輪次'}
                    </p>
                  </div>
                </div>
                <span className="text-xs tabular-nums text-ink-500">{formatHKTime(rec.completedAt)}</span>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex gap-1 rounded-xl bg-ink-50 p-1" role="tablist">
              {[
                ['date', '按日期倒序'],
                ['topic', '按課題檢視'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={view === id}
                  onClick={() => setView(id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    view === id ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-xs text-ink-400">累計 {completions.length} 輪完成紀錄</span>
          </div>

          {completions.length === 0 ? (
            <div className="rounded-xl border border-paper-line bg-paper/60 px-6 py-10 text-center">
              <CalendarDays className="mx-auto h-9 w-9 text-ink-300" />
              <p className="mt-3 text-sm font-medium text-ink-700">暫時未有課題完成紀錄</p>
              <p className="mt-1 text-xs text-ink-500">
                當你掌握某一課題全部題目，或完成一整輪「再溫一次」後，紀錄就會出現在這裡。
              </p>
            </div>
          ) : view === 'date' ? (
            <div className="space-y-2">
              {allByDate.map((rec) => {
                const t = getTopic(rec.topicId);
                return (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paper-line bg-white px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {t && (
                          <button
                            onClick={() => {
                              onClose();
                              onSelectTopic?.(t.id);
                            }}
                            className="text-sm font-semibold text-ink-900 hover:text-bronze-700 hover:underline"
                          >
                            {t.title}
                          </button>
                        )}
                        <span className="rounded bg-ink-50 px-1.5 py-0.5 text-[11px] text-ink-500">
                          {t ? getSectionLabel(t.section) : rec.topicId}
                        </span>
                        <span className="rounded bg-bronze-50 px-1.5 py-0.5 text-[11px] font-medium text-bronze-700">
                          第 {rec.seq} 次
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-500">
                        {rec.needsReviewCount === 0 ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5 text-orange-600" />
                        )}
                        {formatResultText(rec)}
                      </p>
                    </div>
                    <span className="text-xs tabular-nums text-ink-400">{formatHKTime(rec.completedAt)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {allByTopic.map(({ section, topics }) => (
                <div key={section.id} className="space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-500">
                    <BookOpen className="h-3.5 w-3.5" />
                    {section.fullLabel}
                  </p>
                  {topics.map(({ topic, records }) => (
                    <div key={topic.id} className="rounded-xl border border-paper-line bg-white p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          onClick={() => {
                            onClose();
                            onSelectTopic?.(topic.id);
                          }}
                          className="text-sm font-semibold text-ink-900 hover:text-bronze-700 hover:underline"
                        >
                          {topic.title}
                        </button>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          <Award className="h-3.5 w-3.5" />
                          已溫 {records.length} 次
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {records.map((r, i) => (
                          <span
                            key={r.id}
                            className="rounded-lg bg-paper px-2 py-1 text-xs tabular-nums text-ink-600"
                            title={`${formatHKTime(r.completedAt)} · ${formatResultText(r)}`}
                          >
                            第 {records.length - i} 次：{formatHKDate(r.completedAt)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
