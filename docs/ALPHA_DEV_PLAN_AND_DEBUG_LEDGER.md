# 《凪 Nagi》全局開發總計畫、34 項重構對帳單與新系統架構紀錄

> **全局追蹤說明**：本文件為 GitHub 與 Antigravity 跨視窗共用的**唯一全局進度追蹤表（Global Master Plan & Alignment Ledger）**。所有任務、昨日對齊之 34 項除錯清單、31 道發版驗收閘均採用原生 Markdown Checkbox（`- [x]` / `- [ ]`），可直接於 GitHub 網頁勾選檢視，或於終端機執行 `node pipelines/qa/dev_plan_status.mjs` 即時統計完成率。所有動態平衡數值以 `registry/*.json` 為唯一真相源。

## 1. 核心架構基線與 `2026-12-01` 重大玩法升級對齊

1. **首月 30 日核心驗證迴圈（`Apr 01 08:00` → `May 01 00:00`）**：
   - 全遊戲由 `worldMinutes`（15 分鐘步進、行動驅動）單一時間源推導曆法、天氣、場館營業時段、電車宵禁、生理四環與預約排程。
   - **前店後宅平層連廊 `0m` 瞬切**（`spa_hq` ⇄ `ginza_boss_loft`）：不做複雜二樓樓梯，保留完整私宅建造體驗並支援 `SWITCH_HOME_SALON_CORRIDOR` 零耗時切換（街道跨館移動維持正常步行／乘車耗時）。
2. **經紀公會合約 × 三大可擴充外場職業 × 私宅多房工作室（`core_wave1_agency_careers_physique_01` 已合入主線）**：
   - **公會合約與名氣階梯（`agencyAndFame`）**：主角 `浅倉 律` 以銀座酒廊為公會據點，承接每週輪替 VIP 懸賞（綁定職業與偏好體態）、拍攝宣傳照並推進 `1★–5★` 名氣階梯與被動特質，於月底進行帳務考核。
   - **模組化外場兼差（`careerModules` + `src/core/gigEngine.ts`）**：支援同時簽約多份都會兼職（運河錢湯 `bodywork_therapist`、渋谷重訓館 `fitness_coach`、地下暗房 `gogo_dancer`，並保留 JSON 擴充介面供後續新職業掛載）。
   - **自宅／本店私人工作室擴建（`personalStudio`）**：名氣達標後可擴建私人精油暗室、閉門重訓私教室、深夜 VIP 招待房，繞過外場抽成拿滿 `100%` 實收並深化熟客私密互動。
3. **雙軸 6 宮格主角動態體態（`protagonistPhysique`）**：
   - 重訓、有氧、伸展、外場班表與餐飲動態改變 `muscleMass × bodyFat`，即時對應 `registry/appearance.json` 六大體態錨點（`A_02 纖薄少年`、`B_05 精實教練`、`B_08 乾刻巨肌`、`C_02 白淨微肉`、`C_05 厚實脂包`、`C_09 重磅壯熊`），連動懸賞加成、小費倍率與劇本動態體格差分。
4. **發布通道與分級安全邊界**：
   - 本篇公測採 **Cloudflare 受保護預覽（SFW／R17 擦邊張力尺度）**：允許生理反應、布料隆起輪廓、體格尺寸微妙較量與前戲寸止拉燈；**嚴格封殺露骨性器官直稱、插入式性交描寫與違規器具（商店與過審安全鐵底線）**。
   - 求職技術作品集（PG 脫敏版）與公開社群宣傳片（PG13–R15）由 `conductor`（主帥軌）獨立提煉錄製，零代工污染。

## 2. 七日衝刺＋封版宣傳總排程（`S1–S8` × 5 軌共 40 項任務）

> **五軌分工**：`core-ui`（核心引擎與系統 UX）、`scene-3d`（鏡頭／地圖／3D 建造）、`vn-story`（劇本／角色卡／檢定／語音）、`art-pipeline`（CG／去背／烘焙／圖示）、`conductor`（主帥自檢／PG 作品集／Devlog 影音）。

### S1（12/01）｜鏡頭防抖・去網頁感・單圖降密・UI 自檢器
- [x] **`[d1_core]` (`core-ui`) 去網頁感與游標特效** — `[原#8]` 已實裝全域 `select-none`、清零全部 `cursor-not-allowed`、PC 專屬亮玻璃 SVG 游標、禁能按鈕微晃動與全域 `TapRippleLayer` 點擊波紋 VFX，並通過 `ui_audit.mjs` 零違規驗收。
- [x] **`[d1_3d]` (`scene-3d`) 可視化鏡頭與縮放吸附** — `[原#2, #11]` 已合入 `cameraRigController.ts`（對焦隔離、±18% 雙穩態遲滯吸附、`ζ=1.0` 臨界阻尼彈簧與 Bright-Glass 可視化 Debug 疊層）。
- [x] **`[d1_vn]` (`vn-story`) 單圖精簡與商鋪道具全覆蓋** — `[原#5]` 已於 `registry/venues.json` 標定 `alphaActive`（22 處活躍據點覆蓋 Z01–Z10 與 100% 13 項商店道具，32 處重複／Beta 據點移出地圖圖釘、執行期解鎖與 NPC 日程）並納入 `stress_5seeds_35d.mjs` 強驗證。
- [x] **`[d1_art]` (`art-pipeline`) 剪影佔位與 3D 圖示掛載** — 已驗證 `temp-placeholders`（75 檔）與 `ContactsStylizedPanel.tsx` 剪影降級，並將背包 3D 道具圖示掛載為 88% 格佔比（`85%–92%` 規範）。
- [x] **`[d1_cond]` (`conductor`) 禁 Hover 規範與 UI 自檢器** — `[原#17]` 已更新 `docs/UI_STANDARD.md`（Rules 18–20）並合入零依賴靜態審查器 `pipelines/qa/ui_audit.mjs`（實測 0 違規通過）。

