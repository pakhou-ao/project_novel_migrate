# Google Flow Universal DAG App — One-Time Paste & Verification Guide

本目錄包含已通過 TypeScript `--strict` 檢查與拓撲斷鏈模擬測試的單檔 Google Flow App 原始碼（[App.tsx](file:///d:/project_novel_migrate/tools/flow/app-source/App.tsx)）。

## 設計重點（永遠免再改版）
1. **單一職責**：只支援「上傳 1 個任務資料夾（內含 `batch.json` + 用到的參考圖）」$\to$ 按拓撲依賴順序生圖（支援無依賴、`A -> B`、`A + B -> C`）$\to$ 自動套用 `outFile` 命名 $\to$ 一鍵複製 `nagi_flow_export_v2` JSON。
2. **極簡容錯不斷鏈（No Fallback Prompt）**：
   - 不做複雜隱晦的改詞猜測；單點遇網路波動自動重試（預設最多重試 2 次）。
   - 若某張圖（例如浴巾或特殊體型）仍因 Google 政策失敗，明確標記 `FAILED`，並**只跳過直接／間接依賴該圖的下游節點（`SKIPPED_UPSTREAM`）**，其餘無關圖片 100% 照常跑完。
   - **隨時可匯出**：無論全部完成、中途手動按 Stop、或部分圖片失敗，只要有任一結果，`Copy Export JSON` 按鈕永遠可點，並將 `failures[]` 完整寫入匯出 JSON 內回報給本地。

---

## 給 Google Flow 內部 Agent 的貼上指令（直接整段複製給它）

```text
Replace the entire application UI and logic with the single-file code below in `/workspace/App.tsx` verbatim (do NOT invent extra modes, tabs, IndexedDB caches, or prompt rewrites).

Important check on SDK binding ONLY:
1. Check `/workspace/`'s existing `Flow` SDK declaration for uploading a single reference image `{ base64, mimeType }` into a `mediaId` string used by `Flow.generate.image({ prompt, aspectRatio, referenceImageMediaIds })`.
2. In `defaultFlowAdapter.uploadMedia` inside `App.tsx`, keep the exact workspace `Flow` upload call wired so `referenceImageMediaIds` receives valid server `mediaId` strings. Do NOT change anything else in `App.tsx`.
3. Ensure `/workspace/App.tsx` compiles cleanly with 0 TypeScript errors, then output the final `/workspace/App.tsx` file contents so I can verify it.
```

接著將 [App.tsx](file:///d:/project_novel_migrate/tools/flow/app-source/App.tsx) 全文貼在該段指令下方送出即可。貼完後你可以把它的 `/workspace/App.tsx` 貼回給我做雙重逐行比對。
