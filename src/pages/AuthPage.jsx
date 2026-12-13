import { useState } from 'react';
import { Eye, EyeOff, Loader2, Smartphone, Laptop, KeyRound, HardDrive } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { validateCredentials } from '../lib/account';
import { friendlyError } from '../lib/backend';
import { isPreviewMode } from '../lib/supabase';

export default function AuthPage() {
  const { signIn, signUp } = useAuth();
  const [tab, setTab] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isRegister = tab === 'register';

  const switchTab = (next) => {
    setTab(next);
    setError('');
    setConfirm('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const msg = validateCredentials(username, password);
    if (msg) return setError(msg);
    if (isRegister && password !== confirm) return setError('兩次輸入的密碼不一致。');
    setError('');
    setBusy(true);
    try {
      if (isRegister) await signUp(username, password);
      else await signIn(username, password);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-10 sm:py-16">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-ink-800 text-2xl font-bold text-paper shadow-card">
          史
        </div>
        <h1 className="text-2xl font-bold tracking-wide text-ink-900">中史溫習問答卡</h1>
        <p className="mt-2 text-sm text-ink-500">香港中學文憑試 · 中國歷史科 · 主動回想溫習</p>
      </div>

      <div className="panel p-5 sm:p-6">
        <div className="mb-5 grid grid-cols-2 rounded-xl bg-ink-50 p-1" role="tablist">
          {[
            ['login', '登入'],
            ['register', '新同學註冊'],
          ].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => switchTab(id)}
              className={`rounded-lg py-2 text-sm font-medium transition ${
                tab === id ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mb-5 rounded-xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink-600">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-ink-800">
            <Smartphone className="h-4 w-4" />
            <Laptop className="h-4 w-4" />
            手機、電腦自動同步
          </div>
          只需輸入「班別學號＋密碼」，毋須電郵。用同一帳號在任何裝置登入，即可繼續你的溫習進度及自訂筆記。
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-ink-700">
              帳號名稱
            </label>
            <input
              id="username"
              className="input uppercase placeholder:normal-case"
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
              placeholder="建議用班別加學號，例如 6A01"
              autoComplete="username"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={30}
            />
            <p className="mt-1 text-xs text-ink-400">只可使用英文字母、數字及底線（_），不分大小寫。</p>
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-ink-700">
              密碼
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPw ? 'text' : 'password'}
                className="input pr-11"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="最少 6 位"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-ink-400 hover:text-ink-600"
                aria-label={showPw ? '隱藏密碼' : '顯示密碼'}
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {isRegister && (
            <div>
              <label htmlFor="confirm" className="mb-1.5 block text-sm font-medium text-ink-700">
                確認密碼
              </label>
              <input
                id="confirm"
                type={showPw ? 'text' : 'password'}
                className="input"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="再輸入一次密碼"
                autoComplete="new-password"
              />
            </div>
          )}

          {isRegister && (
            <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
              <span>請記低你的帳號名稱及密碼！由於毋須電郵註冊，忘記密碼時需請老師協助重設。</span>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <button type="submit" className="btn-primary w-full py-3 text-base" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {isRegister ? '註冊並開始溫習' : '登入'}
          </button>
        </form>
      </div>

      {isPreviewMode && (
        <p className="mt-4 flex items-start gap-1.5 text-xs leading-relaxed text-ink-400">
          <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          目前為本地預覽模式：帳號及進度只儲存在這部裝置的瀏覽器內，可隨意註冊測試帳號。
        </p>
      )}
    </div>
  );
}
