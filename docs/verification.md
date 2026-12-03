# v0.1.0-prototype 驗收範圍與可重現方法

基準：v0.6.1 統一規格及 RC2，私有原型 profile，不是正式存檔或 DEMO。具體執行的 commit、環境與截圖對照放在證據包的 `browser-results.json`，不是把原規格的規劃項目當通過。

## 測試入口

- `npm ci && npm run check && npm test && npm run build`：嚴格型別、Vitest（隔離核心、原型領域、儲存介面、整合）、建置。
- `node tests/prototype-browser.mjs`：用 Playwright Chromium 開啟 production bundle，真 localhost 子路徑、實際按鈕、真 Worker/IDB。包含手機觸控模擬、斷開網路重開並操作、使用隔離時鐘的完整遠征和返城。若不用預設 Chromium，以 `CHROMIUM_PATH=/path/to/chromium` 指定。不要用正式瀏覽器 profile 進行測試。
- `tests/storage-browser.mjs` 與 `tests/kernel-browser.mjs`：各自開啟本地 Vite，執行真 Chromium 中的達期事件、持久命令、兩分頁 Web Locks/CAS、備份損毀拒絕及故障注入。端口和指令見測試程式與 `src/storage/README.md`。
- G13 素材：`python3 docs/art-manifest.py`；用 Pillow、SVG 解析及 SHA-256 印證檔案；`docs/art-manifest.contact.webp` 是接觸表，不是 UI 截圖。
- 特定 HEAD 用 `GAME_COMMIT=<SHA> npm run build` 產生遊戲版本資料，`GO=/path/to/go tools/package.sh` 從該次產物打包、CRC 核對。正常玩家不需 Git、Node、Go 或網路。

## 原設計矩陣

主規格內只附原 99 項的 ID 範圍，未附每項原始步驟與斷言；不把下列表格或實作測試臆對成原測試。逐號列在 `verification-legacy.tsv`，全部 `NOT RUN`。E01 另如下：

| 項目 | 目前支持的證據 | 未覆蓋 |
|---|---|---|
| E01-G01 | 500 RNG 原作者向量、50 續抽、72 範圍向量，Node 與部分 Chromium Worker | Android 真機 BLOCKED |
| E01-G02 | T420 測試專用；以獨立 22 領域／T440 原型表與雜湊、固定點、階段及邊界回歸 | 原型數值未代表正式平衡 |
| E01-G03 | 同刻多人 Downed、只鎖一次、穩定後不恢復深入；原型整合另有有時長返城 | 無真機證據 |
| E01-G04 | 8h 一次與八次 1h，持久存檔重開語義雜湊一致；實際戰鬥中 checkpoint 對照 | 未做所有可能輸入壓力測試 |
| E01-G05 | 戰鬥開始付費、合法完成才給熟練、中斷不退款、戰鬥資料重開 | 完成後故障與所有消耗品不同技能組合未逐一核對 |
| E01-G06 | 真 IDB abort、合成 quota 注入及 CAS 衝突，保存最後有效狀態 | 完成後 OS 斷電不可聲稱通過 |
| E01-G07 | 真雙頁 Web Locks、版本衝突、Worker 終止後持久收件，重送意圖不重扣 | 非所有類型命令競爭的完整矩陣 |
| E01-G08 | 原型配置、規則釘選、備份校驗與拒絕不相容；已保存當前版本可重開 | 未來正式版本遷移 NOT RUN |
| E01-G09 | 純核心檢查回退、90 日時間確認、重錨與一年合法時間；原型時鐘暫停亦驗 | 沒有實際等待一年的測試 |
| E01-G10 | 隔離 fixture 的 WP 障礙與恢復；原型 disabled 可跑完主線 | WP-1 與正式世界脈動不在授權原型內 |
| E01-G11 | 程式限制最近 20 趟詳細報告，人物／事實／收據在獨立資料列 | 21 趟瀏覽器實跑 NOT RUN |
| E01-G12 | 真 Chromium 備份匯出、拒收損毀、明確確認後還原、保存舊資料並重新開啟 | 非正式版遷移 |

## G13 / G14

- 素材全部本地，實機改用本文字介面、已發現的地圖，正常遊戲不呈現敵人即時作戰棋盤。
- 360／390／430、1280×720、1920×1080、3440×1440 的 Chromium 版面核對；手機是觸控模擬，Android 真機 BLOCKED。
- 原型的 B1 瀏覽器完整循環使用隔離 Worker 的注入時間，沒有改存檔、HP、戰果或地點；另以實際 1:1 等待測通「到入口營地再按安全返程」的路線。兩者不可互相冒充。
- 整合回歸種子 `fe…`：經合法招募、探索、療程、交付後修好升降梯，首勝礦巢巨甲蟲並帶回至少三份硬殼。種子 `44…`：隊員倒下後撤退鎖定並完成實際有耗時的返城。這兩項以型別化引擎執行，不是玩家逐分鐘錄影。

## 已知範圍、暫用內容

- 原型內容表在 `src/game/content.ts`、`src/rules/catalog.ts`、`src/expedition/`。原型生命、價格、經驗、道具、補給重量、遭遇與療程皆非正式平衡數值；角色、遊戲時間和成長機制不會因離線加倍。
- 四名夥伴、五項委託、一座城鎮／一座四層礦坑、六項已實作技藝。沒有 180 術法全集、多世界、正式 WP、跨裝置同步或永久版遷移。
- 全隊無法繼續撤離採有耗時的主角保護與失蹤判定，不增加未定案的永久死亡機率。永久死者不得復活的規則仍保留，死亡門檻、正式救援平衡將另定。
- 桌面執行檔含 Windows x64 及 Linux x64。Windows 標準啟動檔與 Linux 同一原始碼；目前雲端沒有 Windows 真機，不把檔案格式檢查當執行通過。
- Pages 一律只發布建置產物；private repo 的存取性、Pages 可用性和網頁版／ZIP HEAD 證據獨立確認。不共用兩種 origin 的本機進度。
