# G13 原創美術來源
Beyondrealm Chronicles（異界遠征錄）v0.1.0-prototype。來源各為獨立插畫或格狀素材母圖，不是 UI 截圖。原型使用範圍及檔案摘要見 `docs/art-manifest.json`。風格參考是統一規格包內的 `art-reference/selected-watercolor-storybook.webp`，不作執行時背景。

生成共同前綴：Original warm watercolor storybook fantasy illustration for Beyondrealm Chronicles, hand-painted transparent watercolor washes on fine warm paper grain, delicate varied ink outlines, muted natural colors, warm cream and earthy brown palette with sage green, sky blue, dusty rose and lavender accents, soft diffuse light, readable silhouettes, cozy medieval fantasy travel-journal atmosphere, cohesive with the approved watercolor reference, elegant restrained detail, no existing IP.

- town: 明亮的邊境城鎮石造廣場，木屋、噴泉、花籃與遠山。
- mine: 礦坑入口、B1 木樑礦道、B2 分岔鐵軌、B3 舊工作所、B4 岩層礦廳、舊升降梯（2×3）。
- lift: 已修復礦井平台。
- services: 招募、商店、診療、學習、委託窗口、返城路徑（2×3）。
- portraits: 固定主角、四名初期傭兵、五名固定城鎮 NPC（5×2）。
- monsters: 礦鼠、岩背甲蟲、暗穴蝙蝠及礦巢巨甲蟲（2×2，透明）。
- items: 12 張原型裝備/道具圖（4×3，透明）。
- rule-icons: 補足兩把武器與六個實際技能（4×2，透明）。

點陣母圖由 OpenAI 圖片生成工具製作後以高品質 WebP 保存，執行時小圖由母圖獨立裁切；UI/品牌向量的來源即其手寫 SVG。無下載他人遊戲作品、CDN、API 或網路字體依賴。所有場景中文字、操作按鈕、遊戲資料都必須由遊戲本身呈現。

重建小圖：`python3 art-source/build-assets.py`（Pillow），再執行 `python3 docs/art-manifest.py` 重建摘要及檢查資產。

## v0.2 遠征手札擴充
- world-map：沒有任何路線、節點、地名或 UI 的水彩地形圖層；真實節點和連線由引擎資料呈現。
- region-a：果樹草地、垂柳林、古建遺址；region-b：藍河渡口、冷風山脊。各地有獨立繪製素材。
- towns-v2：垂柳村及渡口鎮（不把舊城變色冒充新居所）。
- ordinary-a、ordinary-b、bosses-v2：15 種一般遭遇與 5 種地區首領的圖鑑透明插畫。
- recruits-v2、npcs-v2：八名新傭兵及六名城鎮居民，角色一對一對照；非戰鬥棋子。
- region-items：五區採集／首領物品資產，個別裁切及透明 WebP。
- gear-v2 及 abilities-v2：荊木長槍、河灣長弓、銅緣護盾、霜絨護衣、守門人吊墜與 4 張可學新技能圖。

## v0.3 區域與城鎮擴充
- towns-v3：琥珀磨坊鎮和望雲關；各自具有獨立建築、氣候與地標。
- regions-v3a 和 regions-v3b：四個新探索地區的圖（果園、露天採石場、濕地、星臺）。
- recruits-v3：薩菈、奧德、奈莉、維絲四名新成員。固定時只使用同一肖像。
- gear-v3-early / gear-v3-late：12 件實際新增的裝備，各自有單獨透明圖示。
- beasts-v3a / beasts-v3b：四座新探索區的普通怪物與首領圖鑑，16 張；遊戲仍無敵方即時棋子。
- loot-v3：四區的正式原型地區材料，各有一致的透明插畫。

## 完整遠征原型技能與裝備
- complete-book-*：16 種技能領域封面，每卷可共用其領域的底圖。
- complete-gear*：三個裝備底材級距，共 30 張裝備圖，加四張通用裝備欄位圖。
- complete-sigil-1…8：依序每張兩個領域，每個領域四個可再組合的水彩符號，共 64 份。技能用這些真實效果、目標、佈局、傳授階段作組合，不等同 159 張各自繪製的素材。
- complete-bindings.json 記錄每個新執行素材與來源之對應；build-complete-art.py 可由實際技能表資料重製。執行玩家包不需附來源母圖。
