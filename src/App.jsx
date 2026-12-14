import { useEffect } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { useData } from './context/DataContext';
import { useHashRoute } from './lib/useHashRoute';
import { getTopic } from './data/curriculum';
import Header from './components/Header';
import PreviewBanner from './components/PreviewBanner';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import StudyPage from './pages/StudyPage';
import TeacherPage from './pages/TeacherPage';

function FullScreenLoader({ text = '載入中…' }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-ink-500">
      <Loader2 className="h-7 w-7 animate-spin" />
      <p className="text-sm">{text}</p>
    </div>
  );
}

export default function App() {
  const { user, initializing, isTeacher } = useAuth();
  const { loading, loadError, reload } = useData();
  const [route, navigate] = useHashRoute();

  // 非老師帳號手動輸入 #/teacher → 即時導回主頁
  useEffect(() => {
    if (route.name === 'teacher' && user && isTeacher === false) navigate('/');
  }, [route.name, user, isTeacher, navigate]);

  let content;
  if (initializing) {
    content = <FullScreenLoader />;
  } else if (!user) {
    content = <AuthPage />;
  } else if (loading) {
    content = <FullScreenLoader text="正在同步你的溫習紀錄…" />;
  } else if (loadError) {
    content = (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" />
        <h2 className="mt-3 text-lg font-semibold">未能載入溫習紀錄</h2>
        <p className="mt-2 text-sm text-ink-500">{loadError}</p>
        <button className="btn-primary mt-6" onClick={reload}>
          重新載入
        </button>
      </div>
    );
  } else if (route.name === 'teacher') {
    content = isTeacher ? <TeacherPage navigate={navigate} /> : <FullScreenLoader text="正在確認老師權限…" />;
  } else if (route.name === 'topic' && getTopic(route.topicId)) {
    content = <StudyPage key={route.topicId} mode="topic" topicId={route.topicId} navigate={navigate} />;
  } else if (route.name === 'review') {
    content = <StudyPage key="review" mode="review" navigate={navigate} />;
  } else {
    content = <Dashboard navigate={navigate} />;
  }

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <PreviewBanner />
      {user && <Header navigate={navigate} />}
      <main className="flex-1">{content}</main>
      <footer className="px-4 pb-6 pt-10 text-center text-xs text-ink-300">
        DSE 中國歷史科 · 主動回想溫習問答卡
      </footer>
    </div>
  );
}