### S2（12/02）｜連廊瞬切・Chibi 防穿牆・地圖性能基準 ➔ `CP-1`
- [x] **`[d2_core]` (`core-ui`) 前店後宅連廊 `0m` 瞬切** — `[原#7]` 已合入 `SWITCH_HOME_SALON_CORRIDOR` 與玄關熱點，實現前店 `spa_hq` 與後宅 `ginza_boss_loft` 平層零耗時切換。
- [x] **`[d2_3d]` (`scene-3d`) Chibi 防穿牆與單圖加速** — `[原#1, #17, #27]` 已將 `chibiWalkNav.ts` 內縮 `0.32m` 安全半徑＋後牆立繪高度裕度；主地圖實作二段式觸控預覽、GPU `matrix3d`＋`rAF` 縮放與 L7 四角純 SVG 圖示鈕，並通過 `perf_map_zoom.mjs` 0 違規驗收。
- [ ] **`[d2_vn]` (`vn-story`) 直式背景與主角貼紙定位** — `[原#3]` 已移除房間／地圖冗餘地點文字並掛載主角 `ChibiHeadSticker` 定位貼紙（*剩餘公開場館正式 Cycles 豎構圖背景待批次烘焙*）。
- [x] **`[d2_art]` (`art-pipeline`) 雙模式選取白邊檢視板** — `[原#18]` 已於 `WebglSimsBuildCanvas.tsx` / `WebglIsoSceneCanvas.tsx` 抽離 `uOutlineWidthMult` uniform，並於 `StyleShowcaseStage.tsx` 實作 Game Mode（`1.5x / 2.0x / 2.5x`）vs Build Mode（`0x`＋格線手把）同屏 4 格對比板。
- [x] **`[d2_cond]` (`conductor`) 地圖縮放性能自檢器與 `CP-1` 準備** — `[原#27]` 已合入 `pipelines/qa/perf_map_zoom.mjs`（2,000 幀軌跡與 54 vs 22 據點命中基準測試，全專案 0 違規通過）；待 `d2_vn` 豎圖與【PG 作品集 #1】提煉後打上 `alpha-cp1-foundation`。

### S3（12/03）｜自適應三階網格建造・家具 v2・本店星級
- [x] **`[d3_core]` (`core-ui`) 手機建造佈局與背包貼底底座** — `[原#4, #25, #26]` 已重構建造頂左 `×` 捨棄、頂中 Undo/Redo/重置（預設 Select 態）、頂右 `✓ 完成`、底欄 2 倍整數列高分組＋`snap-y`，並將手機背包明細改為單層貼底抽屜。
- [x] **`[d3_3d]` (`scene-3d`) 剖切鎖・防誤觸・`房間(N)` 與子母疊放** — `[原#12, #20, #21, #22, #24]` 已完成單指平移與十字手柄分離、一鍵複製、`placeableSurfaces` 桌面堆疊（含母子選單合併）及 S/M/L 三階網格建屋器。
- [x] **`[d3_vn]` (`vn-story`) 本店星級評分與快轉排程基礎** — `[原#6, #10]` `computeSalonStarStatus` 與右上角常駐排程膠囊（含 `×` 取消確認警示、`»` 快轉與到點 `前往？` 提示）均已落地串接。
- [ ] **`[d3_art]` (`art-pipeline`) 場館烘焙圖層・四時光影與防柵欄剪影閘** — 串接公開場館 3D 烘焙圖層與晨／午／夕／夜光影切換；實裝家具 2D Alpha 防梳齒剪影閘門（Anti-Comb Silhouette Gate）。
- [x] **`[d3_cond]` (`conductor`) 全城上帝建造安全鎖基礎審查** — `[原#23]` `lockedEssential` 保護標記、多場館 `venueBuilds` 與防刪鎖定（微震回饋）已完成互通落地。

### S4（12/04）｜清透亮色琉璃骰・inZOI 漸層卡・對數時間流逝 ➔ `CP-2`
- [x] **`[d4_core]` (`core-ui`) `1.5x` 對數時間流逝・過夜破曉・入帳滾輪** — `[原#13, #28, #29]` 已串接 `computeScaledActionAnimSpec` 時鐘與跨夜「夜→夕→曉」光影掃除、生理面板內建起床鬧鐘、現金滾輪跳字、小費拆解與 WebAudio 音效。
- [x] **`[d4_3d]` (`scene-3d`) Bright-Glass 清透亮色琉璃骰與弧光灌注** — `[原#32]` 已於 `WebglGlassDiceCanvas.tsx` 實作無暗黑底清透亮色琉璃骰、弧光注能、無底 `#1E2E38` 門檻箭頭與「通過！／大成功！」彈字。
- [x] **`[d4_vn]` (`vn-story`) inZOI 二級全漸層角色卡・檢定道具助陣槽** — `[原#19, #31, #33]` 已完成 inZOI 二級矩形線性全漸層角色互動卡、VN 選項去編號去劇透＋放大檢定框，並掛載檢定前背包道具助陣槽。
- [x] **`[d4_art]` (`art-pipeline`) 緊湊家具貼紙事件卡與 2D 互動小遊戲舞台** — `[原#30]` 已移除 `×`（點任意處收合）、採 3D 家具圖＋Chibi 貼紙構圖，並實裝可插拔 `InteractiveObjectStageModal.tsx`（精油調配／盲食譜／夢境閃回／街區過招＋快速完成）。
- [ ] **`[d4_cond]` (`conductor`) `CP-2` 簽核・Devlog #1 與作品集 #2** — 打上 `alpha-cp2-sim-ux`；錄製【YT/B站 Devlog #1】並提煉【PG 作品集 #2：WebGL2 等角剖切牆與空間互動】。

