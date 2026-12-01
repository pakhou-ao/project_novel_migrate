/**
 * Reconstructs packed sprite-sheet `*_occ.webp` atlases back into full-frame
 * 2048x1600 foreground occluder layers so props/walls align 1:1 with the room.
 * Full-frame occluder PNGs (`smoke_crossroad_occ.png`) pass through directly.
 */

export interface PackedOccluderRect {
  rect: readonly [number, number, number, number];
  atlasPos: readonly [number, number];
}

export interface PackedOccluderSpec {
  atlasScale: number;
  items: readonly PackedOccluderRect[];
}

export const PACKED_OCCLUDER_SPECS: Readonly<Record<string, PackedOccluderSpec>> = {
  spa_hq_lobby: {
    atlasScale: 1.6,
    items: [
      { rect: [210, 405, 80, 85], atlasPos: [5, 5] },
      { rect: [365, 480, 70, 55], atlasPos: [90, 5] },
      { rect: [315, 490, 45, 45], atlasPos: [165, 5] },
      { rect: [285, 415, 55, 40], atlasPos: [215, 5] },
      { rect: [480, 360, 115, 140], atlasPos: [275, 5] },
      { rect: [305, 420, 180, 180], atlasPos: [395, 5] },
      { rect: [140, 425, 175, 175], atlasPos: [580, 5] },
    ],
  },
  ginza_boss_loft: {
    atlasScale: 1.6,
    items: [
      { rect: [655, 330, 80, 60], atlasPos: [5, 5] },
      { rect: [760, 375, 125, 90], atlasPos: [90, 5] },
      { rect: [605, 385, 130, 85], atlasPos: [220, 5] },
      { rect: [585, 435, 65, 45], atlasPos: [355, 5] },
      { rect: [575, 340, 35, 65], atlasPos: [425, 5] },
      { rect: [740, 460, 70, 60], atlasPos: [465, 5] },
      { rect: [500, 385, 40, 55], atlasPos: [540, 5] },
      { rect: [345, 320, 95, 130], atlasPos: [585, 5] },
      { rect: [690, 510, 160, 165], atlasPos: [685, 5] },
      { rect: [430, 365, 120, 125], atlasPos: [850, 5] },
      { rect: [545, 425, 45, 90], atlasPos: [5, 175] },
      { rect: [580, 445, 115, 145], atlasPos: [55, 175] },
      { rect: [710, 380, 220, 160], atlasPos: [175, 175] },
      { rect: [690, 495, 30, 25], atlasPos: [400, 175] },
      { rect: [375, 425, 175, 175], atlasPos: [435, 175] },
      { rect: [710, 495, 155, 165], atlasPos: [615, 175] },
    ],
  },
  canal_sento_locker: {
    atlasScale: 1.6,
    items: [
      { rect: [520, 250, 80, 90], atlasPos: [5, 5] },
      { rect: [435, 300, 80, 80], atlasPos: [90, 5] },
      { rect: [595, 300, 70, 50], atlasPos: [175, 5] },
      { rect: [510, 380, 75, 60], atlasPos: [250, 5] },
      { rect: [655, 320, 40, 60], atlasPos: [330, 5] },
      { rect: [410, 365, 30, 35], atlasPos: [375, 5] },
      { rect: [735, 260, 35, 105], atlasPos: [410, 5] },
      { rect: [530, 275, 215, 150], atlasPos: [450, 5] },
      { rect: [370, 310, 160, 170], atlasPos: [670, 5] },
      { rect: [360, 385, 155, 165], atlasPos: [835, 5] },
      { rect: [525, 390, 265, 220], atlasPos: [5, 180] },
    ],
  },
};

const RECONSTRUCTED_CACHE = new Map<string, string>();

export async function resolveReconstructedOccluderUrl(
  zoneKey: string | null,
  rawUrl: string | null
): Promise<string | null> {
  if (!rawUrl) return null;
  if (!zoneKey || !PACKED_OCCLUDER_SPECS[zoneKey]) {
    return rawUrl;
  }
  const cacheKey = `${zoneKey}::${rawUrl}`;
  const cached = RECONSTRUCTED_CACHE.get(cacheKey);
  if (cached) return cached;

  const spec = PACKED_OCCLUDER_SPECS[zoneKey];
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load occluder ${rawUrl}`));
    el.src = rawUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;

  const sc = spec.atlasScale;
  for (const item of spec.items) {
    const [dx, dy, dw, dh] = item.rect;
    const [sx, sy] = item.atlasPos;
    ctx.drawImage(
      img,
      sx * sc,
      sy * sc,
      dw * sc,
      dh * sc,
      dx * sc,
      dy * sc,
      dw * sc,
      dh * sc
    );
  }

  const dataUrl = canvas.toDataURL('image/png');
  RECONSTRUCTED_CACHE.set(cacheKey, dataUrl);
  return dataUrl;
}
