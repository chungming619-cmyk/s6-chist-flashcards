import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Users,
  Flame,
  BookOpen,
  FileText,
  Loader2,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { teacher, friendlyError } from '../lib/backend';
import { isPreviewMode } from '../lib/supabase';
import OverviewTab from '../components/teacher/OverviewTab';
import DifficultyTab from '../components/teacher/DifficultyTab';
import QuestionBankTab from '../components/teacher/QuestionBankTab';
import CustomReviewTab from '../components/teacher/CustomReviewTab';

const TABS = [
  { id: 'overview', label: '全班進度總覽', icon: Users },
  { id: 'difficulty', label: '難題排行與課題診斷', icon: Flame },
  { id: 'bank', label: '官方題庫管理', icon: BookOpen },
  { id: 'custom', label: '全班自訂卡檢閱', icon: FileText },
];

export default function TeacherPage({ navigate }) {
  const { user } = useAuth();
  const {
    officialCards,
    officialFallback,
    reload: reloadStudentData,
    addOfficialCards,
    updateOfficialCard,
    deleteOfficialCard,
  } = useData();
  const notify = useToast();

  const [activeTab, setActiveTab] = useState('overview');
  const [students, setStudents] = useState([]);
  const [progressRows, setProgressRows] = useState([]);
  const [customCards, setCustomCards] = useState([]);
  const [topicCompletions, setTopicCompletions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchTeacherData = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await teacher.loadAll(user?.id);
        setStudents(res.students);
        setProgressRows(res.progress);
        setCustomCards(res.customCards);
        setTopicCompletions(res.topicCompletions || []);
        if (isManual) {
          reloadStudentData();
          notify('已重新整理全班數據');
        }
      } catch (err) {
        const msg = friendlyError(err);
        setError(msg);
        if (isManual) notify(msg, 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id, reloadStudentData, notify]
  );

  useEffect(() => {
    fetchTeacherData(false);
  }, [fetchTeacherData]);

  const handleToggleExcluded = async (userId, nextExcluded) => {
    // 樂觀更新
    setStudents((list) => list.map((s) => (s.id === userId ? { ...s, isExcluded: nextExcluded } : s)));
    try {
      await teacher.setExcluded(userId, nextExcluded);
      notify(nextExcluded ? '已標記為測試帳號（不計入統計）' : '已恢復計入全班統計');
    } catch (err) {
      setStudents((list) => list.map((s) => (s.id === userId ? { ...s, isExcluded: !nextExcluded } : s)));
      notify(`操作失敗：${friendlyError(err)}`, 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:py-7">
      {/* 頂部列 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/')} className="btn-ghost -ml-2 px-2.5 py-2" aria-label="返回主頁">
            <ArrowLeft className="h-5 w-5" />
            <span className="hidden sm:inline">返回溫習主頁</span>
          </button>
          <div>
            <p className="flex items-center gap-1 text-xs font-medium text-bronze-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              老師專用介面{isPreviewMode ? '（預覽示範數據）' : ''}
            </p>
            <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">老師後台</h1>
          </div>
        </div>

        <button
          onClick={() => fetchTeacherData(true)}
          disabled={loading || refreshing}
          className="btn-secondary py-2 text-xs sm:text-sm"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          重新整理數據
        </button>
      </div>

      {/* 若雲端尚未建立 official_cards 表的提示 */}
      {officialFallback && !isPreviewMode && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            系統偵測到雲端尚未建立 <code>public.official_cards</code> 資料表，目前暫時顯示程式內建題庫。請先於 Supabase
            SQL Editor 執行 <code>SUPABASE_TEACHER_SETUP.sql</code>，即可啟用線上題庫管理。
          </span>
        </div>
      )}

      {/* 4 個功能分頁 */}
      <div className="-mx-4 mt-5 overflow-x-auto px-4 no-scrollbar">
        <div className="inline-flex gap-1 rounded-xl bg-ink-50 p-1" role="tablist" aria-label="老師後台分頁">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 主內容 */}
      <div className="mt-5">
        {loading ? (
          <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-ink-500">
            <Loader2 className="h-7 w-7 animate-spin" />
            <p className="text-sm">正在載入全班數據…</p>
          </div>
        ) : error ? (
          <div className="panel mx-auto max-w-md px-6 py-12 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" />
            <h2 className="mt-3 text-base font-semibold text-ink-900">未能載入老師後台數據</h2>
            <p className="mt-2 text-sm text-ink-500">{error}</p>
            <button onClick={() => fetchTeacherData(false)} className="btn-primary mt-5">
              重新載入
            </button>
          </div>
        ) : activeTab === 'overview' ? (
          <OverviewTab
            students={students}
            progressRows={progressRows}
            customCards={customCards}
            officialCards={officialCards}
            topicCompletions={topicCompletions}
            onToggleExcluded={handleToggleExcluded}
          />
        ) : activeTab === 'difficulty' ? (
          <DifficultyTab students={students} progressRows={progressRows} officialCards={officialCards} />
        ) : activeTab === 'bank' ? (
          <QuestionBankTab
            officialCards={officialCards}
            onAddMany={addOfficialCards}
            onUpdate={updateOfficialCard}
            onDelete={deleteOfficialCard}
          />
        ) : (
          <CustomReviewTab
            students={students}
            customCards={customCards}
            onAdoptToOfficial={addOfficialCards}
          />
        )}
      </div>
    </div>
  );
}