### S5（12/05）｜正背 6 態身體 CG・塑形鏡・CF 雙池防刷閘・自由閒聊 ➔ `CP-3`
- [ ] **`[d5_core]` (`core-ui`) 手機慢速單次打字動效與 CF 防刷閘道** — `[原#14, #15]` 手機未讀打字動效嚴鎖單次播放（`1,250ms–1,550ms`、點擊秒顯）與自動 `MARK_PHONE_READ` 已完成；CF 閘道 `functions/api/ai-gate.ts` 已就緒（*待正式環境綁定 Turnstile＋KV 部署*）。
- [ ] **`[d5_3d]` (`scene-3d`) 《塑形鏡 Body Lab》正式入口與正背觸控台** — `[原#9]` 手機《塑形鏡》正式入口、體態同步、Canvas 分享卡與 `NAGI-XXXX` 兌換介面已完成（*待 `d5_art` 6 態正背 CG 接上包廂翻面舞台*）。
- [x] **`[d5_vn]` (`vn-story`) 10 回合動態關係「自由閒聊」與雙層記憶庫** — `[原#16]` 已實裝 `characterMemory.ts`（`rawLedger + playerDigest`）、動態性格／關係 Prompt 組裝與手機 10 回合隨時收尾自由閒聊。
- [ ] **`[d5_art]` (`art-pipeline`) 活躍角色正背面 × 三階段共 6 態 CG 批次管線** — 產出首月活躍角色「正背面 × 著衣推拿／褪衣暖油／貼身底褲 R17」6 態對齊差分並執行高精度去背。
- [ ] **`[d5_cond]` (`conductor`) `CP-3` 簽核・作品集 #3 與 #4** — 打上 `alpha-cp3-ai-session`；提煉【PG 作品集 #3：現金流蒙地卡羅平衡驗證】與【PG 作品集 #4：隱藏滑桿狀態機與邊緣防刷架構】。

### S6（12/06）｜VN v3 雙模型量產・半句 TTS・橫幅成就・聚光教學 ➔ `CP-4`
- [x] **`[d6_core]` (`core-ui`) 極簡亮色橫幅成就與四步無字聚光燈教學** — 已實裝 `AchievementBannerToast` 頂部滑入式亮色毛玻璃成就橫幅、`TasksStylizedPanel` 手札錦旗牆，以及 `SpotlightOnboardingOverlay` 4 步聚光燈挖空引導（連廊巡店 → 開設包廂 → 訊息接單 → 首場互動）。
- [x] **`[d6_3d]` (`scene-3d`) 房間點擊角色發聲與頂部橫幅避讓校準** — `[原#34]` 點擊房間 Chibi 已串接 `voiceCuePlayer.ts` 播放招呼語音（含無音檔柔和聲學降級），並保留 `useTopBannerClearance.ts` 避讓。
- [ ] **`[d6_vn]` (`vn-story`) VN v3 劇本量產匯入・純旁白／`[律]` 分框・全局數值平衡** — `[原#34]` `VnDialogueStage.tsx` 已完成純旁白 `""` 與 `[律]` 獨立名牌框及 `voiceCue` 播放掛載（*待 VN v3 劇本批次量產匯入與全局數值平衡跑通*）。
- [ ] **`[d6_art]` (`art-pipeline`) 半句精華 TTS 音檔烘焙與人物圖鑑橫幅卡** — `[原#34]` 批次生成高壓縮靜態語音包，完成 Rule 17 人物圖鑑實景橫幅與部位敏感度純淨漸層色卡。
- [ ] **`[d6_cond]` (`conductor`) D+3 一鍵一截圖畫報驗收・`CP-4` 與 Devlog #2** — 已通過 `pipelines/qa/audit_onboarding_storyboard.mjs`（「1-Click-1-Screenshot」行動端 `390×844` 分鏡驗證教學零卡死與跨系統 Dependency 零斷鏈）；待 `d6_vn`/`d6_art` 合入後打上 `alpha-cp4-voice-onboarding` 並錄製【Devlog #2】。

