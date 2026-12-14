-- ============================================================
--  中史溫習問答卡 · 老師後台資料庫設定
--  前置條件：已執行 SUPABASE_SETUP.sql（學生資料表）
--  使用方法：Supabase 後台 → SQL Editor → New query → 貼上全部內容 → Run
--  此腳本具冪等性，可重複執行；不會修改 user_progress / custom_cards 的學生 RLS 規則。
-- ============================================================

-- 共用：自動更新 updated_at（與 SUPABASE_SETUP.sql 相同定義）
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- 1. 老師名單 public.teachers
-- ------------------------------------------------------------
create table if not exists public.teachers (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz default now()
);

comment on table public.teachers is '老師帳號名單（只可由 SQL Editor 管理，前端不可寫入）';

alter table public.teachers enable row level security;

-- 前端只可讀取（且只看到自己的紀錄），不可新增／修改／刪除
revoke all on public.teachers from anon;
revoke insert, update, delete, truncate on public.teachers from authenticated;
grant select on public.teachers to authenticated;

drop policy if exists "teachers_select_own" on public.teachers;
create policy "teachers_select_own" on public.teachers
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- 自動加入老師帳號 cmchan（虛擬電郵：cmchan@s6hist.local）
-- 注意：必須先在網站以「新同學註冊」建立 cmchan 帳號，再執行本腳本；
--       若執行時帳號未存在，此句不會報錯，只是不會加入任何紀錄（註冊後重新執行即可）。
insert into public.teachers (user_id)
select id from auth.users where lower(email) = 'cmchan@s6hist.local'
on conflict (user_id) do nothing;

-- 【日後加入其他老師】先請該老師在網站註冊（例如帳號 lamsir），然後在 SQL Editor 執行：
--   insert into public.teachers (user_id)
--   select id from auth.users where lower(email) = 'lamsir@s6hist.local'
--   on conflict (user_id) do nothing;
-- 【移除老師權限】
--   delete from public.teachers
--   where user_id = (select id from auth.users where lower(email) = 'lamsir@s6hist.local');

-- ------------------------------------------------------------
-- 2. is_teacher()：前端用來判斷是否顯示老師後台
-- ------------------------------------------------------------
create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.teachers t where t.user_id = auth.uid()
  );
$$;

revoke all on function public.is_teacher() from public, anon;
grant execute on function public.is_teacher() to authenticated;

