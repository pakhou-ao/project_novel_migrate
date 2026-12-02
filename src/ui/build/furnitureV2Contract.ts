/**
 * Clean-Slate Furniture v2 Machine-Readable TypeScript Contract.
 *
 * Headless/Node-ESM safe (zero Vite asset or JSON imports) so core smoke tests
 * and UI Build Mode share identical interactionSpec, placeableSurfaces,
 * lockedEssential, and 1.5m doorway circulation clearance rules.
 */

import {
  DOORWAY_CLEARANCE_M,
  type BuildSpriteCatalogEntry,
  type BuildVenueTier,
  type PlaceableSurfaceKind,
  type PropInteractionSpec,
  type PropSurfaceSpec,
  type WallSegmentSpec,
} from './buildModeCoreTypes.ts';
import type { FurnitureIconKind } from '../scene/roomFurnitureHotspots.ts';

export { DOORWAY_CLEARANCE_M, type PropInteractionSpec };

export const FURNITURE_V2_SCHEMA_VERSION = 'furniture_v2.1' as const;

export type FurnitureV2PoseKind = PropInteractionSpec['poseKind'];
export type FurnitureV2TierClass = 'small' | 'large' | 'xl_architectural';

export interface FurnitureV2TriangleBudget {
  minTris: number;
  maxTris: number;
  actualTris: number;
  subpartCount: number;
  shadowProxyTris: number;
}

export interface FurnitureV2CatalogItem extends BuildSpriteCatalogEntry {
  category: 'treatment' | 'bath' | 'seating' | 'surface' | 'lighting' | 'botanical';
  tierClass: FurnitureV2TierClass;
  venueTiers: ReadonlyArray<BuildVenueTier>;
  footprintM: { readonly sizeX: number; readonly sizeZ: number; readonly heightY: number };
  triangleBudget: FurnitureV2TriangleBudget;
  lockedEssential: boolean;
  immovable?: boolean;
  iconKind: FurnitureIconKind | null;
  provideSurface?: PropSurfaceSpec;
  placeableSurfaces: ReadonlyArray<PlaceableSurfaceKind>;
  interactionSpec: PropInteractionSpec;
}

