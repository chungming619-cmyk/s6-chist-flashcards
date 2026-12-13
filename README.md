# 中史溫習問答卡（DSE 中國歷史科）

香港中六 DSE 中國歷史科「主動回想」溫習問答卡網站。手機、電腦跨裝置同步，不依賴任何 Google 服務，香港及中國內地均可直接使用。

## 功能

- 以「班別學號＋密碼」登入，毋須電郵；進度經 Supabase 雲端同步
- 22 個課題（甲部 9、乙部 9、卷二 4），個人進度儀表板
- 口頭自測翻卡模式：揭開答案 → 自評「未熟／已掌握」
- 篩選（全部／未熟／未作答／只看自訂）、隨機出題、重置課題進度
- 跨課題「重溫全部未熟題目」
- 個人自訂問答卡（新增、編輯、刪除）
- 鍵盤快捷鍵：`Space` 揭開、`1`／`←` 未熟、`2`／`→` 已掌握
- 未設定 Supabase 時自動進入「本地預覽模式」（localStorage）

## 快速開始

```bash
npm install
npm run dev        # 本地預覽（未設定 .env 時使用 localStorage）
npm run build      # 輸出至 dist/
```

雲端設定及部署：請參閱 [SUPABASE_SETUP.md](./SUPABASE_SETUP.md)。

## 專案結構

```
.
├── .github/workflows/deploy.yml   # GitHub Pages 自動部署
├── SUPABASE_SETUP.sql             # 資料表＋RLS（貼進 SQL Editor 執行）
├── SUPABASE_SETUP.md              # 設定指南
├── netlify.toml                   # Netlify 部署設定
├── .env.example
├── index.html
├── vite.config.js                 # base: './'
├── tailwind.config.js
└── src/
    ├── main.jsx
    ├── App.jsx                    # 版面及路由
    ├── index.css
    ├── data/
    │   ├── curriculum.js          # 22 個課題
    │   └── officialCards.js       # 老師官方題庫（唯讀）
    ├── lib/
    │   ├── supabase.js            # Supabase client／預覽模式判斷
    │   ├── backend.js             # auth、db 抽象層（雲端／localStorage）
    │   ├── account.js             # 帳號 ↔ 虛擬電郵
    │   └── useHashRoute.js        # Hash 路由
    ├── context/
    │   ├── AuthContext.jsx
    │   ├── DataContext.jsx        # 進度＋自訂卡（樂觀更新）
    │   └── ToastContext.jsx
    ├── components/
    │   ├── Header.jsx  PreviewBanner.jsx  Modal.jsx  ConfirmDialog.jsx
    │   ├── ProgressBar.jsx  AnswerText.jsx  CardModal.jsx
    └── pages/
        ├── AuthPage.jsx           # 登入／註冊
        ├── Dashboard.jsx          # 進度總覽＋課題網格
        └── StudyPage.jsx          # 翻卡溫習
```

## 更新官方題庫

編輯 [`src/data/officialCards.js`](./src/data/officialCards.js)（頂部有詳細中文說明）。官方題庫與學生資料完全分離，更新後重新部署不會影響學生進度。