/**
 * 課程與課題結構
 * ------------------------------------------------------------
 * 三大範疇：甲部（partA）、乙部（partB）、卷二（paper2），共 22 個課題。
 * 每個課題的 id 為固定英文字串，官方卡片及學生紀錄都以此 id 關聯，
 * 請勿隨意修改已存在的 id，否則學生的自訂卡片會「失去」所屬課題。
 */

export const SECTIONS = [
  { id: 'partA', label: '甲部', fullLabel: '甲部（古代史）' },
  { id: 'partB', label: '乙部', fullLabel: '乙部（近現代史）' },
  { id: 'paper2', label: '卷二', fullLabel: '卷二（歷史人物）' },
];

export const TOPICS = [
  // ===== 甲部（9 個課題）=====
  { id: 'a_qin', section: 'partA', title: '秦始皇' },
  { id: 'a_wangmang', section: 'partA', title: '王莽篡漢' },
  { id: 'a_eastern_han', section: 'partA', title: '東漢戚宦相爭' },
  { id: 'a_xiaowen', section: 'partA', title: '孝文帝漢化' },
  { id: 'a_southern_clans', section: 'partA', title: '南朝士族' },
  { id: 'a_kaihuang', section: 'partA', title: '隋文帝開皇之治' },
  { id: 'a_zhenguan', section: 'partA', title: '唐太宗貞觀之治' },
  { id: 'a_kaiyuan', section: 'partA', title: '唐玄宗開元之治' },
  { id: 'a_early_qing', section: 'partA', title: '清初君主集權' },

  // ===== 乙部（9 個課題）=====
  { id: 'b_socialism', section: 'partB', title: '社會主義建設' },
  { id: 'b_reform_opening', section: 'partB', title: '改革開放' },
  { id: 'b_opium_war', section: 'partB', title: '鴉片戰爭' },
  { id: 'b_second_opium', section: 'partB', title: '英法聯軍' },
  { id: 'b_sino_japanese', section: 'partB', title: '甲午戰爭' },
  { id: 'b_eight_nation', section: 'partB', title: '八國聯軍' },
  { id: 'b_anti_japanese', section: 'partB', title: '抗日戰爭' },
  { id: 'b_may_fourth', section: 'partB', title: '五四運動' },
  { id: 'b_xinhai', section: 'partB', title: '辛亥革命' },

  // ===== 卷二（4 個課題）=====
  { id: 'p2_confucius', section: 'paper2', title: '孔子' },
  { id: 'p2_sima_qian', section: 'paper2', title: '司馬遷' },
  { id: 'p2_wang_anshi', section: 'paper2', title: '王安石' },
  { id: 'p2_liang_qichao', section: 'paper2', title: '梁啟超' },
];

export const TOPIC_MAP = Object.fromEntries(TOPICS.map((t) => [t.id, t]));
export const SECTION_MAP = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));

export function getTopic(topicId) {
  return TOPIC_MAP[topicId] || null;
}

export function getSectionLabel(sectionId) {
  return SECTION_MAP[sectionId]?.label || '';
}
