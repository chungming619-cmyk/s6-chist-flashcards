import { useMemo, useState } from 'react';
import {
  Users,
  Activity,
  Award,
  Layers,
  Search,
  Download,
  ArrowUpDown,
  FlaskConical,
  Undo2,
  Eye,
} from 'lucide-react';
import { SECTIONS, TOPICS, getTopic } from '../../data/curriculum';
import ProgressBar, { percent } from '../ProgressBar';
import {
  downloadCSV,
  formatHKDate,
  formatHKTime,
  getLastActiveMs,
  isActiveWithin7Days,
  isInactiveOver7Days,
} from '../../lib/teacherUtils';
import StudentDetailModal from './StudentDetailModal';

const STATUS_FILTERS = [
  { id: 'all', label: '全部學生' },
  { id: 'inactive7', label: '超過 7 日未活躍' },
  { id: 'zero', label: '零進度（未開始溫習）' },
  { id: 'needs_review', label: '仍有未熟題目' },
];

export default function OverviewTab({ students, progressRows, customCards, officialCards, topicCompletions = [], onToggleExcluded }) {
  const [topicFilter, setTopicFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showExcluded, setShowExcluded] = useState(false);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('username'); // 'username' | 'pct' | 'needsReview' | 'completions' | 'lastActive'
  const [sortDir, setSortDir] = useState('asc');
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  // 按指定課題篩選後的官方題目集合
  const scopedOfficial = useMemo(
    () => (topicFilter === 'all' ? officialCards : officialCards.filter((c) => c.topicId === topicFilter)),
    [officialCards, topicFilter]
  );
  const scopedOfficialIds = useMemo(() => new Set(scopedOfficial.map((c) => c.id)), [scopedOfficial]);
  const allOfficialIds = useMemo(() => new Set(officialCards.map((c) => c.id)), [officialCards]);

  // 計算每位學生的統計數據
  const enrichedStudents = useMemo(() => {
    const progressByUser = new Map();
    progressRows.forEach((p) => {
      if (!progressByUser.has(p.userId)) progressByUser.set(p.userId, []);
      progressByUser.get(p.userId).push(p);
    });

    const customCountByUser = new Map();
    customCards.forEach((c) => {
      customCountByUser.set(c.userId, (customCountByUser.get(c.userId) || 0) + 1);
    });

    const completionsByUser = new Map();
    topicCompletions.forEach((tc) => {
      if (topicFilter !== 'all' && tc.topicId !== topicFilter) return;
      if (!completionsByUser.has(tc.userId)) completionsByUser.set(tc.userId, []);
      completionsByUser.get(tc.userId).push(tc);
    });
    completionsByUser.forEach((arr) =>
      arr.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))
    );

    const totalOfficial = scopedOfficial.length;
    const nowMs = Date.now();

    return students.map((s) => {
      const myProg = progressByUser.get(s.id) || [];

      let mastered = 0;
      let needsReview = 0;
      let totalMasteredAll = 0;
      let lastReviewedAt = null;

      myProg.forEach((p) => {
        if (p.lastReviewedAt && (!lastReviewedAt || p.lastReviewedAt > lastReviewedAt)) {
          lastReviewedAt = p.lastReviewedAt;
        }
        if (allOfficialIds.has(p.cardId) && p.status === 'mastered') {
          totalMasteredAll += 1;
        }
        if (scopedOfficialIds.has(p.cardId)) {
          if (p.status === 'mastered') mastered += 1;
          else if (p.status === 'needs_review') needsReview += 1;
        }
      });

      const lastActiveMs = getLastActiveMs(lastReviewedAt, s.lastSignInAt);
      const lastActiveIso = lastActiveMs ? new Date(lastActiveMs).toISOString() : null;
      const pct = percent(mastered, totalOfficial);
      const myCompletions = completionsByUser.get(s.id) || [];

      return {
        ...s,
        mastered,
        totalOfficial,
        totalMasteredAll,
        needsReview,
        pct,
        customCount: customCountByUser.get(s.id) || 0,
        completionCount: myCompletions.length,
        latestCompletedAt: myCompletions[0]?.completedAt || null,
        lastReviewedAt,
        lastActiveMs: lastActiveMs || 0,
        lastActiveIso,
        active7: isActiveWithin7Days(lastReviewedAt, s.lastSignInAt, nowMs),
        inactive7: isInactiveOver7Days(lastReviewedAt, s.lastSignInAt, nowMs),
        zeroProgress: mastered + needsReview === 0,
      };
    });
  }, [students, progressRows, customCards, topicCompletions, topicFilter, scopedOfficial.length, scopedOfficialIds, allOfficialIds]);

  // 頂部總覽統計（自動排除測試帳號）
  const summary = useMemo(() => {
    const active = enrichedStudents.filter((s) => !s.isExcluded);
    const activeCount = active.length;
    const active7Count = active.filter((s) => s.active7).length;
    const avgMastered =
      activeCount > 0 ? (active.reduce((sum, s) => sum + s.mastered, 0) / activeCount).toFixed(1) : '0.0';
    const excludedIds = new Set(enrichedStudents.filter((s) => s.isExcluded).map((s) => s.id));
    const totalCustom = customCards.filter((c) => !excludedIds.has(c.userId)).length;
    const excludedCount = excludedIds.size;
    return { activeCount, active7Count, avgMastered, totalCustom, excludedCount };
  }, [enrichedStudents, customCards]);

  // 篩選與排序後的學生列表
  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enrichedStudents.filter((s) => {
      if (!showExcluded && s.isExcluded) return false;
      if (q && !s.username.toLowerCase().includes(q)) return false;
      if (statusFilter === 'inactive7' && !s.inactive7) return false;
      if (statusFilter === 'zero' && !s.zeroProgress) return false;
      if (statusFilter === 'needs_review' && s.needsReview === 0) return false;
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return list.sort((a, b) => {
      if (sortKey === 'pct') return (a.pct - b.pct || a.mastered - b.mastered) * dir;
      if (sortKey === 'needsReview') return (a.needsReview - b.needsReview) * dir;
      if (sortKey === 'completions') return (a.completionCount - b.completionCount) * dir;
      if (sortKey === 'lastActive') return (a.lastActiveMs - b.lastActiveMs) * dir;
      return a.username.localeCompare(b.username, undefined, { numeric: true }) * dir;
    });
  }, [enrichedStudents, showExcluded, search, statusFilter, sortKey, sortDir]);

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'username' ? 'asc' : 'desc');
    }
  };

  const handleToggleExcluded = async (e, student) => {
    e.stopPropagation();
    setBusyId(student.id);
    try {
      await onToggleExcluded(student.id, !student.isExcluded);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCSV = () => {
    const topicName = topicFilter === 'all' ? '全部課題' : getTopic(topicFilter)?.title || topicFilter;
    const headers = [
      '學生帳號',
      '篩選範圍',
      '已掌握題數',
      '官方總題數',
      '掌握率(%)',
      '未熟題數',
      '累計完成輪次',
      '最近完成日期(香港)',
      '自訂卡數',
      '最後活躍時間(香港)',
      '是否測試帳號',
    ];
    const rows = visibleStudents.map((s) => [
      s.username.toUpperCase(),
      topicName,
      s.mastered,
      s.totalOfficial,
      s.pct,
      s.needsReview,
      s.completionCount,
      s.latestCompletedAt ? formatHKDate(s.latestCompletedAt) : '—',
      s.customCount,
      formatHKTime(s.lastActiveIso),
      s.isExcluded ? '是' : '否',
    ]);
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadCSV(`中史進度_${topicName}_${dateStr}.csv`, headers, rows);
  };

  const selectedStudent = useMemo(
    () => enrichedStudents.find((s) => s.id === selectedStudentId) || null,
    [enrichedStudents, selectedStudentId]
  );

  return (
    <div className="space-y-5">
      {/* 頂部數據總覽（自動排除測試帳號） */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard icon={Users} label="已註冊學生" value={summary.activeCount} sub={summary.excludedCount > 0 ? `已排除 ${summary.excludedCount} 個測試帳號` : '不含老師帳號'} />
        <MetricCard icon={Activity} label="近 7 日活躍" value={summary.active7Count} sub={`佔全班 ${percent(summary.active7Count, summary.activeCount)}%`} tone="text-emerald-700" />
        <MetricCard
          icon={Award}
          label={topicFilter === 'all' ? '平均已掌握題數' : '本課平均掌握'}
          value={summary.avgMastered}
          sub={`官方題共 ${scopedOfficial.length} 題`}
          tone="text-bronze-700"
        />
        <MetricCard icon={Layers} label="全班自訂問答卡" value={summary.totalCustom} sub="學生自建筆記總數" tone="text-sky-700" />
      </div>

      {/* 多維度篩選列 */}
      <div className="panel space-y-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            {/* 指定課題下拉選單 */}
            <select
              aria-label="指定課題篩選"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="input py-2 text-sm sm:w-56"
            >
              <option value="all">全部課題（{officialCards.length} 題）</option>
              {SECTIONS.map((sec) => (
                <optgroup key={sec.id} label={sec.fullLabel}>
                  {TOPICS.filter((t) => t.section === sec.id).map((t) => {
                    const cnt = officialCards.filter((c) => c.topicId === t.id).length;
                    return (
                      <option key={t.id} value={t.id}>
                        {t.title}（{cnt} 題）
                      </option>
                    );
                  })}
                </optgroup>
              ))}
            </select>

            {/* 搜尋學生帳號 */}
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜尋學生帳號（如 6A01）"
                className="input py-2 pl-9 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-paper-line bg-white px-3 py-2 text-xs font-medium text-ink-700">
              <input
                type="checkbox"
                checked={showExcluded}
                onChange={(e) => setShowExcluded(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-ink-800"
              />
              顯示已排除的測試帳號（{summary.excludedCount}）
            </label>
            <button onClick={handleExportCSV} className="btn-secondary py-2 text-xs" disabled={visibleStudents.length === 0}>
              <Download className="h-4 w-4" />
              匯出 CSV
            </button>
          </div>
        </div>

        {/* 狀態預警篩選標籤 */}
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                statusFilter === f.id
                  ? 'bg-ink-800 text-white'
                  : 'bg-ink-50 text-ink-600 hover:bg-ink-100 hover:text-ink-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 學生進度表 */}
      <div className="panel overflow-hidden">
        {visibleStudents.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-ink-500">沒有符合目前篩選條件的學生。</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-paper-line bg-paper/70 text-xs font-medium text-ink-500">
                  <th className="px-4 py-3">
                    <SortBtn label="學生帳號" active={sortKey === 'username'} dir={sortDir} onClick={() => toggleSort('username')} />
                  </th>
                  <th className="px-4 py-3">
                    <SortBtn label="已掌握進度" active={sortKey === 'pct'} dir={sortDir} onClick={() => toggleSort('pct')} />
                  </th>
                  <th className="px-4 py-3">
                    <SortBtn label="未熟題數" active={sortKey === 'needsReview'} dir={sortDir} onClick={() => toggleSort('needsReview')} />
                  </th>
                  <th className="px-4 py-3">
                    <SortBtn
                      label={topicFilter === 'all' ? '累計完成輪次' : '本課重溫'}
                      active={sortKey === 'completions'}
                      dir={sortDir}
                      onClick={() => toggleSort('completions')}
                    />
                  </th>
                  <th className="px-4 py-3">自訂卡</th>
                  <th className="px-4 py-3">
                    <SortBtn label="最後活躍時間（香港）" active={sortKey === 'lastActive'} dir={sortDir} onClick={() => toggleSort('lastActive')} />
                  </th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-line">
                {visibleStudents.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedStudentId(s.id)}
                    className={`cursor-pointer transition hover:bg-paper/60 ${s.isExcluded ? 'bg-ink-50/50 opacity-75' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold uppercase text-ink-900">{s.username}</span>
                        {s.isExcluded && (
                          <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-medium text-ink-600">
                            測試
                          </span>
                        )}
                        {!s.isExcluded && s.inactive7 && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            逾7日未活躍
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-24 shrink-0">
                          <ProgressBar value={s.mastered} max={s.totalOfficial} size="sm" />
                        </div>
                        <span className="whitespace-nowrap text-xs tabular-nums text-ink-700">
                          {s.mastered}/{s.totalOfficial}（{s.pct}%）
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {s.needsReview > 0 ? (
                        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-700">
                          {s.needsReview} 題
                        </span>
                      ) : (
                        <span className="text-xs text-ink-300">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs tabular-nums">
                      {s.completionCount > 0 ? (
                        <div>
                          <span className="rounded-full bg-bronze-50 px-2 py-0.5 font-medium text-bronze-700 ring-1 ring-bronze-100">
                            {s.completionCount} 次
                          </span>
                          {topicFilter !== 'all' && s.latestCompletedAt && (
                            <p className="mt-1 text-[11px] text-ink-400">{formatHKDate(s.latestCompletedAt)}</p>
                          )}
                        </div>
                      ) : (
                        <span className="text-ink-300">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-ink-600">{s.customCount}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-ink-500">{formatHKTime(s.lastActiveIso)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStudentId(s.id);
                          }}
                          className="btn-ghost px-2 py-1 text-xs"
                          title="查看詳情"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          詳情
                        </button>
                        <button
                          onClick={(e) => handleToggleExcluded(e, s)}
                          disabled={busyId === s.id}
                          className="btn-ghost px-2 py-1 text-xs"
                          title={s.isExcluded ? '恢復計入全班統計' : '標記為測試帳號（不計入統計）'}
                        >
                          {s.isExcluded ? <Undo2 className="h-3.5 w-3.5" /> : <FlaskConical className="h-3.5 w-3.5" />}
                          <span className="hidden md:inline">{s.isExcluded ? '恢復計入' : '標記測試'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <StudentDetailModal
        open={!!selectedStudent}
        student={selectedStudent}
        officialCards={officialCards}
        progressRows={progressRows}
        customCards={customCards}
        topicCompletions={topicCompletions}
        onClose={() => setSelectedStudentId(null)}
      />
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, sub, tone = 'text-ink-900' }) {
  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between text-xs text-ink-400">
        <span>{label}</span>
        <Icon className="h-4 w-4 text-ink-300" />
      </div>
      <p className={`mt-2 text-2xl font-bold tabular-nums sm:text-3xl ${tone}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-400">{sub}</p>}
    </div>
  );
}

function SortBtn({ label, active, dir, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1 hover:text-ink-900 ${active ? 'font-semibold text-ink-900' : ''}`}
    >
      {label}
      <ArrowUpDown className="h-3.5 w-3.5" />
      {active && <span className="text-[10px]">{dir === 'asc' ? '↑' : '↓'}</span>}
    </button>
  );
}