export const FURNITURE_V2_CATALOG: ReadonlyArray<FurnitureV2CatalogItem> = [
  {
    "catalogId": "v2_treatment_bed_hinoki",
    "labelZh": "檜木溫玉調理床",
    "category": "treatment",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 1.0,
    "fd": 2.0,
    "footprintM": {
      "sizeX": 2.0,
      "sizeZ": 4.0,
      "heightY": 0.94
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1408,
      "subpartCount": 11,
      "shadowProxyTris": 334
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "treatment_bed",
    "provideSurface": {
      "surfaceKind": "bed_top",
      "heightY": 0.83,
      "marginM": 0.1
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "lie_prone_treatment",
      "anchorOffsetsXZ": [
        [
          0.0,
          0.0
        ],
        [
          0.95,
          0.0
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "f003_hinoki_cold_plunge_barrel",
    "labelZh": "檜木冷泉浴桶組",
    "category": "bath",
    "theme": "onsen_stone",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 2.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 4.0,
      "heightY": 1.08
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1804,
      "subpartCount": 6,
      "shadowProxyTris": 228
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "bath",
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_soak",
      "anchorOffsetsXZ": [
        [
          0.0,
          -0.12
        ],
        [
          0.0,
          1.35
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "v2_onsen_stone_bath",
    "labelZh": "黑曜青石湯池",
    "category": "bath",
    "theme": "onsen_stone",
    "tierClass": "large",
    "venueTiers": [
      "L"
    ],
    "fw": 2.0,
    "fd": 2.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 4.0,
      "heightY": 1.19
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1272,
      "subpartCount": 6,
      "shadowProxyTris": 315
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "bath",
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_soak",
      "anchorOffsetsXZ": [
        [
          -0.55,
          0.0
        ],
        [
          0.55,
          0.0
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "v2_tea_bar_counter",
    "labelZh": "檜木洞石茶吧櫃台",
    "category": "surface",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 1.16
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 972,
      "subpartCount": 5,
      "shadowProxyTris": 265
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": "tea_bar",
    "provideSurface": {
      "surfaceKind": "counter_top",
      "heightY": 0.96,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "stand_interact",
      "anchorOffsetsXZ": [
        [
          -0.55,
          1.05
        ],
        [
          0.0,
          -1.0
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "v2_apothecary_shop_shelf",
    "labelZh": "胡桃木香氛備品展示櫃",
    "category": "surface",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 2.04
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1416,
      "subpartCount": 10,
      "shadowProxyTris": 250
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "shop_shelf",
    "provideSurface": {
      "surfaceKind": "shelf_tier",
      "heightY": 1.06,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "stand_interact",
      "anchorOffsetsXZ": [
        [
          0.0,
          0.95
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "v2_ginza_study_desk",
    "labelZh": "銀座胡桃實木書桌組",
    "category": "surface",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "S",
      "M"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 0.96
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1040,
      "subpartCount": 8,
      "shadowProxyTris": 244
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "study_desk",
    "provideSurface": {
      "surfaceKind": "table_top",
      "heightY": 0.8,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_lounge",
      "anchorOffsetsXZ": [
        [
          0.22,
          0.56
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "v2_loft_platform_sleep_bed",
    "labelZh": "和風檜木低台雙人寢榻",
    "category": "seating",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "S",
      "M"
    ],
    "fw": 2.0,
    "fd": 2.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 4.0,
      "heightY": 1.14
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1404,
      "subpartCount": 8,
      "shadowProxyTris": 284
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": "sleep_bed",
    "provideSurface": {
      "surfaceKind": "bed_top",
      "heightY": 0.58,
      "marginM": 0.12
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "lie_supine",
      "anchorOffsetsXZ": [
        [
          -0.65,
          0.1
        ],
        [
          0.65,
          0.1
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "f095_chesterfield_tufted_sofa_3seat",
    "labelZh": "三座拉釦長沙發組",
    "category": "seating",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 3.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 6.0,
      "sizeZ": 2.0,
      "heightY": 1.025
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1300,
      "subpartCount": 8,
      "shadowProxyTris": 279
    },
    "isLamp": true,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": "sleep_bed",
    "provideSurface": {
      "surfaceKind": "bed_top",
      "heightY": 0.57,
      "marginM": 0.12
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_lounge",
      "anchorOffsetsXZ": [
        [
          -1.34,
          0.25
        ],
        [
          0.0,
          0.25
        ],
        [
          1.34,
          0.25
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "f107_cashmere_throw_lounge_daybed",
    "labelZh": "羊絨披毯貴妃長凳",
    "category": "seating",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 0.73
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 880,
      "subpartCount": 5,
      "shadowProxyTris": 226
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": "sleep_bed",
    "provideSurface": {
      "surfaceKind": "bed_top",
      "heightY": 0.54,
      "marginM": 0.1
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "lie_supine",
      "anchorOffsetsXZ": [
        [
          0.0,
          0.0
        ]
      ],
      "facingYawOffsetDeg": 90,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "f054_hinoki_cypress_steam_bench",
    "labelZh": "檜木蒸氣雙層長凳",
    "category": "bath",
    "theme": "onsen_stone",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 0.885
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 824,
      "subpartCount": 5,
      "shadowProxyTris": 200
    },
    "isLamp": true,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "provideSurface": {
      "surfaceKind": "table_top",
      "heightY": 0.88,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_lounge",
      "anchorOffsetsXZ": [
        [
          -0.85,
          0.42
        ],
        [
          0.85,
          0.42
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "v2_chabudai_low_tea_table",
    "labelZh": "淺橡木圓角矮茶几",
    "category": "surface",
    "theme": "oat_hinoki",
    "tierClass": "large",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 1.5,
    "fd": 1.5,
    "footprintM": {
      "sizeX": 3.0,
      "sizeZ": 3.0,
      "heightY": 0.52
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 916,
      "subpartCount": 7,
      "shadowProxyTris": 242
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "provideSurface": {
      "surfaceKind": "table_top",
      "heightY": 0.52,
      "marginM": 0.08
    },
    "placeableSurfaces": [
      "floor_rug"
    ],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_lounge",
      "anchorOffsetsXZ": [
        [
          0.0,
          1.25
        ],
        [
          0.0,
          -1.25
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "f243_cantilevered_arc_floor_lamp",
    "labelZh": "懸臂弧形立燈",
    "category": "lighting",
    "theme": "oat_hinoki",
    "tierClass": "small",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 1.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 2.0,
      "sizeZ": 2.0,
      "heightY": 1.86
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 552,
      "subpartCount": 3,
      "shadowProxyTris": 246
    },
    "isLamp": true,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "floor_rug"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "v2_washi_andon_table_lamp",
    "labelZh": "和紙木座桌上行燈",
    "category": "lighting",
    "theme": "oat_hinoki",
    "tierClass": "small",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 0.5,
    "fd": 0.5,
    "footprintM": {
      "sizeX": 1.0,
      "sizeZ": 1.0,
      "heightY": 0.635
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 380,
      "subpartCount": 3,
      "shadowProxyTris": 280
    },
    "isLamp": true,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "counter_top",
      "table_top",
      "shelf_tier",
      "floor_rug"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  },
  {
    "catalogId": "v2_ceramic_aroma_diffuser",
    "labelZh": "白瓷靜音香氛擴香儀",
    "category": "treatment",
    "theme": "oat_hinoki",
    "tierClass": "small",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 0.5,
    "fd": 0.5,
    "footprintM": {
      "sizeX": 1.0,
      "sizeZ": 1.0,
      "heightY": 0.56
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 544,
      "subpartCount": 3,
      "shadowProxyTris": 310
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "counter_top",
      "table_top",
      "shelf_tier"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  },
  {
    "catalogId": "v2_hinoki_towel_tray",
    "labelZh": "檜木毛巾精油托盤",
    "category": "treatment",
    "theme": "oat_hinoki",
    "tierClass": "small",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 0.5,
    "fd": 0.5,
    "footprintM": {
      "sizeX": 1.0,
      "sizeZ": 1.0,
      "heightY": 0.31
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 456,
      "subpartCount": 4,
      "shadowProxyTris": 308
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "counter_top",
      "table_top",
      "shelf_tier",
      "bed_top"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  },
  {
    "catalogId": "v2_ikebana_moss_planter",
    "labelZh": "青瓷苔玉石景盆栽",
    "category": "botanical",
    "theme": "oat_hinoki",
    "tierClass": "small",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 0.5,
    "fd": 0.5,
    "footprintM": {
      "sizeX": 1.0,
      "sizeZ": 1.0,
      "heightY": 0.47
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 400,
      "subpartCount": 3,
      "shadowProxyTris": 322
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "counter_top",
      "table_top",
      "shelf_tier",
      "floor_rug"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  },
  {
    "catalogId": "v2_woven_linen_floor_rug",
    "labelZh": "鼠尾草滾邊亞麻編織地毯",
    "category": "seating",
    "theme": "oat_hinoki",
    "tierClass": "small",
    "venueTiers": [
      "S",
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 1.5,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 3.0,
      "heightY": 0.038
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 320,
      "subpartCount": 2,
      "shadowProxyTris": 320
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "provideSurface": {
      "surfaceKind": "floor_rug",
      "heightY": 0.035,
      "marginM": 0.05
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  },
  {
    "catalogId": "pool_infinity_lap_xl",
    "labelZh": "無邊際天際泳池",
    "category": "bath",
    "theme": "roppongi_pool",
    "tierClass": "xl_architectural",
    "venueTiers": [
      "L"
    ],
    "fw": 6.0,
    "fd": 3.0,
    "footprintM": {
      "sizeX": 12.0,
      "sizeZ": 6.0,
      "heightY": 0.78
    },
    "triangleBudget": {
      "minTris": 1200,
      "maxTris": 3400,
      "actualTris": 1288,
      "subpartCount": 8,
      "shadowProxyTris": 204
    },
    "isLamp": true,
    "lockedEssential": true,
    "immovable": true,
    "iconKind": "bath",
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_soak",
      "anchorOffsetsXZ": [
        [
          -4.2,
          -1.6
        ],
        [
          0.0,
          -1.6
        ],
        [
          4.2,
          -1.6
        ],
        [
          -4.2,
          1.6
        ],
        [
          0.0,
          1.6
        ],
        [
          4.2,
          1.6
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "pool_hydro_spa_basin",
    "labelZh": "氣泡水療按摩池",
    "category": "bath",
    "theme": "roppongi_pool",
    "tierClass": "xl_architectural",
    "venueTiers": [
      "L"
    ],
    "fw": 3.0,
    "fd": 2.0,
    "footprintM": {
      "sizeX": 6.0,
      "sizeZ": 4.0,
      "heightY": 0.96
    },
    "triangleBudget": {
      "minTris": 1200,
      "maxTris": 3400,
      "actualTris": 1212,
      "subpartCount": 7,
      "shadowProxyTris": 306
    },
    "isLamp": true,
    "lockedEssential": true,
    "immovable": true,
    "iconKind": "bath",
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_soak",
      "anchorOffsetsXZ": [
        [
          -1.8,
          -0.9
        ],
        [
          1.8,
          -0.9
        ],
        [
          -1.8,
          0.9
        ],
        [
          1.8,
          0.9
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "pool_sunken_wet_bar",
    "labelZh": "下沉式池畔水吧",
    "category": "surface",
    "theme": "roppongi_pool",
    "tierClass": "large",
    "venueTiers": [
      "L"
    ],
    "fw": 3.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 6.0,
      "sizeZ": 2.0,
      "heightY": 1.04
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1008,
      "subpartCount": 6,
      "shadowProxyTris": 195
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": true,
    "iconKind": "tea_bar",
    "provideSurface": {
      "surfaceKind": "counter_top",
      "heightY": 1.02,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "stand_interact",
      "anchorOffsetsXZ": [
        [
          -1.5,
          1.15
        ],
        [
          1.5,
          1.15
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "pool_teak_cabana_daybed",
    "labelZh": "柚木涼亭雙人躺榻",
    "category": "seating",
    "theme": "roppongi_pool",
    "tierClass": "large",
    "venueTiers": [
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 0.82
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 720,
      "subpartCount": 5,
      "shadowProxyTris": 274
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": "sleep_bed",
    "provideSurface": {
      "surfaceKind": "bed_top",
      "heightY": 0.56,
      "marginM": 0.1
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "lie_supine",
      "anchorOffsetsXZ": [
        [
          -0.85,
          0.0
        ],
        [
          0.85,
          0.0
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "pool_towel_valet_locker",
    "labelZh": "洞石浴巾置物櫃",
    "category": "surface",
    "theme": "roppongi_pool",
    "tierClass": "large",
    "venueTiers": [
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 1.72
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 760,
      "subpartCount": 6,
      "shadowProxyTris": 222
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "shop_shelf",
    "provideSurface": {
      "surfaceKind": "shelf_tier",
      "heightY": 1.08,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "stand_interact",
      "anchorOffsetsXZ": [
        [
          0.0,
          1.1
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "pool_citrus_pitcher_tray",
    "labelZh": "柑橘冰飲托盤組",
    "category": "treatment",
    "theme": "roppongi_pool",
    "tierClass": "small",
    "venueTiers": [
      "L"
    ],
    "fw": 0.5,
    "fd": 0.5,
    "footprintM": {
      "sizeX": 1.0,
      "sizeZ": 1.0,
      "heightY": 0.33
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 460,
      "subpartCount": 4,
      "shadowProxyTris": 274
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "counter_top",
      "table_top",
      "bed_top"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  },
  {
    "catalogId": "pool_terrace_lantern_bollard",
    "labelZh": "露天露台石柱燈",
    "category": "lighting",
    "theme": "roppongi_pool",
    "tierClass": "small",
    "venueTiers": [
      "L"
    ],
    "fw": 0.5,
    "fd": 0.5,
    "footprintM": {
      "sizeX": 1.0,
      "sizeZ": 1.0,
      "heightY": 0.72
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 340,
      "subpartCount": 3,
      "shadowProxyTris": 340
    },
    "isLamp": true,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "counter_top",
      "table_top",
      "floor_rug"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  },
  {
    "catalogId": "gym_olympic_power_rack",
    "labelZh": "奧林匹克深蹲重訓架",
    "category": "treatment",
    "theme": "shibuya_gym",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 2.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 4.0,
      "heightY": 2.51
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 1024,
      "subpartCount": 9,
      "shadowProxyTris": 277
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": true,
    "iconKind": "treatment_bed",
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "stand_interact",
      "anchorOffsetsXZ": [
        [
          0.0,
          0.0
        ],
        [
          0.0,
          1.35
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "gym_turf_sled_lane",
    "labelZh": "鼠尾草橡膠雪橇跑道",
    "category": "seating",
    "theme": "shibuya_gym",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 3.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 6.0,
      "sizeZ": 2.0,
      "heightY": 0.57
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 804,
      "subpartCount": 4,
      "shadowProxyTris": 99
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": true,
    "iconKind": null,
    "provideSurface": {
      "surfaceKind": "floor_rug",
      "heightY": 0.045,
      "marginM": 0.06
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "gym_protein_shake_counter",
    "labelZh": "高蛋白飲品調配吧台",
    "category": "surface",
    "theme": "shibuya_gym",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 1.35
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 660,
      "subpartCount": 3,
      "shadowProxyTris": 207
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "tea_bar",
    "provideSurface": {
      "surfaceKind": "counter_top",
      "heightY": 1.0,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "stand_interact",
      "anchorOffsetsXZ": [
        [
          -0.85,
          1.1
        ],
        [
          0.85,
          1.1
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "gym_dumbbell_mirror_rack",
    "labelZh": "啞鈴鏡牆備品架",
    "category": "surface",
    "theme": "shibuya_gym",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 2.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 4.0,
      "sizeZ": 2.0,
      "heightY": 2.02
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 660,
      "subpartCount": 6,
      "shadowProxyTris": 192
    },
    "isLamp": false,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "shop_shelf",
    "provideSurface": {
      "surfaceKind": "shelf_tier",
      "heightY": 1.05,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "stand_interact",
      "anchorOffsetsXZ": [
        [
          0.0,
          1.1
        ]
      ],
      "facingYawOffsetDeg": 180,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "gym_recovery_cryo_pod",
    "labelZh": "運動恢復冷療艙",
    "category": "bath",
    "theme": "shibuya_gym",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 1.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 2.0,
      "sizeZ": 2.0,
      "heightY": 1.16
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 824,
      "subpartCount": 3,
      "shadowProxyTris": 291
    },
    "isLamp": true,
    "lockedEssential": true,
    "immovable": false,
    "iconKind": "bath",
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "sit_soak",
      "anchorOffsetsXZ": [
        [
          0.0,
          0.0
        ],
        [
          0.0,
          1.15
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "gym_adjustable_bench",
    "labelZh": "橡木鋼架可調臥推椅",
    "category": "seating",
    "theme": "shibuya_gym",
    "tierClass": "large",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 1.0,
    "fd": 1.0,
    "footprintM": {
      "sizeX": 2.0,
      "sizeZ": 2.0,
      "heightY": 0.79
    },
    "triangleBudget": {
      "minTris": 600,
      "maxTris": 2200,
      "actualTris": 600,
      "subpartCount": 3,
      "shadowProxyTris": 268
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "provideSurface": {
      "surfaceKind": "bed_top",
      "heightY": 0.52,
      "marginM": 0.08
    },
    "placeableSurfaces": [],
    "interactionSpec": {
      "requiresChibiAnim": true,
      "poseKind": "lie_supine",
      "anchorOffsetsXZ": [
        [
          0.0,
          0.0
        ]
      ],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 1.5
    }
  },
  {
    "catalogId": "gym_kettlebell_chalk_stand",
    "labelZh": "壺鈴鎂粉收納座",
    "category": "treatment",
    "theme": "shibuya_gym",
    "tierClass": "small",
    "venueTiers": [
      "M",
      "L"
    ],
    "fw": 0.5,
    "fd": 0.5,
    "footprintM": {
      "sizeX": 1.0,
      "sizeZ": 1.0,
      "heightY": 0.36
    },
    "triangleBudget": {
      "minTris": 180,
      "maxTris": 600,
      "actualTris": 464,
      "subpartCount": 3,
      "shadowProxyTris": 304
    },
    "isLamp": false,
    "lockedEssential": false,
    "immovable": false,
    "iconKind": null,
    "placeableSurfaces": [
      "floor_rug",
      "shelf_tier",
      "counter_top"
    ],
    "interactionSpec": {
      "requiresChibiAnim": false,
      "poseKind": "none",
      "anchorOffsetsXZ": [],
      "facingYawOffsetDeg": 0,
      "doorwayClearanceM": 0.0
    }
  }
];

export const FURNITURE_V2_BY_ID: ReadonlyMap<string, FurnitureV2CatalogItem> = new Map(
  FURNITURE_V2_CATALOG.map((item) => [item.catalogId, item])
);

export function resolveFurnitureV2Entry(catalogId: string): FurnitureV2CatalogItem | undefined {
  return FURNITURE_V2_BY_ID.get(catalogId);
}

export function resolvePropInteractionSpec(catalogId: string): PropInteractionSpec {
  const hit = FURNITURE_V2_BY_ID.get(catalogId);
  if (hit) return hit.interactionSpec;
  return {
    requiresChibiAnim: false,
    poseKind: 'none',
    anchorOffsetsXZ: [],
    facingYawOffsetDeg: 0,
    doorwayClearanceM: DOORWAY_CLEARANCE_M,
  };
}

export function isPropLockedEssential(catalogId: string, explicitLocked?: boolean): boolean {
  if (explicitLocked !== undefined) return Boolean(explicitLocked);
  const hit = FURNITURE_V2_BY_ID.get(catalogId);
  return Boolean(hit?.lockedEssential || hit?.immovable);
}

export function isPropImmovable(catalogId: string, explicitImmovable?: boolean): boolean {
  if (explicitImmovable !== undefined) return Boolean(explicitImmovable);
  const hit = FURNITURE_V2_BY_ID.get(catalogId);
  return Boolean(hit?.immovable);
}

/**
 * Checks whether placing a prop centered at (wx, wz) with world footprint (sizeX_m, sizeZ_m)
 * intrudes into the mandatory 1.5m circulation clearance zone in front of any door segment.
 */
export function violatesDoorwayClearance(
  walls: Readonly<Record<string, WallSegmentSpec>>,
  wx: number,
  wz: number,
  sizeX_m: number,
  sizeZ_m: number,
  clearanceM: number = DOORWAY_CLEARANCE_M
): boolean {
  if (clearanceM <= 0) return false;
  const hx = Math.max(0.05, sizeX_m * 0.5);
  const hz = Math.max(0.05, sizeZ_m * 0.5);
  const px0 = wx - hx;
  const px1 = wx + hx;
  const pz0 = wz - hz;
  const pz1 = wz + hz;

  for (const seg of Object.values(walls)) {
    if (seg.kind !== 'door') continue;
    let dx0: number;
    let dx1: number;
    let dz0: number;
    let dz1: number;
    if (seg.axis === 'x') {
      dx0 = seg.c - clearanceM;
      dx1 = seg.c + clearanceM;
      dz0 = seg.s;
      dz1 = seg.s + 1.0;
    } else {
      dx0 = seg.s;
      dx1 = seg.s + 1.0;
      dz0 = seg.c - clearanceM;
      dz1 = seg.c + clearanceM;
    }
    if (px0 < dx1 && px1 > dx0 && pz0 < dz1 && pz1 > dz0) {
      return true;
    }
  }
  return false;
}
