# Beyondrealm Chronicles（異界遠征錄）

**v0.5.0-prototype** 是單機放置遠征遊戲。從苔橋鎮招募夥伴、準備補給及戰術，選定目標後查看預估返城時間，再由隊伍自行勘查與戰鬥。即使離開遊戲，合法經過的時間也會在下次開啟時補算。行進與戰果寫在冒險手札，只有確實帶回城鎮的物資才會入庫。

**[網頁試玩](https://cadence-jameds.github.io/beyondrealm-chronicles/)** · [更新紀錄](CHANGELOG.md) · [世界及玩法內容](docs/world-v0.2.md)

- **第一次遊玩**：城鎮選「規劃遠征」，先挑礦坑外圍或曬穗原野的第一段。可以先招募一位夥伴、買補給，再在同一本手札檢視隊伍、路線及返城估時。
- **世界**：五座城鎮、十個可勘查地區。完成曬穗原野的勘查並返城，可往垂柳村、垂影森林或琥珀磨坊鎮。返城不是瞬移，途中也不能重接一趟遠征。
- **Windows x64**：完整解壓交付 ZIP，雙擊 `Start-Beyondrealm.bat`。**Linux x64**：執行 `Beyondrealm-linux-x64`。詳細說明見 [離線啟動說明](docs/PLAY-OFFLINE.txt)。
- **手機**：以瀏覽器開啟 HTTPS 試玩網址；首次必要資產載入完成後可用 PWA 斷網遊玩。未提供 APK。
- **存檔**：運算與存檔均在裝置。離線 ZIP 和 Pages 的瀏覽器存檔各自獨立，以設定中的備份移轉。建議升級前先匯出一份 v0.1 備份；v0.2 進度不支援降級。新版首次改寫舊格式前會保護一份舊版資料。
- **原型界線**：World Pulse 仍凍結；平衡數值和長玩節奏還要觀察。不提供線上服務、自動重派或正式版承諾。

## 本機開發

Node.js 24，`npm ci`、`npm run dev`。執行 `npm run check`、`npm test`、`npm run build`。Go 用於編譯交付包的跨平台啟動器，玩家不需安裝。工程驗證、規格與測試來源位於 `docs/` 和 `tests/`，不會放進 Pages 或玩家 ZIP。規格對照及已知限制見 [v0.5 進程與取得方式](docs/adventure-v0.5.md) · [v0.4 與 v0.6.1 差異](docs/compliance-v0.4-v0.6.1.md) · [v0.3 驗收報告](docs/verification-v0.3.md) · [文字戰報改版](docs/battle-journal-v0.3.1.md)。
