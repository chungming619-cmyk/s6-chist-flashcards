export default function ProgressBar({ value = 0, max = 0, className = '', tone = 'jade', size = 'md' }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const fill = tone === 'ink' ? 'bg-ink-700' : 'bg-emerald-600';
  const height = size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-3' : 'h-2';
  return (
    <div
      className={`w-full overflow-hidden rounded-full bg-ink-100/70 ${height} ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div className={`h-full rounded-full transition-all duration-500 ${fill}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function percent(value, max) {
  return max > 0 ? Math.round((value / max) * 100) : 0;
}