### S7（12/07）｜多種子 35 日全鏈壓測・資源封裝・Cloudflare 開測
- [x] **`[d7_core]` (`core-ui`) 月底結算測試摘要碼與回饋問卷入口** — 已實裝 `playtestSummaryCode.ts`（FNV-1a 校驗碼）、`MonthEndSettlementModal.tsx`（`4/30` 月底自動彈出／經營頁開啟）與手札頁「一鍵複製脫敏測試摘要碼」＋回饋表單連結。
- [ ] **`[d7_3d]` (`scene-3d`) `390×844` 真機直式觸控與性能最終簽核** — 跑完行動端視口 `perf_map_zoom.mjs` 與建造模式雙指手勢壓測，確認 p95 幀率穩定零乒乓。
- [x] **`[d7_vn]` (`vn-story`) 5 組種子 35 日全事件鏈與數值平衡壓測** — 已合入 `pipelines/qa/stress_5seeds_35d.mjs`，連續執行 5 組隨機種子 35 日模擬，驗證公會懸賞、外場兼差、私宅擴建、月底結算與全 VN 分支零斷頭並通過決定性重播校驗。
- [ ] **`[d7_art]` (`art-pipeline`) 靜態資源封裝與 Cloudflare 受保護預覽部署** — 確認前端產物零金鑰外洩、R17 過審邊界嚴密，部署至 Cloudflare Pages／Access 對外開測。
- [ ] **`[d7_cond]` (`conductor`) 34 項對帳單與 31 道驗收閘總簽核（Gold Freeze）** — 核對全項綠燈後凍結 Alpha v1.0 主分支。

### S8（Post-Freeze 主帥專場）｜Remotion 宣傳片與求職技術作品集封裝 ➔ `CP-5`
- [ ] **`[d8_core]` (`core-ui`) `?showcase=pg13` 實機錄影安全展示開關** — 提供面試與公開錄影專用安全模式參數。
- [ ] **`[d8_3d]` (`scene-3d`) 60fps 實機鏡頭軌跡素材錄製** — 擷取連廊瞬切、縮時裝潢升星、四時段光影與破曉快轉高幀率畫面。
- [ ] **`[d8_vn]` (`vn-story`) 亮色琉璃骰與半句語音高光實機片段** — 擷取 inZOI 漸層卡、道具助陣大成功跳字與語音對話片段。
- [ ] **`[d8_art]` (`art-pipeline`) Bright-Glass 風格 Remotion 動態字卡疊層** — 製作 `9:16` 直式與 `16:9` 橫式亮色動態指標轉場字卡。
- [ ] **`[d8_cond]` (`conductor`) `CP-5` 30s/60s 宣傳成片與面試作品集總包** — 打上 `alpha-v1.0-public`，輸出雙版本宣傳片與完整 PG 技術作品集。

## 3. 昨日對齊之 34 項除錯與體驗重構總對帳單（`原 #1` – `原 #34`）

