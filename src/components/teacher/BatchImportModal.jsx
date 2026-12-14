import { useEffect, useState } from 'react';
import { Eye, Upload, AlertTriangle, CheckCircle2, ArrowLeft } from 'lucide-react';
import Modal from '../Modal';
import AnswerText from '../AnswerText';
import { SECTIONS, TOPICS, getTopic } from '../../data/curriculum';
import { parseBatchCards } from '../../lib/teacherUtils';

const SAMPLE_PLACEHOLDER = `Q: 秦始皇統一文字的措施及作用是甚麼？
A: - 以小篆為標準字體頒行全國，民間通行隸書
- 便利政令推行及各地文化交流
---
Q: 秦朝在地方推行甚麼制度以取代分封制？
A: 推行郡縣制，郡守及縣令由中央直接任免，不得世襲，加強中央集權。`;

/**
 * 批量新增官方問答卡彈窗
 * 步驟 1：選擇課題並貼上 Q: / A: 格式文字（不同題目以 --- 分隔）
 * 步驟 2：預覽解析結果，核對無誤後一鍵寫入 public.official_cards
 */
export default function BatchImportModal({ open, defaultTopicId, onClose, onImport }) {
  const [topicId, setTopicId] = useState(defaultTopicId || TOPICS[0].id);
  const [rawText, setRawText] = useState('');
  const [step, setStep] = useState('input'); // 'input' | 'preview'
  const [parsed, setParsed] = useState({ items: [], warnings: [] });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTopicId(defaultTopicId && defaultTopicId !== 'all' ? defaultTopicId : TOPICS[0].id);
    setRawText('');
    setStep('input');
    setParsed({ items: [], warnings: [] });
    setBusy(false);
  }, [open, defaultTopicId]);

  const handlePreview = () => {
    const res = parseBatchCards(rawText);
    setParsed(res);
    setStep('preview');
  };

  const handleConfirmImport = async () => {
    if (!parsed.items.length) return;
    setBusy(true);
    try {
      await onImport(parsed.items.map((item) => ({ topicId, question: item.question, answer: item.answer })));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const topicTitle = getTopic(topicId)?.title || topicId;

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="xl"
      title={step === 'input' ? '批量新增官方問答卡' : `預覽解析結果（${topicTitle}）`}
      footer={
        step === 'input' ? (
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handlePreview}
              disabled={!rawText.trim()}
            >
              <Eye className="h-4 w-4" />
              預覽解析
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn-secondary" onClick={() => setStep('input')} disabled={busy}>
              <ArrowLeft className="h-4 w-4" />
              返回修改
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleConfirmImport}
              disabled={busy || parsed.items.length === 0}
            >
              <Upload className="h-4 w-4" />
              {busy ? '寫入中…' : `確認匯入 ${parsed.items.length} 張卡片`}
            </button>
          </>
        )
      }
    >
      {step === 'input' ? (
        <div className="space-y-4">
          <div>
            <label htmlFor="batch-topic" className="mb-1.5 block text-sm font-medium text-ink-700">
              所屬課題
            </label>
            <select
              id="batch-topic"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="input text-sm"
            >
              {SECTIONS.map((s) => (
                <optgroup key={s.id} label={s.fullLabel}>
                  {TOPICS.filter((t) => t.section === s.id).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="rounded-xl bg-paper p-3.5 text-xs leading-relaxed text-ink-600">
            <p className="font-semibold text-ink-800">貼上格式說明：</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>
                每題以 <code className="rounded bg-white px-1 py-0.5">Q:</code> 開頭寫問題，以{' '}
                <code className="rounded bg-white px-1 py-0.5">A:</code> 開頭寫參考答案（亦支援中文「問：」「答：」及多行條列）。
              </li>
              <li>
                不同題目之間請獨立一行輸入 <code className="rounded bg-white px-1 py-0.5">---</code> 分隔。
              </li>
            </ul>
          </div>

          <div>
            <label htmlFor="batch-text" className="mb-1.5 block text-sm font-medium text-ink-700">
              貼上問答內容
            </label>
            <textarea
              id="batch-text"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={SAMPLE_PLACEHOLDER}
              className="input min-h-[260px] resize-y font-sans text-sm leading-relaxed"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {parsed.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                以下項目未能解析，將不會匯入：
              </p>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                {parsed.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {parsed.items.length === 0 ? (
            <div className="rounded-xl border border-paper-line bg-paper/60 px-6 py-10 text-center text-sm text-ink-500">
              未能辨識到有效的問答卡。請返回檢查是否已正確使用 <code>Q:</code>、<code>A:</code> 及{' '}
              <code>---</code> 分隔。
            </div>
          ) : (
            <>
              <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                成功辨識 {parsed.items.length} 張卡片，將匯入至「{topicTitle}」：
              </p>
              <div className="space-y-3">
                {parsed.items.map((item, idx) => (
                  <div key={idx} className="rounded-xl border border-paper-line bg-white p-4">
                    <p className="text-xs font-medium text-ink-400">第 {idx + 1} 題</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm font-semibold text-ink-900">{item.question}</p>
                    <div className="mt-2.5 border-t border-dashed border-paper-line pt-2.5">
                      <AnswerText text={item.answer} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
