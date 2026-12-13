import { HardDrive } from 'lucide-react';
import { isPreviewMode } from '../lib/supabase';

export default function PreviewBanner() {
  if (!isPreviewMode) return null;
  return (
    <div className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
      <HardDrive className="h-3.5 w-3.5 shrink-0" />
      <span>本地預覽模式：未設定 Supabase，資料只儲存在此瀏覽器，不會跨裝置同步。</span>
    </div>
  );
}
