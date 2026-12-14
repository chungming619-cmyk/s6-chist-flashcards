import { useState } from 'react';
import { LogOut, UserRound, Cloud, HardDrive, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { isPreviewMode } from '../lib/supabase';
import { friendlyError } from '../lib/backend';
import ConfirmDialog from './ConfirmDialog';

export default function Header({ navigate }) {
  const { user, isTeacher, signOut } = useAuth();
  const notify = useToast();
  const [confirming, setConfirming] = useState(false);

  const handleSignOut = async () => {
    setConfirming(false);
    try {
      await signOut();
      navigate('/');
    } catch (err) {
      notify(friendlyError(err), 'error');
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-paper-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <button onClick={() => navigate('/')} className="flex items-center gap-2 rounded-lg focus:outline-none">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-800 text-base font-bold text-paper">
            史
          </span>
          <span className="text-base font-semibold tracking-wide text-ink-900">中史問答卡</span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <span
            className="hidden items-center gap-1 text-xs text-ink-400 sm:flex"
            title={isPreviewMode ? '資料只儲存在本機' : '進度已與雲端同步'}
          >
            {isPreviewMode ? <HardDrive className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
            {isPreviewMode ? '本機' : '雲端同步'}
          </span>
          {isTeacher && (
            <button
              onClick={() => navigate('/teacher')}
              className="btn border border-bronze-100 bg-bronze-50 px-2.5 py-1.5 text-bronze-700 hover:bg-bronze-100"
              title="老師後台"
            >
              <ShieldCheck className="h-4 w-4" />
              <span className="hidden sm:inline">老師後台</span>
            </button>
          )}
          <span className="flex items-center gap-1.5 rounded-full bg-ink-50 px-3 py-1 text-sm font-medium text-ink-700">
            <UserRound className="h-4 w-4" />
            <span className="max-w-[7rem] truncate uppercase">{user?.username}</span>
          </span>
          <button
            onClick={() => setConfirming(true)}
            className="btn-ghost px-2.5 py-1.5"
            aria-label="登出"
            title="登出"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">登出</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title="確定登出？"
        message="你的溫習進度已自動儲存，下次以同一帳號登入即可繼續。"
        confirmText="登出"
        onConfirm={handleSignOut}
        onCancel={() => setConfirming(false)}
      />
    </header>
  );
}
