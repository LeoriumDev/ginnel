<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo.svg" width="220" alt="Ginnel">
</picture>

**讓印出去的連結一直有效的短網址服務。**

用你自己的網域和 Cloudflare 帳號，不需要管理伺服器。

[![Release](https://img.shields.io/github/v/release/LeoriumDev/ginnel)](https://github.com/LeoriumDev/ginnel/releases) [![Check](https://github.com/LeoriumDev/ginnel/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/LeoriumDev/ginnel/actions/workflows/check.yml) [![License: MIT](https://img.shields.io/github/license/LeoriumDev/ginnel)](LICENSE)

[安裝](docs/setup.md) · [說明文件](https://ginnel.leorium.com) · [更新紀錄](CHANGELOG.md) · [開發計畫](ROADMAP.md)

[English](README.md) · 正體中文

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/link-page-dark.png">
  <img src="docs/link-page-light.png" alt="一個連結的頁面，有每日點擊、來源、國家或地區，以及 QR Code">
</picture>

Ginnel 把長網址變成你自己網域上的短網址，例如 `go.example.com/arch`。你看得到每個連結被點了幾次，但它不會追蹤是誰點的。*Ginnel* 是英國北部的說法，指房子之間的窄巷，也就是一條捷徑。

> [!NOTE]
> Ginnel 還很新。連結、變更紀錄和備份都經過仔細測試，但用過的人還不多。在 Cloudflare 的免費方案上，只要用完每日額度，所有連結都會停用到 UTC 午夜（台灣時間早上 8 點）。印刷之前，請先讀[限制與費用](docs/limits.md)。

說明文件和訪客看到的頁面目前只有英文，管理頁面有正體中文。

## 為什麼用 Ginnel

- **印出去的連結不會失效。** 連結改名之後，舊名稱仍然有效。用過的名稱不會再給別的連結，就算原本的連結已經刪除也一樣。
- **什麼都不會遺失。** 連結的名稱、目的地、備註和狀態，每次變更都會留下紀錄，包括是誰在什麼時候改的。沒有留下紀錄的變更，資料庫會直接拒絕。
- **重視隱私。** 不存 IP 位址，不用 Cookie，也不記錄任何單次造訪。只存加總後的次數，要多詳細由你決定。
- **免費就能用。** 只需要一個小小的 Worker 和一個 D1 資料庫，Cloudflare 的免費方案就夠了。

## 功能

**連結**

- 自己取名稱，例如 `/arch` 或 `/docs/setup`，也可以隨機產生
- 分類、備註、搜尋，以及一次變更多個連結
- 從其他短網址服務的 CSV 或 JSON 檔匯入，也能匯出成 CSV
- 封鎖危險連結，從下一次造訪開始生效

**QR Code**

- 印刷用 SVG，螢幕用 PNG
- 可以換顏色，也可以在中間放任何圖片。手機可能掃不出來的顏色，Ginnel 不會讓你儲存
- 透過 QR Code 的造訪會分開計算

**統計**

- 任意兩天之間的點擊，可以依日、週或月顯示
- 依國家或地區、裝置類型和來源分類，例如 YouTube 或電子報
- 選擇「完整」等級後，還能看到時段、作業系統、瀏覽器，以及訪客從哪個網站點過來
- 機器人和連結預覽會和真人分開顯示

**管理**

- 管理頁面有英文和正體中文
- 引導式安裝，每一步都會檢查
- 一個指令就能更新，而且會先備份
- 還原之後，會自動檢查結果是否正確
- 透過 [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/) 登入，Ginnel 會再檢查一次

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/links-dark.png">
  <img src="docs/links-light.png" alt="連結清單，有分類、備註和最近 7 天的點擊">
</picture>

選擇「完整」等級後，連結的頁面還會顯示：

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/details-dark.png">
  <img src="docs/details-light.png" width="600" alt="依時段、作業系統、瀏覽器和參照網站分類的點擊">
</picture>

## 試用

你需要 [Node.js](https://nodejs.org) 22.19 以上的版本。這會在你自己的電腦上執行，不需要 Cloudflare 帳號：

```bash
git clone https://github.com/LeoriumDev/ginnel.git
cd ginnel
npm ci
npm run dev
```

然後打開 <http://admin.localhost:8787>。

## 安裝

你需要一個放在 Cloudflare 上的網域，以及一個免費的 [Zero Trust](https://developers.cloudflare.com/cloudflare-one/) 團隊，用來登入。建立團隊時，就算選免費方案，Cloudflare 也會要求付款方式。在同一個資料夾執行：

```bash
npx wrangler login
npm run setup
```

安裝程式會詢問你的網址、建立資料庫、說明登入頁面怎麼設定，最後檢查結果。你隨時可以中斷，之後再繼續。[安裝說明](docs/setup.md)有每一步的細節。

以後要更新，執行 `npm run update` 就好。

## 說明文件

所有頁面都在 [ginnel.leorium.com](https://ginnel.leorium.com)，而且可以搜尋。

| 頁面 | 內容 |
|---|---|
| [安裝](docs/setup.md) | 安裝，並帶入原有的連結 |
| [第一個連結](docs/first-link.md) | 建立、計算點擊、印刷、修改 |
| [更新](docs/update.md)、[備份與還原](docs/backup.md)、[移除](docs/remove.md) | 安裝之後的維護 |
| [限制與費用](docs/limits.md) | 免費方案的額度，以及 Ginnel 做不到的事 |
| [隱私](docs/privacy.md) | 存了哪些資料，哪些沒有存 |
| [出問題的時候](docs/runbook.md) | 連結失效、退回舊版本 |
| [運作方式](docs/design.md) | 設計、承諾，以及每個承諾怎麼測試 |
| [相容性](COMPATIBILITY.md) | 新版本可以改變什麼，不能改變什麼 |
| [功能](FEATURES.md)與[開發計畫](ROADMAP.md) | 打算做什麼，以及先後順序 |

## 參與

歡迎回報錯誤或提供小修正。想要新功能，請先[開一個 issue](https://github.com/LeoriumDev/ginnel/issues)，可以用中文寫。[CONTRIBUTING.md](CONTRIBUTING.md) 說明怎麼執行檢查。需要幫忙請看 [SUPPORT.md](SUPPORT.md)。安全問題請[私下回報](SECURITY.md)。

## 授權

[MIT](LICENSE)