- [x] **原 #1** (`scene-3d` · `d2_3d`) **Chibi 站立座標防穿牆判定** — 已於 `chibiWalkNav.ts` 調升 `CHIBI_WALL_CLEAR_M = 0.32` 並加入後牆 `0.48m` 立繪高度淨空懲罰與 `buildGameBridge.ts` 出生點避讓。
- [x] **原 #2** (`scene-3d` · `d1_3d`) **可視化強制段位縮放吸附（防乒乓）** — 已實裝 ±18% 雙穩態遲滯死區與單向推進吸附於 `cameraRigController.ts`。
- [x] **原 #3** (`vn-story` · `d2_vn`) **主角 Chibi 頭像貼紙定位＋刪冗字** — 已移除 `RoomSceneStage.tsx` 與 `TokyoCityMapCanvas.tsx` 左上／底部冗餘文字，並以主角 `ChibiHeadSticker` 標示所在區域／據點。
- [x] **原 #4** (`core-ui` · `d3_core`) **背包底部選單改貼底底座（無雙浮層）** — 已於 `InventoryStylizedPanel.tsx` 改為預設純網格（88% 圖示）＋貼齊內框下緣之單層毛玻璃底座（Rule 19）。
- [x] **原 #5** (`vn-story` · `d1_vn`) **Alpha 單一東京地圖降密（暫隱重複館）** — 已實裝 `alphaActive` 雙層過濾（`TokyoCityMapCanvas.tsx`、`engine.ts`、`gigEngine.ts`、`worldPresence.ts`、`App.tsx`），地圖與執行期僅呈現首波 22 處高辨識活躍據點並保留 100% 商店道具覆蓋，其餘 32 處移入 Beta 延後解鎖。
- [x] **原 #6** (`vn-story` · `d3_vn`) **類 Sims 快轉排程＋右上近期事件提示** — 已於 `TopBrightHud.tsx` 實裝右上常駐近期排程膠囊（含 `×` 違約確認彈窗、`»` 類 Sims 快轉與到點 `前往？` 單鍵回店）。
- [x] **原 #7** (`core-ui` · `d2_core`) **前店後宅平層連廊 `0m` 一鍵瞬切** — 已實裝 `SWITCH_HOME_SALON_CORRIDOR` 平層雙區零耗時切換。
- [x] **原 #8** (`core-ui` · `d1_core`) **封殺網頁藍底／Hover／紅禁符＋自訂游標波紋** — 已於 `src/index.css` 強制全域 `select-none`、清零全部 `cursor-not-allowed`、實裝 PC 專屬 SVG 游標、微晃回饋與 `TapRippleLayer.tsx`。
- [x] **原 #9** (`scene-3d` · `d5_3d`) **新增體態捏塑正式入口《塑形鏡 Body Lab》** — 已於 `BrightPhoneOs.tsx` 正名為《塑形鏡》、升級 Rule-7 SVG 圖示、串接 `APPLY_BODY_CREATOR_PROFILE` 體態同步、Canvas 分享卡、`NAGI-XXXX` 兌換介面與 `functions/api/ai-gate.ts` 邊緣閘道（*實際付費生圖與 CF 生產部署屬外部環境步驟*）。
- [x] **原 #10** (`vn-story` · `d3_vn`) **本店設備升級＋自由軟裝星級評分** — 已於 `engine.ts` 合入簡潔版 `computeSalonStarStatus`（1★–5★ 里程碑展示，不卡早期接單）。
- [x] **原 #11** (`scene-3d` · `d1_3d`) **可視化可控鏡頭邏輯（禁手機／特效重對焦）** — 已於 `cameraRigController.ts` 隔離 UI 開關與特效，僅在實質切換區域時對焦。
- [x] **原 #12** (`scene-3d` · `d3_3d`) **死鎖「剖切牆」開關不隨全牆模式彈回** — 已於 `buildMeshGenerator.ts` 與 `buildModeCoreTypes.ts` 實裝獨立 `cutawayLocked`（`0.42m`）。
- [x] **原 #13** (`core-ui` · `d4_core`) **強化賺錢入帳與花費的爽快獎勵 UX** — 已於 `session.ts`/`gigEngine.ts` 附帶 `payoutBreakdown` 拆項，並完成 `TopBrightHud.tsx` 滾輪跳字、`NeedsDeltaToastLayer.tsx` 分項浮標與 `rewardSfx.ts` WebAudio 音效。
- [x] **原 #14** (`core-ui` · `d5_core`) **手機打字動效嚴限單次＋自動更新已讀** — 已於 `MessagesStylizedPanel.tsx` 實裝模組＋`localStorage` 持久化訊息 ID 紀錄並於展開未讀時自動派發 `MARK_PHONE_READ`。
- [x] **原 #15** (`core-ui` · `d5_core`) **大幅放慢手機訊息打字動畫節奏** — 已調整為 `1,250ms–1,550ms` 真人節奏，並支援點擊訊息區立即顯現當句。
- [x] **原 #16** (`vn-story` · `d5_vn`) **手機新增 10 回合動態 Prompt「自由閒聊」** — 已落地 `characterMemory.ts` 雙層記憶、`deepseekNpcChat.ts` 與本地／CF 動態 Prompt 組裝，及 `MessagesStylizedPanel.tsx` 10 回合可隨時收尾閒聊。
- [x] **原 #17** (`conductor` · `d1_cond`) **手機地圖廢除唯 Hover 預覽規範＋寫入 UI 自檢器** — 已寫入 `UI_STANDARD.md` Rule 18 並合入 `pipelines/qa/ui_audit.mjs`（地圖觸控二段預覽已於 `d2_3d` 完成）。
- [x] **原 #18** (`art-pipeline` · `d2_art`) **同屏檢視決定遊戲與建造模式選中白邊粗細** — 已於 WebGL2 Shader 抽離 `uOutlineWidthMult`，並於 `StyleShowcaseStage.tsx` 提供 4 格同屏對比板。
- [x] **原 #19** (`vn-story` · `d4_vn`) **inZOI 矩形二級角色卡＋全漸層色情緒態度** — 已重構 `ChibiInteractionCard.tsx` 為單手友善二級矩形選單，以乾淨線性全漸層色區分友善／專業／曖昧態度。
- [x] **原 #20** (`scene-3d` · `d3_3d`) **防止手機建造模式平移畫面誤選搬動家具** — 已分離單指 `>6px` 滑動平移鏡頭與選中後專屬十字 Gizmo 拖曳搬移。
- [x] **原 #21** (`scene-3d` · `d3_3d`) **建造模式家具工具包新增「一鍵複製」** — 已新增一鍵複製按鈕克隆相同 `catalogId` 與角度，並支援 `placeableSurfaces` 桌面子母疊放。
- [x] **原 #22** (`scene-3d` · `d3_3d`) **建造模式房間計數顯示 `房間 (N)` 而非 `客廳 (N)`** — 已修正通用房間標籤計數邏輯並納入 `ui_audit.mjs` `BUILD_ROOM_NAME_LEAK` 守護。
- [x] **原 #23** (`conductor` · `d3_cond`) **新增「上帝模式」開放編輯全城場館（鎖必備家具）** — 已實裝 `godModeBuild`、`venueBuilds`、S/M/L 三階網格橋接及 `lockedEssential` 不可刪除保護與微晃提示。
- [x] **原 #24** (`scene-3d` · `d3_3d`) **新增門／窗、家具與材質分類下拉選單** — 門窗與材質分類結構已擴充於 `buildModeCoreTypes.ts`。
- [x] **原 #25** (`core-ui` · `d3_core`) **精算建造底部 HUD 為家具格 2 倍整數列高＋分組** — 已鎖定 `h-[152px]` 雙排整數列高＋`snap-y` 與 7 類機能篩選，消除半截縮圖裁切。
- [x] **原 #26** (`core-ui` · `d3_core`) **重構手機建造版面：預設選取態＋高權重完成鈕** — 已移除 Select 分頁改為收合抽屜預設態，配置頂左 `×` 捨棄、頂中復原重置與頂右高權重 `✓ 完成` 鈕。
- [x] **原 #27** (`scene-3d` · `d2_3d`) **地圖縮放加速＋L7 純圖示縮回鈕＋性能自檢腳本** — 已實裝 `worldLayerRef` `matrix3d`＋`rAF` 節流、二段觸控預覽、L7 四角純 SVG 縮回鈕，全專案通過 `perf_map_zoom.mjs`。
- [x] **原 #28** (`core-ui` · `d4_core`) **起床鬧鐘移入空間充裕的「生理健康」面板** — 已整合進 `MoodBuffBar.tsx` 展開面板與 `HealthStylizedPanel.tsx`，並移除行事曆與床鋪重複設定。
- [x] **原 #29** (`core-ui` · `d4_core`) **`1.5x` 對數時間流逝演出＋過夜睡眠光影快轉** — 已將 `computeScaledActionAnimSpec` 串接至 `App.tsx`、`TopBrightHud.tsx`、`MoodBuffBar.tsx` 與 `RoomSceneStage.tsx`「夜→夕→曉」破曉掃除。
- [x] **原 #30** (`art-pipeline` · `d4_art`) **縮小事件彈窗：無 `×` 鈕＋高清家具配 Chibi 貼紙** — 已移除 `FurnitureActionPopover` `×` 鈕（點任意處收合），配高清 3D 家具圖＋Chibi 表情貼紙與 `InteractiveObjectStageModal.tsx` 2D 小遊戲舞台。
- [x] **原 #31** (`vn-story` · `d4_vn`) **VN 選項去 123 編號去預覽＋加大檢定選項框** — 已於 `VnDialogueStage.tsx` 清除前置序號／劇透預覽並放大不可逆檢定選項卡。
- [x] **原 #32** (`scene-3d` · `d4_3d`) **重製亮色琉璃光骰＋流光灌注＋無底箭頭＋大成功跳字** — 已於 `WebglGlassDiceCanvas.tsx` 補齊無底 `#1E2E38` 倒三角門檻箭頭與「通過！／大成功！」彈跳字樣。
- [x] **原 #33** (`vn-story` · `d4_vn`) **檢定前支援投入適配背包道具提升成功率** — 已於 `VnDialogueStage.tsx` 掛載檢定前助陣道具槽並串接 `App.tsx` -> `rollVnDiceCheck(..., boostItemId)`。
- [ ] **原 #34** (`vn-story` · `d6_vn`) **實裝角色點擊語音＋VN 關鍵台詞半句／全句 TTS** — *前端 `voiceCuePlayer.ts`、點擊房間 Chibi 問候發聲與 `VnDialogueStage.tsx` 純旁白／`[律]` 分框及 `voiceCue` 播放已掛載；待 `d6_art` 批次生成靜態 `.opus` TTS 音檔*。

