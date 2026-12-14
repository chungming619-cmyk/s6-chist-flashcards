# Supabase 設定指南

這份指南帶你一步步完成雲端設定，讓同學可以用「班別學號＋密碼」登入，在手機同電腦之間同步溫習進度。全程大約 15 分鐘，**全部免費**。

> 未完成設定前，網站會自動以「本地預覽模式」運作（資料只存在該部裝置的瀏覽器），所有功能都可以先試用。

---

## 第一步：建立免費 Supabase 專案

1. 前往 <https://supabase.com>，按 **Start your project**，用 GitHub 帳號或電郵註冊。
2. 按 **New project**：
   - **Name**：例如 `s6-chist-flashcards`
   - **Database Password**：按 Generate 產生，並自行記低（日後一般用不到）
   - **Region**：請揀 **Southeast Asia (Singapore)** 或 **Northeast Asia (Tokyo)**
     ——這兩個區域離香港及中國內地最近，連線最穩定。
   - **Pricing Plan**：Free
3. 按 **Create new project**，等候約 1–2 分鐘完成建立。

> [!NOTE]
> 免費專案如連續 7 日無人使用會自動「暫停」。暫停後到後台按 **Restore** 即可恢復，資料不會遺失。考試期間學生每日使用，一般不會被暫停。

---

## 第二步：關閉電郵確認（Confirm Email）

同學只輸入帳號名稱，系統會自動轉成虛擬電郵（例如 `6a01@s6hist.local`），這些電郵是收不到信的，所以必須關閉電郵確認：

1. 左邊選單 → **Authentication** → **Sign In / Providers**（舊版介面為 **Providers** → **Email**）。
2. 確保 **Email** 已啟用（Enable Email provider）。
3. 將 **Confirm email** 關閉（OFF）。
4. 按 **Save**。

建議同時調整：

- **Authentication → Rate Limits**：全班可能在同一個學校網絡（同一 IP）同時註冊，建議將「Sign-ups and sign-ins」相關上限調高（例如每小時 100 次以上），以免上堂時出現「嘗試次數過多」。
- **Minimum password length**：保持 6（與網站要求一致）。

---

## 第三步：執行 SQL 建立資料表及安全規則

1. 左邊選單 → **SQL Editor** → **New query**。
2. 打開本專案的 [`SUPABASE_SETUP.sql`](./SUPABASE_SETUP.sql)，**複製全部內容**貼上。
3. 按右下角 **Run**，見到 `Success. No rows returned` 即完成。
4. 到 **Table Editor** 檢查：應見到 `user_progress` 及 `custom_cards` 兩個資料表，並標示 **RLS enabled**。

> Row Level Security（RLS）確保每位同學只能讀取、新增、修改及刪除自己的紀錄，其他人（包括其他同學）都看不到。

---

## 第四步：取得 Project URL 及 Anon Key

1. 左邊選單 → **Project Settings**（齒輪圖示）→ **API**（新版介面在 **Data API** 及 **API Keys**）。
2. 複製以下兩項：
   - **Project URL**：形如 `https://abcdefghijk.supabase.co`
   - **anon public key**（或新版的 **Publishable key**）：一長串文字

> [!WARNING]
> 只可以用 **anon / publishable** key。**切勿**使用 `service_role` / secret key——這條 key 可以繞過所有安全規則，絕對不可以放入網站或 GitHub。

### 本機測試（可選）

在專案根目錄建立 `.env` 檔（可複製 `.env.example`）：

```env
VITE_SUPABASE_URL=https://abcdefghijk.supabase.co
VITE_SUPABASE_ANON_KEY=你的anon_key
```

然後執行：

```bash
npm install
npm run dev
```

頁面頂部的「本地預覽模式」提示消失，即代表已成功連接雲端。

---

## 第五步：設定 GitHub Secrets 並自動部署至 GitHub Pages

1. 打開 GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**，新增兩個 secret：

   | Name | Secret |
   | --- | --- |
   | `VITE_SUPABASE_URL` | 第四步的 Project URL |
   | `VITE_SUPABASE_ANON_KEY` | 第四步的 anon key |

2. **Settings** → **Pages** → **Build and deployment** → **Source** 選擇 **GitHub Actions**。
3. 推送任何改動到 `main` 分支（或到 **Actions** 分頁 → **Deploy to GitHub Pages** → **Run workflow** 手動執行）。
4. 約 1–2 分鐘後，網址會顯示在 **Settings → Pages**，格式為：
   `https://<你的GitHub帳號>.github.io/s6-chist-flashcards/`