-- ------------------------------------------------------------
-- 3. 雲端官方題庫 public.official_cards
-- ------------------------------------------------------------
create table if not exists public.official_cards (
  id         text primary key,
  topic_id   text not null,
  question   text not null,
  answer     text not null,
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

comment on table public.official_cards is '老師官方題庫：所有已登入用戶可讀，只限老師寫入';

create index if not exists official_cards_topic_idx on public.official_cards (topic_id, sort_order);

drop trigger if exists official_cards_set_updated_at on public.official_cards;
create trigger official_cards_set_updated_at
  before update on public.official_cards
  for each row execute function public.set_updated_at();

alter table public.official_cards enable row level security;

revoke all on public.official_cards from anon;
grant select, insert, update, delete on public.official_cards to authenticated;

drop policy if exists "official_cards_select_all" on public.official_cards;
drop policy if exists "official_cards_insert_teacher" on public.official_cards;
drop policy if exists "official_cards_update_teacher" on public.official_cards;
drop policy if exists "official_cards_delete_teacher" on public.official_cards;

create policy "official_cards_select_all" on public.official_cards
  for select to authenticated
  using (true);

create policy "official_cards_insert_teacher" on public.official_cards
  for insert to authenticated
  with check ((select public.is_teacher()));

create policy "official_cards_update_teacher" on public.official_cards
  for update to authenticated
  using ((select public.is_teacher()))
  with check ((select public.is_teacher()));

create policy "official_cards_delete_teacher" on public.official_cards
  for delete to authenticated
  using ((select public.is_teacher()));

-- ------------------------------------------------------------
-- 4. 排除測試帳號 public.excluded_students
-- ------------------------------------------------------------
create table if not exists public.excluded_students (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  note       text default '',
  created_at timestamptz default now()
);

comment on table public.excluded_students is '不計入全班統計的測試帳號（只限老師管理）';

alter table public.excluded_students enable row level security;

revoke all on public.excluded_students from anon;
revoke update, truncate on public.excluded_students from authenticated;
grant select, insert, delete on public.excluded_students to authenticated;

drop policy if exists "excluded_students_select_teacher" on public.excluded_students;
drop policy if exists "excluded_students_insert_teacher" on public.excluded_students;
drop policy if exists "excluded_students_delete_teacher" on public.excluded_students;

create policy "excluded_students_select_teacher" on public.excluded_students
  for select to authenticated
  using ((select public.is_teacher()));

create policy "excluded_students_insert_teacher" on public.excluded_students
  for insert to authenticated
  with check ((select public.is_teacher()));

create policy "excluded_students_delete_teacher" on public.excluded_students
  for delete to authenticated
  using ((select public.is_teacher()));

-- ------------------------------------------------------------
-- 5. 老師專用查詢函式（SECURITY DEFINER，開頭強制檢查老師身份）
--    全部自動排除 public.teachers 內的帳號
-- ------------------------------------------------------------

-- 5.1 學生名單
create or replace function public.teacher_get_students()
returns table (
  user_id         uuid,
  username        text,
  created_at      timestamptz,
  last_sign_in_at timestamptz,
  is_excluded     boolean
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.teachers t where t.user_id = auth.uid()) then
    raise exception 'Unauthorized';
  end if;

  return query
    select
      u.id,
      case
        when lower(u.email::text) like '%@s6hist.local'
          then left(lower(u.email::text), length(u.email::text) - length('@s6hist.local'))
        else coalesce(u.email::text, '')
      end,
      u.created_at,
      u.last_sign_in_at,
      exists (select 1 from public.excluded_students e where e.user_id = u.id)
    from auth.users u
    where not exists (select 1 from public.teachers t2 where t2.user_id = u.id)
    order by u.created_at, u.id;
end;
$$;

-- 5.2 全班熟練度紀錄
create or replace function public.teacher_get_all_progress()
returns table (
  user_id          uuid,
  card_id          text,
  status           text,
  review_count     integer,
  last_reviewed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.teachers t where t.user_id = auth.uid()) then
    raise exception 'Unauthorized';
  end if;

  return query
    select p.user_id, p.card_id, p.status, p.review_count, p.last_reviewed_at
    from public.user_progress p
    where not exists (select 1 from public.teachers t2 where t2.user_id = p.user_id)
    order by p.user_id, p.card_id;
end;
$$;

-- 5.3 全班自訂問答卡
create or replace function public.teacher_get_all_custom_cards()
returns table (
  id         uuid,
  user_id    uuid,
  topic_id   text,
  question   text,
  answer     text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.teachers t where t.user_id = auth.uid()) then
    raise exception 'Unauthorized';
  end if;

  return query
    select c.id, c.user_id, c.topic_id, c.question, c.answer, c.created_at, c.updated_at
    from public.custom_cards c
    where not exists (select 1 from public.teachers t2 where t2.user_id = c.user_id)
    order by c.created_at, c.id;
end;
$$;

revoke all on function public.teacher_get_students()         from public, anon;
revoke all on function public.teacher_get_all_progress()     from public, anon;
revoke all on function public.teacher_get_all_custom_cards() from public, anon;
grant execute on function public.teacher_get_students()         to authenticated;
grant execute on function public.teacher_get_all_progress()     to authenticated;
grant execute on function public.teacher_get_all_custom_cards() to authenticated;

-- ------------------------------------------------------------
-- 6. 資料遷移：將 src/data/officialCards.js 的示範問答卡寫入雲端題庫
--    保留完全相同的 id，學生既有進度不受影響；已存在的題目不會被覆蓋。
-- ------------------------------------------------------------
insert into public.official_cards (id, topic_id, question, answer, sort_order) values
  ($card$a_qin_01$card$, $card$a_qin$card$, $card$秦始皇統一六國後，在政治制度上推行了哪些措施以鞏固統一？$card$, $card$- 確立皇帝制度：自稱「始皇帝」，命為「制」、令為「詔」，自稱「朕」，廢除謚法，皇位世襲，皇帝總攬天下大權。
- 中央設三公九卿：丞相掌行政、太尉掌軍事、御史大夫掌監察，三者互相牽制，最終決策權歸於皇帝；九卿分掌具體政務。
- 地方推行郡縣制：採納李斯建議，廢除分封，初分天下為三十六郡，郡下設縣；郡守、縣令由中央直接任免，不得世襲。
- 削弱反抗力量：收天下兵器鑄成十二金人；遷天下豪富十二萬戶於咸陽，便於監控六國舊貴族。
- 意義：建立中央集權的君主專制體制，為後世歷代王朝沿用（「百代都行秦政法」）。$card$, 1),
  ($card$a_qin_02$card$, $card$a_qin$card$, $card$試析秦始皇統一文字、貨幣及度量衡等措施的內容及作用。$card$, $card$- 書同文：以秦國小篆為標準字體頒行全國，民間則通行較簡便的隸書；便利政令推行及各地文化交流。
- 統一貨幣：以黃金為上幣、圓形方孔的「半兩」銅錢為下幣，廢除六國舊幣；便利各地經濟往來。
- 統一度量衡：以商鞅變法時所定標準頒行全國；便利賦稅徵收及商貿活動。
- 車同軌、修馳道及直道：規定車軌寬度一致，加強全國交通聯繫及軍隊調動。
- 作用：打破六國割據造成的隔閡，促進政治、經濟及文化的融合，奠定中國長期大一統的基礎。$card$, 2),
  ($card$a_qin_03$card$, $card$a_qin$card$, $card$秦朝為何二世而亡？試從秦始皇的施政加以析述。$card$, $card$- 嚴刑峻法：刑罰苛酷，推行連坐，百姓動輒觸犯法網，民怨沸騰。
- 賦役繁重：修築長城、阿房宮、驪山陵墓，北擊匈奴、南征百越，大量徵發民力，「丁男被甲，丁女轉輸」，民不聊生。
- 箝制思想：焚書坑儒，以吏為師，失去士人支持，朝廷亦缺乏直言進諫的聲音。
- 未及早確立儲君：始皇死於沙丘，趙高、李斯矯詔立胡亥，賜死扶蘇及蒙恬，秦二世繼位後統治更暴虐。
- 結論：施政急於求成、不恤民力，終致陳勝、吳廣於大澤鄉起事，天下響應，秦朝於前 206 年滅亡。$card$, 3),
  ($card$a_wangmang_01$card$, $card$a_wangmang$card$, $card$王莽建立新朝後推行改制，主要內容有哪些？$card$, $card$- 王田制：更名天下田為「王田」，不得買賣；一家男丁不足八人而田過一井（九百畝）者，須分餘田予宗族鄰里。
- 私屬制：改奴婢為「私屬」，禁止買賣。
- 五均六筦：在大城市設五均官平抑物價；鹽、鐵、酒、鑄錢、名山大澤及五均賒貸由官府專管。
- 改革幣制：多次改變貨幣，幣制繁雜，造成經濟混亂。
- 更改官制及地名：依《周禮》改官名、地名，朝令夕改，官民無所適從。$card$, 1),
  ($card$a_eastern_han_01$card$, $card$a_eastern_han$card$, $card$東漢中後期外戚與宦官交替專權的原因是甚麼？$card$, $card$- 幼主即位：東漢中期以後多由幼童即位，太后臨朝聽政，倚重父兄，外戚因而掌權。
- 皇帝倚重宦官奪權：皇帝年長後不甘受制，惟朝臣多依附外戚，只能依靠朝夕相處的宦官，如和帝依鄭眾誅竇憲、桓帝依單超等「五侯」誅梁冀。
- 循環不息：宦官誅除外戚後專權，皇帝早逝後新的幼主即位，新外戚又起，形成惡性循環。$card$, 1),
  ($card$a_xiaowen_01$card$, $card$a_xiaowen$card$, $card$北魏孝文帝推行了哪些漢化措施？$card$, $card$- 遷都洛陽（494 年）：脫離鮮卑守舊勢力，接近中原文化中心。
- 禁胡服：改穿漢服。
- 斷北語：朝廷禁用鮮卑語，三十歲以下官員須改說漢語。
- 改漢姓：皇室拓跋氏改姓元，其他鮮卑貴族亦改漢姓。
- 鼓勵胡漢通婚，並定姓族門第，使鮮卑貴族與漢人士族合流。
- 改籍貫：遷洛鮮卑人死後葬於河南，不得歸葬平城。$card$, 1),
  ($card$a_southern_clans_01$card$, $card$a_southern_clans$card$, $card$南朝士族走向衰落的原因有哪些？$card$, $card$- 寒人掌機要：南朝皇帝多出身寒微，重用寒人掌握機要職務，士族僅保留清貴虛位。
- 士族自身腐化：崇尚清談、不習武事、不理實務，能力日衰。
- 婚宦封閉：堅持門第婚姻，人丁日少，政治力量萎縮。
- 戰亂打擊：侯景之亂期間大量士族被殺，元氣大傷。$card$, 1),
  ($card$a_kaihuang_01$card$, $card$a_kaihuang$card$, $card$隋文帝在政治制度上有何重要改革？$card$, $card$- 中央確立三省六部制：內史省（決策）、門下省（審議）、尚書省（執行），尚書省下設六部，分工明確、互相制衡。
- 地方精簡行政：廢郡，改州、郡、縣三級為州、縣兩級，裁汰冗官，節省開支。
- 選官改革：廢除九品中正制，改以分科考試選拔人才，為科舉制度奠基。
- 頒行《開皇律》：刪減酷刑，量刑較寬，為後世法律藍本。$card$, 1),
  ($card$a_zhenguan_01$card$, $card$a_zhenguan$card$, $card$唐太宗如何廣開言路、虛心納諫？$card$, $card$- 鼓勵臣下直言：重用魏徵等諫臣，魏徵先後進諫二百餘事，太宗多加採納。
- 制度保障：令諫官隨宰相入閣議事，參與決策；並重視門下省封駁詔令之權。
- 自我反省：太宗謂「以銅為鏡，可以正衣冠；以古為鏡，可以知興替；以人為鏡，可以明得失」。
- 作用：減少施政失誤，政治清明，為貞觀之治的重要基礎。$card$, 1),
  ($card$a_kaiyuan_01$card$, $card$a_kaiyuan$card$, $card$唐玄宗開元年間有哪些主要施政措施？$card$, $card$- 任用賢相：先後重用姚崇、宋璟等賢相，整頓朝政。
- 整頓吏治：精簡機構、裁汰冗官，重視地方官的考核與選任。
- 檢括逃戶：命宇文融括戶，增加國家戶口及稅收。
- 抑制佛教：沙汰偽濫僧尼，禁止新建寺院，減少財政負擔。
- 崇尚節儉：禁止奢侈，焚毀宮中珠玉錦繡以示決心。$card$, 1),
  ($card$a_early_qing_01$card$, $card$a_early_qing$card$, $card$雍正帝設立軍機處如何加強君主集權？$card$, $card$- 設立背景：雍正年間因西北用兵，設軍機房處理緊急軍務，後改稱軍機處，成為常設機構。
- 軍機大臣只是兼職，無固定編制及品級，由皇帝親自挑選，隨時可撤換。
- 只承旨辦事：軍機大臣跪受筆錄皇帝旨意，沒有決策權。
- 廷寄制度：諭旨經軍機處直接寄送地方官，不經內閣，保密而迅速。
- 結果：議政王大臣會議及內閣權力被架空，君權達至頂峰。$card$, 1),
  ($card$b_socialism_01$card$, $card$b_socialism$card$, $card$第一個五年計劃（1953–1957）的內容及成效如何？$card$, $card$- 內容：優先發展重工業，在蘇聯援助下建設 156 個重點項目。
- 同步推行三大改造：對農業、手工業及資本主義工商業進行社會主義改造。
- 成效：各項指標超額完成，初步建立工業化基礎（如長春第一汽車製造廠、武漢長江大橋）。
- 局限：輕重工業發展失衡，農業及輕工業相對落後。$card$, 1),
  ($card$b_reform_opening_01$card$, $card$b_reform_opening$card$, $card$改革開放初期，農村推行的家庭聯產承包責任制有何內容及影響？$card$, $card$- 背景：1978 年十一屆三中全會確立改革開放路線；同年安徽鳳陽小崗村農民率先「包產到戶」。
- 內容：土地仍屬集體所有，由農戶承包經營；「交夠國家的，留足集體的，剩下都是自己的」。
- 影響：提高農民生產積極性，糧食產量大增，農民收入提高；釋放大量農村勞動力，促進鄉鎮企業發展。$card$, 1),
  ($card$b_opium_war_01$card$, $card$b_opium_war$card$, $card$鴉片戰爭（1840–1842）爆發的原因是甚麼？$card$, $card$- 根本原因：英國工業革命後亟需開拓海外市場，惟清廷實行閉關政策（一口通商、公行制度），阻礙英國擴展貿易。
- 中英貿易失衡：英國對華長期入超，遂大量走私鴉片以扭轉逆差，導致中國白銀外流、銀貴錢賤。
- 外交衝突：馬戛爾尼使團（1793）及阿美士德使團（1816）要求擴大通商均告失敗，雙方在禮儀及平等外交上分歧嚴重。
- 導火線：1839 年林則徐虎門銷煙，加上林維喜事件後中英關係惡化，英國以保護商人為藉口出兵。$card$, 1),
  ($card$b_opium_war_02$card$, $card$b_opium_war$card$, $card$《南京條約》（1842）及其附約的主要內容是甚麼？$card$, $card$《南京條約》：
- 割讓香港島予英國。
- 開放廣州、廈門、福州、寧波、上海五口通商，准英人攜眷居住，並設領事。
- 賠款二千一百萬銀元。
- 廢除公行制度，准英商自由貿易。
- 協定關稅：英商進出口貨物稅率須經雙方議定。
附約（1843 年《五口通商章程》及《虎門條約》）：
- 領事裁判權：英人在華犯法由英國領事按英國法律審理。
- 片面最惠國待遇：清廷日後給予他國的特權，英國可一體均霑。$card$, 2),
  ($card$b_opium_war_03$card$, $card$b_opium_war$card$, $card$鴉片戰爭對中國造成了哪些影響？$card$, $card$- 主權受損：喪失領土、關稅自主及司法主權，中國開始淪為半殖民地。
- 經濟：外國商品湧入通商口岸，衝擊傳統手工業，自然經濟逐步解體；賠款及白銀外流加重人民負擔，社會矛盾激化，間接促成太平天國起事。
- 思想：部分士人開眼看世界，如林則徐編譯《四洲志》、魏源著《海國圖志》，提出「師夷長技以制夷」。
- 局限：清廷整體仍未覺醒，以「撫夷」心態處理外交，問題未能解決，種下第二次鴉片戰爭的伏線。$card$, 3),
  ($card$b_second_opium_01$card$, $card$b_second_opium$card$, $card$英法聯軍之役（第二次鴉片戰爭，1856–1860）的起因是甚麼？$card$, $card$- 根本原因：英、法等國不滿《南京條約》所得利益，要求修約以擴大在華權益，遭清廷拒絕。
- 廣州入城問題：英人要求進入廣州城，屢遭粵民反對，雙方積怨。
- 導火線：英國藉「亞羅號事件」（1856）、法國藉「馬神甫事件」（西林教案）為口實，聯合出兵。$card$, 1),
  ($card$b_sino_japanese_01$card$, $card$b_sino_japanese$card$, $card$中國在甲午戰爭（1894–1895）中戰敗的原因有哪些？$card$, $card$- 清廷腐敗：挪用海軍經費修建頤和園，北洋艦隊自 1888 年後再無添置新艦。
- 戰略失誤：李鴻章「避戰保船」，北洋艦隊困守威海衛，最終全軍覆沒。
- 指揮不統一：各地軍隊互不統屬，只有北洋水陸軍應戰，幾成「李鴻章一人敵一國」。
- 日本準備充足：明治維新後國力日強，蓄意擴張，軍隊訓練及裝備均佔優勢。$card$, 1),
  ($card$b_eight_nation_01$card$, $card$b_eight_nation$card$, $card$《辛丑條約》（1901）的主要內容是甚麼？$card$, $card$- 賠款四億五千萬兩白銀，分 39 年還清，連利息共約九億八千萬兩，以關稅、鹽稅等作擔保。
- 劃定北京東交民巷為使館界，界內不准華人居住，各國可派兵駐守。
- 拆毀大沽炮台及北京至海口沿線炮台，准許列強在北京至山海關鐵路沿線駐兵。
- 清廷須永禁軍民成立或加入反帝組織，違者處死。
- 懲辦支持義和團的官員，並派親王、大臣赴德、日謝罪。$card$, 1),
  ($card$b_anti_japanese_01$card$, $card$b_anti_japanese$card$, $card$中國在抗日戰爭中取得最後勝利的原因有哪些？$card$, $card$- 全民團結抗戰：西安事變後國共第二次合作，建立抗日民族統一戰線。
- 持久戰略：以空間換取時間，正面戰場與敵後戰場互相配合，消耗日軍力量。
- 國際援助：太平洋戰爭爆發後，中國與美、英等國結盟，獲得物資及軍事支援。
- 日本戰線過長：兵力及資源不足，最終在美國投下原子彈及蘇聯出兵後宣佈投降（1945 年）。$card$, 1),
  ($card$b_may_fourth_01$card$, $card$b_may_fourth$card$, $card$五四運動（1919）爆發的導火線是甚麼？$card$, $card$- 1919 年巴黎和會上，中國作為戰勝國，要求收回德國在山東的權益，卻被列強議決轉讓予日本。
- 北洋政府代表竟準備在和約上簽字，消息傳回國內，群情激憤。
- 5 月 4 日北京學生遊行示威，提出「外爭主權，內除國賊」，火燒趙家樓，運動由此爆發。$card$, 1),
  ($card$b_xinhai_01$card$, $card$b_xinhai$card$, $card$辛亥革命（1911）能夠成功推翻清朝的原因有哪些？$card$, $card$- 清廷失盡人心：「皇族內閣」暴露假立憲面目，立憲派轉而支持革命。
- 鐵路國有政策引發保路運動，清廷調湖北新軍入川鎮壓，武昌防務空虛。
- 革命黨人長期宣傳及策動起義，新軍中革命思想普及，武昌起義後各省紛紛響應獨立。
- 袁世凱乘機逼宮：清廷起用袁世凱，袁氏與革命黨議和，逼使宣統帝於 1912 年退位。$card$, 1),
  ($card$p2_confucius_01$card$, $card$p2_confucius$card$, $card$孔子「仁」的思想有何內涵？$card$, $card$- 仁者愛人：「仁」以愛人為核心，推己及人。
- 忠恕之道：「己欲立而立人，己欲達而達人」為「忠」；「己所不欲，勿施於人」為「恕」。
- 克己復禮：「克己復禮為仁」，約束自己，使言行合乎禮的規範。
- 孝悌為本：「孝弟也者，其為仁之本與」，由家庭倫理推廣至社會。
- 仁禮相成：「人而不仁，如禮何？」仁是禮的內在精神，禮是仁的外在表現。$card$, 1),
  ($card$p2_confucius_02$card$, $card$p2_confucius$card$, $card$孔子的政治主張有哪些？$card$, $card$- 德治：「為政以德，譬如北辰」；「道之以德，齊之以禮，有恥且格」，反對單靠刑罰治民。
- 正名：「君君、臣臣、父父、子子」，主張恢復周禮秩序；「名不正，則言不順；言不順，則事不成」。
- 重視民生：「足食，足兵，民信之矣」，並以民信為立國根本；主張「庶之、富之、教之」，先富後教。
- 輕徭薄賦：「節用而愛人，使民以時」。
- 舉用賢才：「舉直錯諸枉，則民服」。$card$, 2),
  ($card$p2_confucius_03$card$, $card$p2_confucius$card$, $card$孔子在教育上有何貢獻？$card$, $card$- 開創私學：打破「學在官府」的局面，主張「有教無類」，相傳弟子三千，賢者七十二人。
- 因材施教：按學生性格施教，例如子路與冉有同問「聞斯行諸」，孔子答案各異。
- 啟發式教學：「不憤不啟，不悱不發」，重視引導學生主動思考。
- 學思並重：「學而不思則罔，思而不學則殆」。
- 整理典籍：整理《詩》、《書》、《禮》、《樂》、《易》、《春秋》，保存古代文化。
- 後世尊為「至聖先師」、「萬世師表」。$card$, 3),
  ($card$p2_sima_qian_01$card$, $card$p2_sima_qian$card$, $card$司馬遷《史記》的體例及史學地位如何？$card$, $card$- 體例：開創紀傳體，全書 130 篇，包括本紀 12 篇、表 10 篇、書 8 篇、世家 30 篇、列傳 70 篇。
- 記事範圍：上起黃帝，下迄漢武帝，為中國第一部紀傳體通史。
- 編撰宗旨：「究天人之際，通古今之變，成一家之言」。
- 地位：紀傳體為歷代正史沿用，列「二十四史」之首；魯迅譽為「史家之絕唱，無韻之離騷」。$card$, 1),
  ($card$p2_wang_anshi_01$card$, $card$p2_wang_anshi$card$, $card$王安石變法中的青苗法有何內容及目的？$card$, $card$- 內容：在青黃不接時，由官府貸款或貸糧予農民，夏秋收成後連本帶息（約二分）歸還。
- 目的：抑制豪強高利貸剝削，紓解農民困境，同時增加政府收入。
- 流弊：地方官為求政績強迫農民借貸（抑配），反成擾民之政。$card$, 1),
  ($card$p2_liang_qichao_01$card$, $card$p2_liang_qichao$card$, $card$梁啟超在《新史學》（1902）中如何批評傳統史學？$card$, $card$指出舊史學有「四蔽」：
- 知有朝廷而不知有國家
- 知有個人而不知有群體
- 知有陳跡而不知有今務
- 知有事實而不知有理想
以及「二病」：
- 能鋪敘而不能別裁
- 能因襲而不能創作
主張史學應敘述人群進化的現象，以激發國民愛國心，開啟「史界革命」。$card$, 1)
on conflict (id) do nothing;

-- 完成！檢查方法見 SUPABASE_SETUP.md「老師後台設定」一節。
