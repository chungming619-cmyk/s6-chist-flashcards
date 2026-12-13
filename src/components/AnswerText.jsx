/**
 * 答案排版：保留換行；以「- 」「• 」「・」開首的行顯示為條列重點，
 * 以「1. 」「(1)」等開首的行保留原有編號並加懸掛縮排。
 */
const BULLET_RE = /^\s*[-•・*]\s+/;
const NUMBER_RE = /^\s*(\d+[.、)]|[（(]\d+[)）]|[一二三四五六七八九十]+、)\s*/;

export default function AnswerText({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1.5 text-[15px] leading-7 text-ink-800 sm:text-base">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-2" />;
        if (BULLET_RE.test(line)) {
          return (
            <div key={i} className="flex gap-2.5">
              <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-bronze-500" />
              <p className="flex-1 break-words">{line.replace(BULLET_RE, '')}</p>
            </div>
          );
        }
        const num = line.match(NUMBER_RE);
        if (num) {
          return (
            <div key={i} className="flex gap-1.5">
              <span className="shrink-0 font-medium text-bronze-600">{num[1]}</span>
              <p className="flex-1 break-words">{line.slice(num[0].length)}</p>
            </div>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap break-words">
            {line}
          </p>
        );
      })}
    </div>
  );
}