> 網站使用 Hash 路由（網址帶 `#/`），在 GitHub Pages 子路徑下重新整理亦不會出現 404。

---

## 另一選擇：部署至 Netlify

1. 登入 <https://app.netlify.com> → **Add new site** → **Import an existing project** → 連接 GitHub 並揀選此 repo。
2. Build 設定會自動讀取 `netlify.toml`（Build command：`npm run build`；Publish directory：`dist`）。
3. **Site configuration → Environment variables** 新增 `VITE_SUPABASE_URL` 及 `VITE_SUPABASE_ANON_KEY`。
4. 按 **Deploy**。之後每次推送到 `main` 都會自動重新部署。

> [!TIP]
> 中國內地對 `github.io` 及 `netlify.app` 的連線質素間中會有波動。如有內地同學反映開啟緩慢，可考慮兩個平台都部署作後備，或綁定自訂網域。網站本身沒有使用任何 Google 服務、外部字體或 CDN。

---

## 日常管理

### 更新官方題庫
編輯 `src/data/officialCards.js`（檔案頂部有詳細說明），推送到 GitHub 後自動重新部署。**學生的進度及自訂卡片完全不受影響**。謹記：已發佈題目的 `id` 不要更改。

### 同學忘記密碼
1. Supabase 後台 → **Authentication** → **Users**。
2. 搜尋該同學的帳號（例如 `6a01@s6hist.local`）。
3. 按該行右邊的「⋯」→ 選擇重設／更新密碼（介面版本不同，選項名稱可能略有分別），設定新密碼後告知同學。

### 刪除同學帳號
在 **Authentication → Users** 刪除該用戶，其所有進度及自訂卡片會自動一併刪除（`on delete cascade`）。

### 常見問題

| 問題 | 解決方法 |
| --- | --- |
| 註冊時顯示「系統尚未關閉電郵確認功能」 | 回到第二步，確認 **Confirm email** 已關閉並已按 Save |
| 顯示「嘗試次數過多」 | 到 **Authentication → Rate Limits** 調高上限 |
| 部署後仍顯示「本地預覽模式」 | 檢查 GitHub Secrets 名稱是否完全正確（區分大小寫），然後重新執行 workflow |
| 登入後顯示「未能載入溫習紀錄」 | 確認已執行 `SUPABASE_SETUP.sql`；如專案被暫停，到後台按 Restore |

---

## 老師後台設定（線上管理官方題庫＋全班進度檢視）

完成上述基本設定後，如要啟用「老師後台（`#/teacher`）」及雲端官方題庫：

1. **先在網站註冊老師帳號**：打開網站，點選「新同學註冊」，建立老師帳號 **`cmchan`**（系統會自動存成 `cmchan@s6hist.local`）。
2. **執行老師 SQL**：前往 Supabase 後台 → **SQL Editor** → **New query**，貼上 [`SUPABASE_TEACHER_SETUP.sql`](./SUPABASE_TEACHER_SETUP.sql) 全部內容並按 **Run**。
   - 腳本可重複執行，不會覆蓋既有題目或影響學生的 `user_progress`／`custom_cards` 紀錄。
   - 會自動建立 `teachers`、`official_cards`、`excluded_students` 三個資料表與 4 個老師專用安全函式，並將原本 28 張示範題原 ID 遷移至 `official_cards`。
3. **驗證結果**：在 SQL Editor 執行以下查詢確認設定成功：
   ```sql
   select
     (select count(*) from public.teachers) as teacher_count,
     (select count(*) from public.official_cards) as official_card_count;
   ```
   應見到 `teacher_count = 1` 及 `official_card_count = 28`。
4. **登入檢查**：以 `cmchan` 登入網站，頂部導覽列會出現「老師後台」按鈕；用一般學生帳號登入則不會出現該按鈕，手動進入 `#/teacher` 亦會即時跳回主頁。

---

## 課題完成日期與多輪溫習紀錄設定

如要啟用「課題完成日期紀錄」與「多輪重溫紀錄」功能（含老師後台的完成輪次檢視）：

1. 前往 Supabase 後台 → **SQL Editor** → **New query**。
2. 貼上 [`SUPABASE_REVIEW_HISTORY_SETUP.sql`](./SUPABASE_REVIEW_HISTORY_SETUP.sql) 全部內容並按 **Run**，見到 `Success. No rows returned` 即完成（可重複執行，不影響既有資料）。
3. 在 **Table Editor** 確認已建立 `topic_completions` 資料表並標示 **RLS enabled**；學生只可讀取及新增自己的紀錄，無法刪除既有歷史。
