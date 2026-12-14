import { useState } from 'react';
import {
  RotateCcw,
  CheckCircle2,
  CircleDashed,
  AlertCircle,
  ChevronRight,
  BookOpen,
  CalendarDays,
  Award,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { SECTIONS, TOPICS, getSectionLabel } from '../data/curriculum';
import ProgressBar, { percent } from '../components/ProgressBar';
import CompletionHistoryModal from '../components/CompletionHistoryModal';
import { formatHKDate, daysSince } from '../lib/teacherUtils';

const FILTER_KEY = 's6hist_dashboard_section';
const TABS = [{ id: 'all', label: '全部' }, ...SECTIONS.map((s) => ({ id: s.id, label: s.label }))];

export default function Dashboard({ navigate }) {
  const { user } = useAuth();
  const { overall, topicStats, progress, topicCompletions, completionsByTopic } = useData();
  const [section, setSection] = useState(() => {
    const saved = sessionStorage.getItem(FILTER_KEY);
    return TABS.some((t) => t.id === saved) ? saved : 'all';
  });
  const [historyOpen, setHistoryOpen] = useState(false);

  const changeSection = (id) => {
    setSection(id);
    sessionStorage.setItem(FILTER_KEY, id);
  };

  const topics = section === 'all' ? TOPICS : TOPICS.filter((t) => t.section === section);
  const isFirstVisit = Object.keys(progress).length === 0;
  const pct = percent(overall.mastered, overall.total);
  const totalRounds = topicCompletions.length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 sm:py-8">
      {/* ===== 進度總覽 ===== */}
      <section className="panel overflow-hidden">
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-ink-500">
                你好，<span className="font-medium uppercase text-ink-700">{user?.username}</span>
                {isFirstVisit ? '！揀選下面任何一個課題開始溫習吧。' : '，繼續加油！'}
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-4xl font-bold tabular-nums text-ink-900">{overall.mastered}</span>
                <span className="text-lg text-ink-400">/ {overall.total} 題已掌握</span>
              </div>
            </div>
            <span className="text-2xl font-semibold tabular-nums text-emerald-700">{pct}%</span>
          </div>

          <ProgressBar value={overall.mastered} max={overall.total} size="lg" className="mt-4" />

          <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <Stat icon={CheckCircle2} label="已掌握" value={overall.mastered} tone="text-emerald-700" />
            <Stat icon={AlertCircle} label="未熟／答錯" value={overall.needsReview} tone="text-orange-600" />
            <Stat icon={CircleDashed} label="未作答" value={overall.unanswered} tone="text-ink-500" />
            <Stat icon={Award} label="累計完成輪次" value={totalRounds} tone="text-bronze-700" />
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-paper-line bg-paper/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              onClick={() => navigate('/review')}
              disabled={overall.needsReview === 0}
              className="btn w-full bg-orange-600 py-3 text-base text-white hover:bg-orange-700 disabled:bg-ink-200 disabled:text-ink-500 sm:w-auto"
            >
              <RotateCcw className="h-5 w-5" />
              {overall.needsReview > 0
                ? `重溫全部未熟題目（${overall.needsReview} 題）`
                : '暫時沒有未熟題目'}
            </button>
            <button
              onClick={() => setHistoryOpen(true)}
              className="btn-secondary w-full py-3 text-sm sm:w-auto"
            >
              <CalendarDays className="h-4 w-4 text-bronze-600" />
              溫習日曆／完成紀錄
            </button>
          </div>
          {overall.needsReview > 0 && (
            <p className="text-xs text-ink-400">跨課題集中溫習所有標記為「未熟／答錯」的卡片。</p>
          )}
        </div>
      </section>

      {/* ===== 分部篩選 ===== */}
      <div className="mt-7 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-900">
          <BookOpen className="h-5 w-5 text-bronze-600" />
          課題
        </h2>
      </div>
      <div className="-mx-4 mt-3 no-scrollbar overflow-x-auto px-4">
        <div className="inline-flex gap-1 rounded-xl bg-ink-50 p-1" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={section === t.id}
              onClick={() => changeSection(t.id)}
              className={`whitespace-nowrap rounded-lg px-4 py-1.5 text-sm font-medium transition ${
                section === t.id ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ===== 課題網格 ===== */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {topics.map((topic) => {
          const s = topicStats[topic.id];
          const tPct = percent(s.mastered, s.total);
          const indexInSection = TOPICS.filter((t) => t.section === topic.section).indexOf(topic) + 1;
          const recs = completionsByTopic[topic.id] || [];
          const count = recs.length;
          const latest = recs[0] || null;
          const isAllMastered = s.total > 0 && s.mastered === s.total;
          const gapDays = latest ? daysSince(latest.completedAt) : null;
          const suggestReview = isAllMastered && gapDays !== null && gapDays > 14;

          return (
            <button
              key={topic.id}
              onClick={() => navigate(`/topic/${topic.id}`)}
              className="panel group flex flex-col p-4 text-left transition hover:-translate-y-0.5 hover:border-ink-200 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-ink-400">
                    {getSectionLabel(topic.section)} · {indexInSection}
                  </p>
                  <h3 className="mt-0.5 truncate text-base font-semibold text-ink-900">{topic.title}</h3>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {count > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        count >= 3
                          ? 'bg-emerald-100 text-emerald-800'
                          : count >= 2
                          ? 'bg-bronze-100 text-bronze-700'
                          : 'bg-ink-50 text-ink-600'
                      }`}
                    >
                      已溫 {count} 次
                    </span>
                  )}
                  {s.needsReview > 0 ? (
                    <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-700">
                      {s.needsReview} 題待溫
                    </span>
                  ) : (
                    <ChevronRight className="h-5 w-5 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-ink-500" />
                  )}
                </div>
              </div>

              <p className="mt-2 text-xs text-ink-500">
                共 {s.total} 題
                <span className="text-ink-300">（官方 {s.official} · 自訂 {s.custom}）</span>
              </p>

              <div className="mt-3 flex items-center gap-2">
                <ProgressBar value={s.mastered} max={s.total} size="sm" className="flex-1" />
                <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-ink-500">
                  {s.mastered}/{s.total} · {tPct}%
                </span>
              </div>

              {latest && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-paper-line/80 pt-2 text-[11px] text-ink-400">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3" />
                    最近完成：{formatHKDate(latest.completedAt)}
                  </span>
                  {suggestReview && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                      已隔 {gapDays} 日・建議重溫
                    </span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      <CompletionHistoryModal
        open={historyOpen}
        completions={topicCompletions}
        onClose={() => setHistoryOpen(false)}
        onSelectTopic={(tid) => navigate(`/topic/${tid}`)}
      />
    </div>
  );
}

function Stat({ icon: Icon, label, value, tone }) {
  return (
    <div className="rounded-xl bg-paper px-2 py-2.5">
      <div className={`flex items-center justify-center gap-1 text-lg font-semibold tabular-nums ${tone}`}>
        <Icon className="h-4 w-4" />
        {value}
      </div>
      <p className="mt-0.5 text-xs text-ink-500">{label}</p>
    </div>
  );
}
