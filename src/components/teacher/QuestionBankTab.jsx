import { useMemo, useState } from 'react';
import { Plus, Upload, Search, Pencil, Trash2, BookOpen } from 'lucide-react';
import { SECTIONS, TOPICS, getTopic, getSectionLabel } from '../../data/curriculum';
import AnswerText from '../AnswerText';
import CardModal from '../CardModal';
import ConfirmDialog from '../ConfirmDialog';
import BatchImportModal from './BatchImportModal';

/**
 * 分頁 3：官方題庫管理（線上直接新增／修改／刪除／批量匯入）
 */
export default function QuestionBankTab({ officialCards, onAddMany, onUpdate, onDelete }) {
  const [topicFilter, setTopicFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [cardModal, setCardModal] = useState(null); // { card: null | card }
  const [batchOpen, setBatchOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const countByTopic = useMemo(() => {
    const map = {};
    officialCards.forEach((c) => {
      map[c.topicId] = (map[c.topicId] || 0) + 1;
    });
    return map;
  }, [officialCards]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return officialCards.filter((c) => {
      if (topicFilter !== 'all' && c.topicId !== topicFilter) return false;
      if (q && !c.question.toLowerCase().includes(q) && !c.answer.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [officialCards, topicFilter, search]);

  const handleSaveCard = async (fields) => {
    setSaving(true);
    try {
      if (cardModal?.card) {
        await onUpdate(cardModal.card.id, fields);
      } else {
        await onAddMany([fields]);
      }
      setCardModal(null);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    await onDelete(id);
  };

  return (
    <div className="space-y-4">
      {/* 操作與篩選列 */}
      <div className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <select
            aria-label="課題篩選"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="input py-2 text-sm sm:w-56"
          >
            <option value="all">全部課題（{officialCards.length} 題）</option>
            {SECTIONS.map((sec) => (
              <optgroup key={sec.id} label={sec.fullLabel}>
                {TOPICS.filter((t) => t.section === sec.id).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}（{countByTopic[t.id] || 0} 題）
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋題目或答案關鍵字"
              className="input py-2 pl-9 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => setBatchOpen(true)} className="btn-secondary py-2 text-xs sm:text-sm">
            <Upload className="h-4 w-4" />
            批量新增
          </button>
          <button onClick={() => setCardModal({ card: null })} className="btn-primary py-2 text-xs sm:text-sm">
            <Plus className="h-4 w-4" />
            新增官方題目
          </button>
        </div>
      </div>

      {/* 題目數量提示 */}
      <div className="flex items-center justify-between text-xs text-ink-500">
        <span>
          顯示 <strong className="text-ink-800">{filteredCards.length}</strong> / {officialCards.length} 張官方問答卡
        </span>
        <span className="hidden sm:inline">修改題目會保留原 ID，學生既有進度不受影響。</span>
      </div>

      {/* 題目清單 */}
      {filteredCards.length === 0 ? (
        <div className="panel px-6 py-12 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-ink-300" />
          <p className="mt-3 text-sm font-medium text-ink-700">沒有符合條件的官方問答卡</p>
          <div className="mt-4 flex justify-center gap-2">
            <button onClick={() => setCardModal({ card: null })} className="btn-primary text-sm">
              <Plus className="h-4 w-4" />
              新增官方題目
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCards.map((card) => {
            const topic = getTopic(card.topicId);
            return (
              <div key={card.id} className="panel p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="rounded bg-bronze-50 px-2 py-0.5 font-medium text-bronze-700 ring-1 ring-bronze-100">
                      {topic ? `${getSectionLabel(topic.section)} · ${topic.title}` : card.topicId}
                    </span>
                    <span className="font-mono text-[11px] text-ink-300">{card.id}</span>
                  </div>
                  <div className="-mr-1.5 -mt-1 flex shrink-0 items-center">
                    <button
                      onClick={() => setCardModal({ card })}
                      className="btn-ghost p-2"
                      aria-label="編輯"
                      title="編輯"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(card)}
                      className="btn-ghost p-2 hover:bg-red-50 hover:text-red-700"
                      aria-label="刪除"
                      title="刪除"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <p className="mt-2.5 whitespace-pre-wrap text-base font-semibold leading-relaxed text-ink-900">
                  {card.question}
                </p>

                <div className="mt-3 border-t border-dashed border-paper-line pt-3">
                  <AnswerText text={card.answer} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 單題新增／編輯彈窗 */}
      <CardModal
        open={!!cardModal}
        card={cardModal?.card || null}
        defaultTopicId={topicFilter !== 'all' ? topicFilter : TOPICS[0].id}
        title={cardModal?.card ? '編輯官方問答卡' : '新增官方問答卡'}
        submitText={saving ? '儲存中…' : cardModal?.card ? '儲存修改' : '發佈至官方題庫'}
        busy={saving}
        onClose={() => !saving && setCardModal(null)}
        onSave={handleSaveCard}
      />

      {/* 批量新增彈窗 */}
      <BatchImportModal
        open={batchOpen}
        defaultTopicId={topicFilter}
        onClose={() => setBatchOpen(false)}
        onImport={onAddMany}
      />

      {/* 刪除二次確認 */}
      <ConfirmDialog
        open={!!deleteTarget}
        danger
        title="刪除此官方問答卡？"
        message={
          deleteTarget
            ? `確定要刪除「${deleteTarget.question.slice(0, 40)}${deleteTarget.question.length > 40 ? '…' : ''}」嗎？刪除後學生將無法再見到此題，此操作無法復原。`
            : ''
        }
        confirmText="確定刪除"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