## 4. `2026-12-01` 新拍板三大核心子系統規格（供 Antigravity 接續實作）

### 4.1 Location 3D 自適應三階網格建屋與家具 v2 防偷懶規範
1. **三階場館網格尺寸（解決錢湯／健身房過小問題）**：
   - **Tier S（精緻店鋪／閣樓／咖啡館）**：`12×12m` 至 `16×16m`（本店與私宅為完整自由網格）。
   - **Tier M（中型酒廊／藝廊／理容院）**：`20×16m` 至 `24×20m`。
   - **Tier L（大型公共場館：運河錢湯浴場、渋谷重訓俱樂部、露天溫泉）**：`28×22m` 至 `32×24m` 非方盒分區網格（鎖定外牆與 `lockedEssential` 必備設備，軟裝與上帝模式全互通）。
2. **家具互動宣告與防柵欄剪影閘門（Anti-Comb Silhouette Gate）**：
   - 家具資產強制宣告 `interactionSpec`（是否需 Chibi 專屬動作、指定站立／入座／躺臥錨點格，以及門洞 `1.5m` 動線淨空保護）。
   - 除 3D 面數下限（小件 `180–600` 面、大件 `600–2200` 面、零懸浮零件）外，2D 烘焙圖層強制通過**剪影防梳齒檢查**：限制單條水平／垂直掃描線的實虛切換次數與輪廓周長凸包比（`P_contour / P_convex_hull <= 1.65`）及 `3px` 形態學開運算測試，根除細碎柵欄／百葉造成的連續突起收縮毛邊。
3. **雙層承載面疊放（`placeableSurfaces`）與手機合併選單**：
   - 櫃台、茶几、矮櫃、床鋪等宣告頂面承載槽（`counter_top / table_top / shelf_tier / bed_top / floor_rug`），可吸附香氛機、花器、毛巾籃等子物件且不額外佔地面行走格；手機端點擊疊放組時**自動合併母件與子件互動選項於同一張彈出選單**。

### 4.2 可插拔 2D 實心互動事件（Interactive Object Events）與雙層記憶庫
1. **2D 動作小遊戲舞台容器（`ActionStagePayload`）**：
   - 善用 2D 介面優勢，在關鍵家具／場館行動內嵌 4 款高代入輕量小遊戲：① **精油調配**（最優先，直接賦予下場調理手法加成）、② **未知結果盲食譜投料料理**（投入食材組合前不劇透成品）、③ **睡眠夢境閃回**、④ **街區套話／衝突閃避過招**。
   - **防疲勞機制**：設定內提供全域跳過開關，且熟練度達標後自動解鎖**「一鍵快速完成（直接領取熟練獎勵）」**，短時間重複點同物件自動收斂為極簡單句＋保留決策。
2. **右上排程預告膠囊與雙層角色記憶庫（`CharacterMemory`）**：
   - 自動排期事件常駐於右上角膠囊，附 `×` 取消鈕（點擊彈出違約懲罰確認警告），到點彈出 `是否立即前往？` 提示。
   - **雙層記憶分離**：後台 `rawLedger` 詳實紀錄每次互動時間戳、地點、動作與滑桿微調；前台 `playerDigest` 將高頻瑣碎紀錄轉譯為自然人類印象短句（例如累積 10 次買咖啡自動收斂為「西街角咖啡館裡的常遇熟面孔」），避免機械報流水帳的尷尬感。

