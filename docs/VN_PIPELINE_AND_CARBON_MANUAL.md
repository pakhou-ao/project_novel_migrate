# Project Nagi — VN 管線 v3、體感轉譯與 Carbon 編譯自檢手冊

> **設計原則**：本文件僅規範系統管線、結構契約與數值操作規則，**嚴禁手寫任何角色劇透或硬編碼平衡常數**。所有真實參數以 `registry/*.json` 為唯一真相源。

---

## 1. 六大反 AI 味閉環機制總覽

1. **絕對中立輸入與鏡頭原則（`CCv3 + Poppet Observable Reality Only`）**：
   - `registry/characters.json` 內角色 `profile` 僅可記錄跨職業通用的客觀社會語域（`socialRegister`）與生理／生活成因（`bodyTruth`）。
   - 嚴禁預寫反應小抄、台詞範例、霸總／S/M 模板，禁止出現「主角」等後設詞（統一使用「律」），且禁止寫鏡頭與麥克風拍不到的心理歸因（「他在意的是…」「心裡覺得…」）。
2. **去數字相對體感預處理（`S0` Pre-Digest）**：
   - 嚴禁向寫作模型報身高公分數、體脂率、年齡阿拉伯數字或系統英文 ID（如 `B_09`、`vers_top`）。由確定性預處理器轉為相對高度差與身體反應紀錄。
3. **尾部發散採樣破除典型性偏見（`CHATS-lab Tail Verbalized Sampling`）**：
   - 在 `S0`（`gen-once` 快取）與 `S1`（劇情方向提案）皆要求模型輸出 5 組不同切入鏡頭的候選，且每組自評機率強制落於分布尾部 **`PROB < 0.10`**，剔除高機率刻板常態項後擇優進入診斷。
4. **滾動視窗動態 N-gram 與節奏偵測（`SloppySeconds + slop-forensics`）**：
   - 絕不在 Prompt 裡寫「某詞限用幾次」等打地鼠限詞令；改由 `tools/lib/vn_forensics.mjs` 掃描單篇突波、跨篇滾動 `2..5`-gram（白名單排除領域解剖名詞）、「他…他…他…」連用與死板平均句長。
5. **句法診斷與「截尾去總結＋完整性守門員」局部手術（`Renwei + Sepia`）**：
   - 確定性偵測器定位段末總結（Reflection Tail）、裂句、「○○感」抽象包裝、後設詞「主角」、對仗公式與數字外洩；手術階段針對標紅句號定點修正或直接砍掉後半截心理總結子句（`End one beat early`），並由 `checkDossierCompleteness` 確保不丟失外型、說話與身體反應三要素。
6. **沙盒強制閉環閘門（`Auto-Antislop + World-Forge`）**：
   - `Draft -> Forensics Check -> Surgical Rewrite -> Re-Check`（上限 3 輪）封裝於沙盒執行，未達成 `issueCount === 0` 前禁止寫入快取或交付。

---

## 2. 固定 `2D4`（`0–8` 八格）單一動態基準線數值契約

1. **永遠固定 2 顆 `D4` 琉璃骰（禁止往池內加骰）**：
   - 進度條鎖定 `0–8` 共 8 等分格；分數落在 `2..8`。
2. **單一動態通過門檻 `passAt`**：
   - 世界基準隨 `elapsedDays` 依 `gameplay-config.json` 的 `socialCheck.dayBaselineSteps` 與 `difficulty`（`easy -1 / normal 0 / hard +1`）向右墊高。
   - 主角屬性等級（`statRank - 1`）、生理 Moodlet 加成與助陣道具（`bonus_half = 1` / `bonus_sure = 2`）直接將 `passAt` **向左推低**。
   - **保底鐵律**：`passAt` 硬性限制於 `[minPassThreshold, maxPassThreshold]`（`[3, 8]`）。最右側第 8 格（擲出 `4+4=8`）永遠為成功區；當 `passAt <= 7` 時可觸發 `good` 與 `excellent (crit)` 獎勵階級。

---

## 3. Carbon 導演編譯與沙盒自檢手冊（`S4–S6`）

### `S4` 合理性審查與就地手術
- 檢視初稿是否符合角色 `S0` 自然語言備忘、身高視線差、當下場館開放度（公共場館禁越界）與 R17 安全鐵底線（禁性器官直稱與插入描寫）。
- 先以 `npm run tool -- vn forensics --file <draft.txt> --rolling <corpusDir>` 取得病灶診斷單，由 Carbon 直接在純文本階段定點修補至 `0` 問題，**嚴禁將 JSON 丟回給寫手模型反覆改寫**。

### `S5` 編譯 `registry/vn-scripts.json` v2 規範
1. **分框名牌三分離**：
   - 純旁白：`speaker: ""`（UI 自動隱藏左上角名牌框）。
   - 主角內心／發言：`speaker: "律"`（禁止使用 `"店主"`）。
   - 對象發言：`speaker: "{npcName}"`。
2. **字數與選項去劇透**：
   - 單框文本（含 `bodyVariants`）硬上限 **`<= 70` 字**。
   - 選項 `label` 嚴禁包含 `1.`、`[+15m]`、`[話術檢定]` 等序號或數值劇透字樣；耗時（`15` 的倍數）寫入 `durationMinutes`，關係權重寫入 `interactionCategory`（`chat / mingle / joint_event / session`）。
3. **10 維隱藏滑桿 `microShift` 預算**：
   - 單一選項或結算節點至多異動 **`3` 條滑桿**，單次幅度嚴鎖 **`[-3, +3]`** 非零整數。
4. **擴充插槽**：
   - `critNodeId`（選填，未填時自動走 `passNodeId` 並仍發放 `crit` 屬性經驗與好感）、`bodyVariants`（6 宮格體態差分）、`voiceCue`（半句精華 TTS 錨點）。

### `S6` 交付前必跑四道命令
```powershell
npm run tool -- vn lint
npm run tool -- vn balance
npm run tool -- registry validate
npm run tool -- qa-engine --self-test
```
所有指令必須全數 `PASS` 且退出碼為 `0`，方可視為有效 VN 劇本合入。
