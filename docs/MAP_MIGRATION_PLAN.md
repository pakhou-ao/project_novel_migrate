# Tokyo City Map Asset Migration & Slight-Edit Plan (`MAP_MIGRATION_PLAN.md`)

> 針對現有東京城市立體地圖（`city_l0_su` / `city_l2_z01–z10`）之正式遷移、輕量化微調與前後端整合藍圖。

---

## 1. 資產清點與正式遷移目標（Legacy `D:/project_novel` $\to$ Clean Repo）

| 資產層 | 來源檔案（Read-Only） | 規格與用途 | 正式遷移目標路徑 |
| :--- | :--- | :--- | :--- |
| **L0 全城總覽底圖** | `D:\project_novel\public\game\city_l0_su.webp` | `1800×2400` SketchUp Maquette 鳥瞰底圖（`246 KB`） | `public/map/city_l0_su.webp` |
| **動態車流貼圖層** | `D:\project_novel\public\game\city_su_cars.webp` | 街區幹道動態載具疊層（`31 KB`） | `public/map/city_su_cars.webp` |
| **L2 十區特寫磚片** | `D:\project_novel\public\game\city_l2_z01.webp` ～ `z10.webp` | `Z01–Z10` 局部放大高解析區塊底圖（共 `10` 張，`~1.6 MB`） | `public/map/city_l2_z01.webp` ～ `z10.webp` |

- **總容量**：`12` 個 WebP 檔案合計僅約 `1.9 MB`，全數採非劇透城市幾何渲染（不含任何 Type-1 角色隱私資產）。
- **階段策略**：測試階段維持由 [stage_temp_placeholders.mjs](file:///d:/project_novel_migrate/tools/media/stage_temp_placeholders.mjs) 統一同步至隔離目錄 `public/_temp_placeholders/map/`；正式上線前透過資產促升腳本遷入 `public/map/` 並移除舊版前綴 fallback。

---

## 2. 座標與分區幾何資料（`city-su-layout.json` $\to$ `registry/`）

1. **獨立地圖幾何註冊表**：
   - 從 `D:\project_novel\src\core\city-su-layout.json` 抽離 `width / height`、`zones[Z01..Z10]`（含 `svgPathD` 多邊形感應區、`center`、`l2RectPct`、`focusZoomRel`），寫入新專案單一權威檔 `registry/map-layout.json`。
2. **據點座標對齊與零劇透防呆**：
   - 依 `registry/venues.json` 之 54 座場所為準逐一校對座標（`xPct`, `yPct`, `districtId`）。
   - 未達解鎖條件的私人宅邸據點不在未解鎖前渲染名稱，僅以靜默街區節點或已解鎖據點標記顯示。

---

## 3. 管線移入與輕量微調架構（`pipelines/33_scene_city_map/` $\to$ `pipelines/city_map/`）

為保留日後僅做「微幅配色、光影或地標外觀微調」的彈性，將下列核心建構器從舊倉完整移入 `pipelines/city_map/`（全數改為讀取 `workspace.config.json` 路徑，不寫死磁碟路徑）：
1. **`build_city_zoning_svg.py`**：匯出 `Z01–Z10` 分區 SVG 點擊多邊形與 `l2RectPct`。
2. **`build_full_city_su.py` / `procedural_road_network.py` / `procedural_terrain_geomorph.py`**：管理路網、運河與街區建築幾何。
3. **`blender_full_city_su.py` & `bake_city_halos_and_cars.py`**：Blender EEVEE 風格化光影與車流／邊框烘培。
- **後續微調方向（Slight-Edit Scope）**：
  - 色調對齊 `coastal_nagi` 亮霧色票（略降路面灰飽和度、微提水面清透青調）。
  - 於「銀座銀座本店《凪》」、「閣樓」與「運河錢湯」等核心據點補入輕量新屋頂與暖金標識細節，無須推翻重做整張東京模型。

---

## 4. 運行期整合（`L0 ↔ L2` 雙層縮放地圖元件）

1. **共用 `CityMapCanvas` 元件**：整合手機端 [MapStylizedPanel.tsx](file:///d:/project_novel_migrate/src/ui/phone/MapStylizedPanel.tsx) 與舞台端 [StyleShowcaseStage.tsx](file:///d:/project_novel_migrate/src/ui/workbench/StyleShowcaseStage.tsx#L118-L230)，提供一致的 `L0` 全城鳥瞰與點擊分區平順縮放至 `L2`（`city_l2_z01..z10`）互動體驗。
2. **結合 `TimeHintBanner` 自動定位**：由 [TimeHintBanner.tsx](file:///d:/project_novel_migrate/src/ui/hud/TimeHintBanner.tsx) 的進入鈕觸發 `focusVenueId` 時，地圖自動縮放並對準對應分區與據點圖釘，同時展開底部毛玻璃移動面板（步行／電車／計程車）。