### 4.3 VN 劇本生成與檢證管線 v3（討論迭代中 — DeepSeek 全自然語言主筆 × Carbon 總監編譯 × 全局數值平衡）

> **狀態標記**：`[WIP — 架構方向已對齊，待後續專項微調]`。核心原則為**徹底隔離「自然語言創作」與「JSON 結構化格式」，根絕 JSON 語法污染文筆與單一模型機率偏見**。

```mermaid
flowchart LR
  S0["0. 角色狀態與滑桿<br/>(純自然語言摘要輸入)"] --> S1["1. 大方向提案 (DeepSeek)<br/>thinking: OFF · 純自然語言<br/>提 3 個走向 + 自評 p_ds"]
  S1 --> S2["2. 雙模型交叉審 p + 隨機抽選<br/>Gemini 子代理獨立重評 p_sub<br/>結合本地 RNG 決定常見 / 反轉"]
  S2 --> S3["3. 全文自然語言撰寫 (DeepSeek)<br/>thinking: OFF · 零 JSON 污染<br/>包辦日常曖昧與 R17 前戲寸止"]
  S3 --> S4["4. 合理性審查與就地修訂 (Carbon)<br/>檢查身高/體態/部位/期待邏輯<br/>Carbon 直接動刀修補不合理處"]
  S4 --> S5["5. VN 格式轉換編譯 (Carbon)<br/>切分 <=70字 · 旁白與[律]分框<br/>掛載 2D4 分支與體態插槽"]
  S5 --> S6["6. 全局 VN 數值平衡層<br/>10 滑桿可達性 · 檢定難度曲線<br/>時間/金錢/名氣期望值校準"]
```

1. **DeepSeek 全階段純自然語言主筆（關閉 `thinking`，零 JSON 污染）**：
   - 不論日常曖昧戲或 R17 高張力前戲，統一由 **`deepseek-chat`（關閉推理思考模式）** 以 **100% 純自然語言**撰寫，過程中嚴禁要求輸出 JSON 欄位或英文程式標籤，保留最乾淨直白的日系輕小說呼吸感。
   - **文風與過審鐵底線**：無地域方言現代中文＋保留「錢湯、玄關、暖簾、沙龍」漢字氛圍詞；廢除強迫五感清單（禁狂刷精油味／清潔劑味）；允許直白生理反應、布料隆起輪廓（bulge）、體格尺寸微妙較量（size）與私密習慣試探，寫至前戲／寸止臨界俐落拉燈；**CG 與文本嚴禁性器官直稱與露骨性交行為**。
2. **純自然語言大方向提案 ＋ Gemini 子代理交叉審 `p` ＋ 本地隨機熵（Anti-Bias Cross-Sampling）**：
   - **提案階段只寫大方向**：DeepSeek 先用幾句自然語言提出 3 個互動大方向（此階段不計較身高幾公分等細枝末節）並給出自評機率 `p_ds`。
   - **交叉審分與反套路／反轉隨機性**：由 **Gemini 派發獨立子代理（Subagent）** 對這 3 個方向重新獨立評分 `p_sub`，再結合**本地隨機種子（Local RNG）**加權抽取——依隨機數可動態強制選中「經典王道反應（common）」、「貼合滑桿的自然推進」或「意外反轉（twist）」，避免所有劇本都掉進同一種「刻意反套路的新套路」。
3. **Carbon 專責「合理性總審＋就地修補＋最終 VN JSON 編譯」**：
   - Gemini Carbon **不直接當寫手，只當導演與編譯器**：讀完 DeepSeek 的純自然語言初稿後，結合確定性腳本（動態詞頻去重）與語義審查（「這段合理嗎？」——核對身高差、6 宮格體態、肩頸抗拒／腿根敏感設定、`edge_without_release` 未釋放邏輯、私宅直收 vs 外場抽成）。
   - 發現任何設定出入或不合理處，**由 Carbon 直接就地修改自然語言句子**（不再把 JSON 丟回 DeepSeek 反覆污染上下文），確認無誤後才由 Carbon 一次性轉換為 `registry/vn-scripts.json` 節點格式（單框 `<= 70` 字、純旁白 `""` 與 `[律]` 對話框分離、掛載體態與檢定分支）。
4. **全局 VN 數值平衡附加層（Whole-VN Numerical Balance Add-On）**：
   - 在單篇劇本之外，對整個 `vn-scripts.json` 劇本庫執行全局數值平衡驗收：
     - **10 維隱藏滑桿分佈平衡**：確保各角色全劇本的滑桿增減覆蓋均衡，無永遠動不到的死滑桿，亦無單一滑桿無腦暴衝鎖死結局。
     - **`tech / talk / dom` 2D4 水晶骰難度曲線**：對齊首月屬性成長速度與道具修正骰消耗率，校準 `easy / normal / hard` 出現頻率與 `crit / success / fail` 獎勵差。
     - **時間／體力／金錢／名氣機會成本平衡**：校準劇本選項耗時（`15m` 倍數）、Moodlet 加成與好感點數產出，確保與公會懸賞、外場打工及月底還款曲線嚴密咬合。

## 5. 發版前 31 道總驗收閘（Master Release Gates）

