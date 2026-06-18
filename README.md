# 🀄 日麻計算機

日本麻將役種・符數計算機，支援赤寶牌・AI 解說・拍照識別手牌。

## 功能
- 點擊輸入全種類手牌（萬/餅/索/字牌 + 赤寶牌）
- 自動判定役種與符數
- 正確計算得點（含本場數）
- 支援：天和・地和・九連寶燈・国士無双・役滿全種
- AI 詳細解說（Claude）
- 拍照識別手牌
- 深色 / 淺色模式

---

## 部署方法（Vercel，免費）

### 第一步：準備程式碼

```bash
# 安裝依賴
npm install

# 本地測試（需先設定 .env.local）
cp .env.example .env.local
# 編輯 .env.local，填入你的 Anthropic API Key
npm run dev
```

### 第二步：推上 GitHub

```bash
git init
git add .
git commit -m "init: mahjong calculator"
git branch -M main
git remote add origin https://github.com/你的帳號/mahjong-calculator.git
git push -u origin main
```

### 第三步：部署到 Vercel

1. 前往 [vercel.com](https://vercel.com) 並登入（可用 GitHub 帳號）
2. 點擊 **Add New Project**
3. 選擇剛剛推上去的 repo
4. 在 **Environment Variables** 新增：
   - Key: `ANTHROPIC_API_KEY`
   - Value: 你的 API Key（從 [console.anthropic.com](https://console.anthropic.com) 取得）
5. 點擊 **Deploy**

完成後會得到 `https://你的專案名稱.vercel.app` 的網址。

---

## 取得 Anthropic API Key

1. 前往 https://console.anthropic.com
2. 登入或註冊帳號
3. 左側選單 → **API Keys** → **Create Key**
4. 複製 Key（`sk-ant-...` 開頭）貼入 Vercel 環境變數

> ⚠️ API Key 請勿提交到 Git！`.gitignore` 已設定忽略 `.env.local`。

---

## 專案結構

```
mahjong-calculator/
├── api/
│   └── chat.js          # Vercel Serverless Function（API Proxy）
├── public/
│   └── index.html
├── src/
│   ├── main.jsx         # React 入口點
│   └── App.jsx          # 主程式（計算機全部邏輯 + UI）
├── .env.example         # 環境變數範本
├── .gitignore
├── package.json
├── vercel.json          # Vercel 路由設定
└── vite.config.js
```
