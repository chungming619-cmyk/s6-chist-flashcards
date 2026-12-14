import { useMemo, useState } from 'react';
import { Search, Sparkles, UserRound, Clock, Inbox } from 'lucide-react';
import { SECTIONS, TOPICS, getTopic, getSectionLabel } from '../../data/curriculum';
import AnswerText from '../AnswerText';
import CardModal from '../CardModal';
import { formatHKTime } from '../../lib/teacherUtils';

/**
 * 分頁 4：全班自訂問答卡檢閱 ＋ 一鍵收編至官方題庫
 */
export default function CustomReviewTab({ students, customCards, onAdoptToOfficial }) {
  const [topicFilter, setTopicFilter] = useState('all');
  const [studentFilter, setStudentFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [hideExcluded, setHideExcluded] = useState(true);
  const [adoptTarget, setAdoptTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const studentMap = useMemo(() => Object.fromEntries(students.map((s) => [s.id, s])), [students]);

  // 有建立自訂卡的學生選項
  const studentOptions = useMemo(() => {
    const ids = new Set(customCards.map((c) => c.userId));
    return students
      .filter((s) => ids.has(s.id) && (!hideExcluded || !s.isExcluded))
      .sort((a, b) => a.username.localeCompare(b.username, undefined, { numeric: true }));
  }, [students, customCards, hideExcluded]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customCards
      .filter((c) => {
        const owner = studentMap[c.userId];
        if (hideExcluded && owner?.isExcluded) return false;
        if (topicFilter !== 'all' && c.topicId !== topicFilter) return false;
        if (studentFilter !== 'all' && c.userId !== studentFilter) return false;
        if (q) {
          const uname = (owner?.username || '').toLowerCase();
          if (
            !c.question.toLowerCase().includes(q) &&
            !c.answer.toLowerCase().includes(q) &&
            !uname.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
  }, [customCards, studentMap, hideExcluded, topicFilter, studentFilter, search]);

  const handleConfirmAdopt = async (fields) => {
    setSaving(true);
    try {
      await onAdoptToOfficial([fields]);
      setAdoptTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 篩選列 */}
      <div className="panel space-y-3 p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <select
            aria-label="按課題篩選"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="input py-2 text-sm sm:w-52"
          >
            <option value="all">全部課題</option>
            {SECTIONS.map((sec) => (
              <optgroup key={sec.id} label={sec.fullLabel}>
                {TOPICS.filter((t) => t.section === sec.id).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <select
            aria-label="按學生篩選"
            value={studentFilter}
            onChange={(e) => setStudentFilter(e.target.value)}
            className="input py-2 text-sm sm:w-44"
          >
            <option value="all">全部學生</option>
            {studentOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.username.toUpperCase()}
              </option>
            ))}
          </select>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋問題、答案或學生帳號"
              className="input py-2 pl-9 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
          <span>
            共找到 <strong className="text-ink-800">{filtered.length}</strong> 張學生自訂問答卡
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink-700">
            <input
              type="checkbox"
              checked={hideExcluded}
              onChange={(e) => setHideExcluded(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-ink-800"
            />
            隱藏測試帳號建立的卡片
          </label>
        </div>
      </div>

      {/* 卡片清單 */}
      {filtered.length === 0 ? (
        <div className="panel px-6 py-12 text-center">
          <Inbox className="mx-auto h-9 w-9 text-ink-300" />
          <p className="mt-3 text-sm font-medium text-ink-700">沒有符合篩選條件的學生自訂問答卡</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((card) => {
            const owner = studentMap[card.userId];
            const topic = getTopic(card.topicId);
            return (
              <div key={card.id} className="panel p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 font-semibold uppercase text-sky-800 ring-1 ring-sky-200">
                      <UserRound className="h-3.5 w-3.5" />
                      {owner?.username || '未知學生'}
                    </span>
                    <span className="rounded bg-ink-50 px-2 py-0.5 font-medium text-ink-700">
                      {topic ? `${getSectionLabel(topic.section)} · ${topic.title}` : card.topicId}
                    </span>
                    <span className="inline-flex items-center gap-1 text-ink-400">
                      <Clock className="h-3.5 w-3.5" />
                      {formatHKTime(card.updatedAt || card.createdAt)}
                    </span>
                  </div>

                  <button
                    onClick={() => setAdoptTarget(card)}
                    className="btn border border-bronze-100 bg-bronze-50 px-3 py-1.5 text-xs font-medium text-bronze-700 hover:bg-bronze-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    收編至官方題庫
                  </button>
                </div>

                <p className="mt-3 whitespace-pre-wrap text-base font-semibold leading-relaxed text-ink-900">
                  {card.question}
                </p>

                <div className="mt-3 border-t border-dashed border-paper-line pt-3">
                  <AnswerText text={card.answer} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 收編至官方題庫（預填學生題目與答案，供老師潤飾後新增） */}
      <CardModal
        open={!!adoptTarget}
        card={null}
        initial={
          adoptTarget
            ? {
                topicId: adoptTarget.topicId,
                question: adoptTarget.question,
                answer: adoptTarget.answer,
              }
            : null
        }
        title="收編至官方題庫（可先潤飾內容）"
        submitText={saving ? '發佈中…' : '新增至官方題庫'}
        busy={saving}
        onClose={() => !saving && setAdoptTarget(null)}
        onSave={handleConfirmAdopt}
      />
    </div>
  );
}
