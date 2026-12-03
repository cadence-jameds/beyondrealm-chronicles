# v0.1 原規格符合性稽核暨 v0.2 改善順序

本稽核鎖定 [v0.1.0 實際交付來源 `116270f007fb0733ec89f2917c6701e31e46e5ec`](https://github.com/cadence-jameds/beyondrealm-chronicles/tree/116270f007fb0733ec89f2917c6701e31e46e5ec)；**不是 v0.2 已完成清單**。用 v0.6.1 統一主規格、參考圖、RC2 優先於 RC1 的技術資料與前置工程驗證資產稽核，並把 v0.2 新開放內容另外標識。輸入 ZIP SHA-256 `2eac03d0f86f86519ec3f029a03d0ed6eef34c98cf3ff981bef79848404affdd`；核對封包與內嵌清單 SHA／位元組及三個內層 ZIP CRC。美術以指名參考圖（1448×1086）比對氣氛而不抄版型、示意角色、地名、時間或數字。

- [原規格逐項矩陣（95 條）](compliance-v0.1-v0.6.1.tsv)：含 G01–G15、§9–11、WP、E01/RC2，程式檔與測試名為基準 commit 中的相對路徑。設計相近的同章條文合併在一列，但不因單元向量通過而抹去未接玩家鏈路的落差。
- [v0.2 指定的 27 個功能畫面，與 v0.1 基準一一對照](compliance-v0.2-view-baseline.tsv)：這些是功能面，不強制分成 27 個導航頁。
- [發行當時的驗證索引](verification.md)／[原 99 項稽核表](verification-legacy.tsv)：原 99 項規格的分組有保留，未取得可把 71 個程式測試逐一映回原 99 項的證據，故仍是 NOT RUN。

**狀態定義：** FULL＝該列明列範圍有與規格一致的可重驗證據；PARTIAL＝存在且有部分證據，尚缺規格所需子能力、介面或全鏈路；MISSING＝玩家所需能力不存在（即使程式已有可用的部分資料）；CONFLICT＝基準明確與凍結行為不同，應設版本安全改進而非直接覆寫既有進度；NOT VERIFIED＝證據不足，不推斷功能不存在；DEFERRED＝尚未允許、需要決議或原里程碑明確排除。P0 先解玩家阻礙或存檔/規則風險，P1 隨原型方案完成，P2 後續驗收，P3 保持未啟用。

## v0.1 真正證明了什麼

1. 交付 ZIP（SHA-256 `e22afd223bc4cc018a2d0e5b9af7172babafc285ab70927e4649463efd3ce25d`）、Pages 驗證、QA Bundle 均有對應 commit。QA Bundle 中 `browser-results.json` 的 **BR-PWA-DESKTOP** 證明離線重開、招募付款、寫回持久；**BR-PWA-MOBILE-EMULATION** 證明 390×844 Chromium 模擬觸控和重載，不是 Android/iOS 實機；**BR-WORKER-REAL-CYCLE** 證明瀏覽器中 B1 出征、關頁後試驗時鐘往前、同一 Worker 補算、真實返城結算。在 Linux 驗證解壓後可離線執行；不是 Windows 實機。
2. [測試原始碼](https://github.com/cadence-jameds/beyondrealm-chronicles/tree/116270f007fb0733ec89f2917c6701e31e46e5ec/tests) 還有確定性 8h 對 8×1h／B3 升降梯／B4 Downed 救援／物資不足提前撤退等證據，以及 fixture IndexedDB 跨頁 CAS、注入 quota/abort、備份損壞；不可將其當作一般玩家完整實玩，或當成正式玩家資料表已全面符合 RC2。
3. v0.1 QA 截圖 `01-title-desktop.png`、`02-town-desktop.png`、`03-offline-map.png`、`04-offline-party.png`、`05-mobile-town.png`、`06-mobile-offline-map.png`、`07-expedition-before-reopen.png`、`08-settlement.png`、`09-battle-journal.png`、`10-unzipped-game-offline.png` 在交付 QA Bundle 的 `evidence/`。逐項矩陣缺畫面/紀錄時清楚標程式檢查，不以美術清單或單一總覽截圖代替操作驗證。

## v0.2 先做什麼

1. **遠征資訊先於美化。** [基準計畫](https://github.com/cadence-jameds/beyondrealm-chronicles/blob/116270f007fb0733ec89f2917c6701e31e46e5ec/src/expedition/index.ts#L37-L67) 只有不可見的往返與調查合計；[基準投影](https://github.com/cadence-jameds/beyondrealm-chronicles/blob/116270f007fb0733ec89f2917c6701e31e46e5ec/src/game/projection.ts#L74-L96) 的實際返程還顯示最後礦點。共享整備從鎮／地圖／待命入口進入；使用同一權威路網和時間函式分列去程、探索、正常返程、救援返程、估計回城。預測無資料時明示，不能暴露未發現節點或拿通用估值冒充已排定時刻。驗正向、拒絕、不同分支、回程、救援、重開補算、桌面與窄螢幕。
2. **先保護存檔和時間，再加入更多內容。** [玩家事件配置](https://github.com/cadence-jameds/beyondrealm-chronicles/blob/116270f007fb0733ec89f2917c6701e31e46e5ec/src/game/simulation.ts#L9-L26) 的 TownJob 完成 phase20 與凍結 due-action phase10 不同；[玩家 checkpoint](https://github.com/cadence-jameds/beyondrealm-chronicles/blob/116270f007fb0733ec89f2917c6701e31e46e5ec/src/game/checkpoint.ts#L64-L110) 未完整驗證 RC2 row 型別、閉合後不留到期事件、來源/ID；[玩家收據](https://github.com/cadence-jameds/beyondrealm-chronicles/blob/116270f007fb0733ec89f2917c6701e31e46e5ec/src/game/town.ts#L24-L41) 不含完整 origin/fingerprint/business key。版本化讀取與逐步補新資料；任何舊 pending 不變時序重播，先做 v0.1 舊存檔正常載入、舊在途/救援/學習、同時到期、匯入兩次、損壞隔離與跨頁爭用，再宣稱相容。
3. **G09 救援有實質風險，不只是補動畫。** [基準容量](https://github.com/cadence-jameds/beyondrealm-chronicles/blob/116270f007fb0733ec89f2917c6701e31e46e5ec/src/game/simulation.ts#L46-L79) 固定 12kg＋每人4kg，Downed 也被計入；並用固定救援重量與簡化丟棄。先區分行動者和傷員，實現安全保留、負重與貨物的正式優先序，並驗證所有貨物永遠只有唯一去向、任務保護、隊友互救且不能拿舊存檔當測試品。
4. **有差異的內容，不是複製版圖。** 原 G15 的一城一坑是 v0.1 範圍，並不是原規格失敗；v0.2 開放約 3 城、6–8 可探區、20–30 實用節點、15–25 普怪、4–6 Boss、10–15 傭兵、20–30 任務，是規模指引並以品質為先。新區各有可走路線、風險、獎勵與失敗後復原；先落地資料驅動和帳實驗證，再推數量。世界圖地貌與拓樸分離，原 B1–B4、升降梯、永久發現與既有內容 ID 不替換。
5. **畫面可用和證據完整是兩件事。** G13 重製插圖、素材補齊與跨畫面色彩；G14 先寫玩家可見的資訊和行為，移走假占位。實機或瀏覽器證據標清平台、commit、畫面、步驟與結果；手機模擬/只跑程式不能列成實玩或實機成功。ZIP、Draft PR #1、暫時 Pages 驗收皆綁同一 v0.2 發行 commit；不合併 main、不開商業公開發布。Pages 僅限後續 v0.2 指定驗收管道。
6. **保持封版規則。** 不引入 World Pulse 正式運行、全面 NPC 模擬、返現代、多世界、手動戰鬥、日常簽到、商業功能、正式模式時間加速或自行開永久死亡公式；技術疑義只停受影響範圍。
