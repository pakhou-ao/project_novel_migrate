import type { ChibiPoseOverrides } from './chibiSkeleton.ts';

/**
 * 6-Slot Chibi Skeleton Atlas URLs, Expression Sprites & Pose Presets (`src/ui/scene/chibi/`).
 */

export const CHIBI_RIG_CANVAS_W = 384;
export const CHIBI_RIG_CANVAS_H = 460;

// Foot anchor rests at `canvasH - 22 = 438px` (`groundY`), with full visible height ~368px (80% of 460px)
export const CHIBI_RIG_ANCHOR_V = 438 / CHIBI_RIG_CANVAS_H;
export const CHIBI_RIG_VISIBLE_FRAC = 368 / CHIBI_RIG_CANVAS_H;

export interface ChibiRigAtlasUrls {
  readonly frontAtlasUrl: string;
  readonly backAtlasUrl: string;
}

export const BOSS_RIG_ATLAS_URLS: ChibiRigAtlasUrls = {
  frontAtlasUrl: new URL(
    '../../../../sandbox/chibi_rd/outputs/flow_c1_v2_wireframe_4/chibi_protag_v2_atlas.png',
    import.meta.url
  ).href,
  backAtlasUrl: new URL(
    '../../../../sandbox/chibi_rd/outputs/flow_back_skin1_protag_v2/chibi_protag_v2_back_atlas.png',
    import.meta.url
  ).href,
};

export const PROTAG_EXPR_NORMAL_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_00_normal.png',
  import.meta.url
).href;

export const PROTAG_EXPR_BLINK_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_01_blink_neutral.png',
  import.meta.url
).href;

export const PROTAG_FRONT_POSE_OVERRIDES: ChibiPoseOverrides = {
  nearArm: { dx: -4, dy: -3.5, scaleX: 1, scaleY: 1, deg: 0 },
  farLeg: { dx: 2.5, dy: 5, scaleX: 0.95, scaleY: 0.95, deg: 0 },
  nearLeg: { dx: 2, dy: -1, scaleX: 1, scaleY: 1, deg: 0 },
  torso: { dx: 0, dy: 0, scaleX: 1, scaleY: 1, deg: 3 },
};

export const PROTAG_BACK_POSE_OVERRIDES: ChibiPoseOverrides = {
  nearArm: { dx: 13.5, dy: -16, scaleX: 1, scaleY: 0.93, deg: 0, alpha: 1 },
  farArm: { dx: 0.5, dy: -18.5, scaleX: 1, scaleY: 0.95, deg: 0, alpha: 1 },
  torso: { dx: 0, dy: -3.5, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
  head: { dx: 0, dy: -33, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
  farLeg: { dx: -1, dy: -4.5, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
  nearLeg: { dx: -1, dy: -7.5, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
};

export const V3_BACK_POSE_OVERRIDES: ChibiPoseOverrides = {
  nearArm: { dx: 16, dy: -4.5, scaleX: 1, scaleY: 0.93, deg: 0, alpha: 1 },
  farArm: { dx: 12.5, dy: -6, scaleX: 1, scaleY: 0.95, deg: 0, alpha: 1 },
  torso: { dx: 0, dy: -3.5, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
  head: { dx: 0, dy: 1.5, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
  farLeg: { dx: -1, dy: -4.5, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
  nearLeg: { dx: -1, dy: -7.5, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 },
};

export const LEGACY_BOSS_RIG_ATLAS_URLS: ChibiRigAtlasUrls = {
  frontAtlasUrl: new URL(
    '../../../../sandbox/scene_stylization_handoff/smoke_assets/chibi_rig/iso_parts_boss_v2.png',
    import.meta.url
  ).href,
  backAtlasUrl: new URL(
    '../../../../sandbox/scene_stylization_handoff/smoke_assets/chibi_rig/iso_back_parts_boss_v2.png',
    import.meta.url
  ).href,
};

export const GUEST_RIG_ATLAS_URLS: ChibiRigAtlasUrls = {
  frontAtlasUrl: new URL(
    '../../../../sandbox/scene_stylization_handoff/smoke_assets/chibi_rig/iso_parts_mannequin3d.png',
    import.meta.url
  ).href,
  backAtlasUrl: new URL(
    '../../../../sandbox/scene_stylization_handoff/smoke_assets/chibi_rig/iso_back_parts_mannequin3d.png',
    import.meta.url
  ).href,
};
