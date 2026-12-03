# G13 原型美術與驗證
- 71 個真正的本機執行資產：1 品牌、14 場景、10 肖像、4 怪物、14 物品、15 技能/屬性/修練及 13 個介面符號。
- 12 個礦坑節點都有美術映射；同一層的支線共用該區插畫。舊升降梯及完成修復使用同一視角的不同圖，不在背景暗示地圖有新連線。
- 點陣為專案原創水彩繪本生成插畫。無第三方 IP、字樣合成 UI 或外部網站依賴。母圖整理在 `art-source/`，發布玩家包只需要 `public/art/`。
- `python3 docs/art-manifest.py` 驗證全部點陣可解碼、SVG XML/尺寸可讀、透明物件確有 Alpha；manifest 記錄尺寸、大小、SHA-256、創作與使用來源。
- `python3 docs/art-manifest.contact.py` 用 FFmpeg librsvg 與 Pillow 實際渲染全部資產為接觸表，人工檢視素材風格、裁切與輪廓。這個接觸表不是遊戲 UI 截圖，也不證明全部頁面已正確載入。
- 本機命令列 Chromium 的執行包缺少底層二進位；本工作未把命令列嘗試記為瀏覽器通過，G14 實機整合由主原型測試另行驗證。

## v0.2.0 水彩手札擴充
- 新增 59 項：8 張獨立場景（包含無字世界地圖）、14 張新角色、20 種新怪物、10 件裝備或地區物品、4 個新技能與 3 個手札向量裝飾。
- 菜單、地名、路線與解鎖標記皆不畫在底圖上；原型以實際節點與路網資料呈現。5 個新地區各有獨立景圖；區內七節點可共用當地環境插畫，不冒稱 35 張獨立場景。
- `python3 docs/art-manifest.py --verify-v2` 為全套素材覆蓋檢查；新增 56 張 WebP 的素材源頭涵蓋同目錄記錄的母圖、對應內容和授權。用 `python3 art-source/build-assets.py` 重建各張 runtime WebP。
- `docs/art-manifest.contact.webp` 是以真正 runtime 素材渲染的對照表，不是遊戲頁面。主原型功能/實機 UI 驗收與素材檢查分離。

## v0.3.0 五城十區素材增量
- 42 個新本機資產：2 城鎮、4 區域、4 名可招募角色、16 種怪物、12 件裝備以及 4 種地區材料。有對應的 9 套原創水彩來源圖，母圖不放進玩家包。
- `python3 docs/art-manifest.py --verify-v3` 核對新增 42 種 ID 各有不同 WebP、實際解碼及素材來源；既有 `--verify-v2` 仍可執行。4 區共新增 28 筆節點視覺映射，即 75 個有效節點引用。
- 原有世界地圖底圖保留；新地點名、路線、時間、可見狀態依遊戲權威資料，不烘焙於圖上。
- 依最終 WebP 重作素材表；這不是遊戲截圖，新增角色招募與其他畫面仍由遊戲整合測試驗證。

## 技能補齊美術
17 種新增技能使用與舊圖區分的 256×256 透明 WebP，按效果設計，並非用系別通用圖冒充。原有技能素材未替換。使用 `python3 docs/art-manifest.py --verify-skills` 檢查解碼、尺寸、獨立雜湊、文字標籤及來源母圖。`art-source/skill-atlas-*.webp` 為專案原創來源，玩家包不需附母圖。

## 完整遠征的書籍、裝備與技能圖
- 16 款書封各有獨立水彩插畫；同領域的不同書名共用書封，不把複用算成新圖。
- 30 件新增裝備底材各有獨立本機插畫，另有頭、手、鞋、護符四種通用外觀；詞綴同底材沿用該底材的圖，而非捏造新外型。
- 新技能使用 16 領域 × 4 功能傾向的原創水彩符號圖。每張按實際技能定義組合範圍方向、目標、自身或隊友、授課階段與作用。共用母圖不宣稱每項都另畫一張；原 27 款獨立作品與檔案雜湊不變。
- 完整素材監測：`python3 docs/art-manifest.py --verify-complete-art`。有權威技能 JSON 時，可用 `python3 art-source/build-complete-art.py --skills /path/to/skills.json` 重建。權威輸出取 `src/rules/catalog.ts` 的 `skills`。

可重製的權威技能索引（開發環境）：

```sh
node --input-type=module -e "import {build} from 'esbuild'; const r=await build({stdin:{contents:\"import {skills} from './src/rules/catalog.ts'; console.log(JSON.stringify(skills));\",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',logLevel:'silent'}); await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].contents).toString('base64'))" > /tmp/beyondrealm-skill-art-input.json
python3 docs/art-manifest.py --verify-complete-art /tmp/beyondrealm-skill-art-input.json
```
