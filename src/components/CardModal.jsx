import { useEffect, useState } from 'react';
import Modal from './Modal';
import { SECTIONS, TOPICS } from '../data/curriculum';

const MAX_Q = 1000;
const MAX_A = 5000;

/**
 * 新增／編輯自訂問答卡
 * card 為 null 時為新增模式；defaultTopicId 為預設選中的課題
 * initial：新增模式下的預填內容（例如老師「收編」學生自訂卡）
 * title / submitText：可覆寫彈窗標題及按鈕文字（老師後台共用）
 */
export default function CardModal({ open, card, initial, defaultTopicId, onClose, onSave, title, submitText, busy = false }) {
  const [topicId, setTopicId] = useState(defaultTopicId || TOPICS[0].id);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!open) return;
    const src = card || initial;
    setTopicId(src?.topicId || defaultTopicId || TOPICS[0].id);
    setQuestion(src?.question || '');
    setAnswer(src?.answer || '');
    setErrors({});
  }, [open, card, initial, defaultTopicId]);

  const handleSubmit = (e) => {
    e?.preventDefault();
    const q = question.trim();
    const a = answer.trim();
    const next = {};
    if (!q) next.question = '請輸入問題。';
    else if (q.length > MAX_Q) next.question = `問題不可超過 ${MAX_Q} 字。`;
    if (!a) next.answer = '請輸入參考答案。';
    else if (a.length > MAX_A) next.answer = `答案不可超過 ${MAX_A} 字。`;
    setErrors(next);
    if (Object.keys(next).length) return;
    onSave({ topicId, question: q, answer: a });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title || (card ? '編輯自訂問答卡' : '新增自訂問答卡')}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            取消
          </button>
          <button type="submit" form="card-form" className="btn-primary" disabled={busy}>
            {submitText || (card ? '儲存修改' : '儲存卡片')}
          </button>
        </>
      }
    >
      <form id="card-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="card-topic" className="mb-1.5 block text-sm font-medium text-ink-700">
            所屬課題
          </label>
          <select id="card-topic" className="input" value={topicId} onChange={(e) => setTopicId(e.target.value)}>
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

        <div>
          <label htmlFor="card-question" className="mb-1.5 block text-sm font-medium text-ink-700">
            問題
          </label>
          <textarea
            id="card-question"
            className={`input min-h-[88px] resize-y ${errors.question ? 'border-red-400' : ''}`}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="例如：秦始皇推行郡縣制的作用是甚麼？"
            autoFocus
          />
          {errors.question && <p className="mt-1 text-xs text-red-600">{errors.question}</p>}
        </div>

        <div>
          <label htmlFor="card-answer" className="mb-1.5 block text-sm font-medium text-ink-700">
            參考答案
          </label>
          <textarea
            id="card-answer"
            className={`input min-h-[160px] resize-y leading-relaxed ${errors.answer ? 'border-red-400' : ''}`}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder={'可分行書寫；以「- 」開首會顯示為重點條列，例如：\n- 加強中央集權\n- 防止地方割據'}
          />
          {errors.answer && <p className="mt-1 text-xs text-red-600">{errors.answer}</p>}
        </div>
      </form>
    </Modal>
  );
}