- [x] **`[g01]`** 前店（`spa_hq`）與後宅（`ginza_boss_loft`）平層連廊 `0m` 一鍵瞬切運作正常。
- [x] **`[g02]`** 首月經濟曲線生效：35 日自動模擬（`qa-smoke --self-test`）穩定通過月底考核且無現金死鎖。
- [x] **`[g03]`** R17 商店邊界鎖定：無直接器官與性行為描寫，違規露骨器具已自商店購買池隔離。
- [x] **`[g04]`** 賺錢入帳具備小費／懸賞拆解、現金滾輪跳字與音效；起床鬧鐘整合入生理健康面板。
- [x] **`[g05]`** 對數時間流逝（`2hr` 為 `30m` 之 `1.5x` 時長）配屬性條依序跳動與過夜破曉光影快轉。
- [x] **`[g06]`** 可視化鏡頭與縮放控制器就緒：開關手機／特效零重對焦、零閃爍、零縮放乒乓。
- [x] **`[g07]`** Chibi 站立判定內縮 `0.32m` 牆體安全邊距，且以主角頭像貼紙取代左上與底部文字。
- [x] **`[g08]`** Alpha 單一東京地圖已降密為 22 處活躍據點，並通過 `perf_map_zoom.mjs` 性能自檢。
- [x] **`[g09]`** 地圖廢除唯 Hover 預覽改二段觸控，返回全局改為單顆 L7 四角純 SVG 圖示鈕。
- [x] **`[g10]`** 右上角常駐顯示最近一筆預約／排期事件膠囊（支援取消警告與到點前往提示）。
- [ ] **`[g11]`** 活躍 Type 1 角色具備「正背面 × 著衣／暖油／貼身底褲」共 6 張對齊差分（翻面耗 1 回合）。
- [x] **`[g12]`** Bright-Glass 清透亮色琉璃骰（零暗黑底）＋流光灌注＋無底箭頭＋大成功跳字＋道具助陣槽。
- [x] **`[g13]`** VN 選項無序號無劇透預覽並放大檢定框；角色卡改 inZOI 二級全漸層色選單。
- [ ] **`[g14]`** 房間點擊角色短語音與 VN 關鍵台詞半句精華 TTS 播放順暢（*前端 `voiceCuePlayer.ts` 與旁白／`[律]` 分框已就緒，待 `d6_art` 靜態語音包生成*）。
- [x] **`[g15]`** 日常事件小卡縮小並支援點任意處收合，採高清 3D 家具圖＋Chibi 貼紙構圖與可插拔 2D 小遊戲舞台。
- [x] **`[g16]`** 本店結合「設備升級＋自由軟裝佈置（鎖必備床池）」正確計算 1★–5★ 店鋪星級里程碑。
- [x] **`[g17]`** 建造模式計數顯示 `房間 (N)` 而非單一房名，且剖切牆開關（`0.42m`）獨立死鎖不彈回。
- [x] **`[g18]`** 手機建造防誤觸平移、預設選取態、高權重完成鈕、2x 列高分組、複製鈕、子母疊放與門窗下拉齊備。
- [x] **`[g19]`** 上帝模式可編輯三階網格（S/M/L）場館軟裝且嚴格保護 `lockedEssential` 必備家具不壞檔。
- [x] **`[g20]`** 遊戲與建造模式選中白邊粗細完成同屏拍板；手機背包底欄貼底無雙浮層。
- [x] **`[g21]`** 全域零藍底選字、零生硬 Hover、零紅圈禁止符；PC 自訂游標與手機點擊波紋 VFX 生效。
- [x] **`[g22]`** `UI_STANDARD.md` Rules 18–20 已寫入並通過 `pipelines/qa/ui_audit.mjs --self-test`。
- [x] **`[g23]`** 手機打字動效嚴限首次播放 1 次、自動已讀，放慢至 `1.1s–1.8s` 真人節奏。
- [x] **`[g24]`** 極簡亮色橫幅成就系統與四步無字聚光燈新手教學運作順暢。
- [x] **`[g25]`** 手機聯絡人「10 回合自由閒聊」與 `rawLedger + playerDigest` 雙層記憶庫運作正常。
- [ ] **`[g26]`** 前端零 API Key 且禁絕 BYOK；《塑形鏡》與自由閒聊共用 CF Turnstile＋時長鎖＋雙池限流閘（*前端零金鑰與 `functions/api/ai-gate.ts` 已落地，待 Cloudflare 正式部署*）。
- [ ] **`[g27]`** 論壇專屬限次兌換碼（`NAGI-XXXX`）獨立扣減額度且受防刷保護（*前端兌換 UI 與 `ai-gate.ts`／Vite dev 驗證已落地，待 KV 正式環境掛載*）。
- [ ] **`[g28]`** `CP-1` 至 `CP-4` Devlog 影片與 PG 面試作品集全由主帥軌獨立產出，零代工污染。
- [ ] **`[g29]`** `CP-5` 封版後完成 30s 直式＋60s 橫式 Remotion 宣傳片（嚴守 PG13–R15 安全尺度）。
- [ ] **`[g30]`** 三大新拍板規範（3D 三階建屋與防梳齒剪影、2D 可插拔實心事件、VN v3 自然語言管線與全局數值平衡）全面落地。
- [x] **`[g31]`** D+3「一鍵一截圖行為畫報」驗證通過：新手教學零卡死、跨系統 Dependency 零斷鏈。
