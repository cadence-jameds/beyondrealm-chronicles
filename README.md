# Beyondrealm Chronicles（異界遠征錄）

**v0.1.0-prototype** 是單機放置遠征原型。你從異界的苔橋鎮出發，招募永久夥伴、準備補給與戰術，讓隊伍自動探索邊境廢棄礦坑。旅程以文字日誌呈現；返城後可以整理物資、療傷、研習，再自行決定下一趟。

- **Windows x64**：完整解壓交付 ZIP，雙擊 `Start-Beyondrealm.bat`。
- **Linux x64**：執行 `Beyondrealm-linux-x64`，瀏覽器開同一個本機網址。
- **手機**：以瀏覽器開啟已部署的 HTTPS 驗收站；首次載入完成後可用 PWA 斷網遊玩。沒有 APK。
- **資料**：遊戲計算與存檔都在玩家裝置。離線 ZIP 和 Pages 不是同一份瀏覽器存檔，可透過備份移轉。
- **原型界線**：一城一坑；平衡與內容可調，正式遷移和 World Pulse 正式演化未開放。已知限制見驗收報告。

## 本機開發

Node.js 24，`npm ci`、`npm run dev`。執行 `npm run check`、`npm test`、`npm run build` 檢查。Go 1.25 用於交付包的跨平台啟動器，玩家不需安裝。

遊戲母版與工程驗證資產位於 `docs/spec/`，只進私人原始碼與測試，不進公開站點或玩家包。完整啟動說明見 `docs/PLAY-OFFLINE.txt`。
