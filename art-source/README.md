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
