"""Mandatory 2D Anti-Comb Silhouette Gate for Project Nagi Furniture v2.

Every baked 2D prop alpha silhouette must pass ALL three checks before export:
1. Scanline Solid/Empty Transition Cap (horizontal & vertical run transitions + thin-slat ratio).
2. Contour-to-Convex-Hull Perimeter Ratio: P_contour / P_convex_hull <= 1.65.
3. 3px Morphological Opening Survival Test via scipy.ndimage.binary_opening with a 3x3 element.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Any, Dict
import math
import numpy as np
from scipy import ndimage
from scipy.spatial import ConvexHull


MAX_SCANLINE_TRANSITIONS_HARD = 10
MAX_SCANLINE_TRANSITIONS_P95 = 6.0
MAX_THIN_RUN_FRACTION = 0.12
MAX_PERIMETER_TO_HULL_RATIO = 1.65
MIN_OPENING_3PX_RETENTION = 0.88
MAX_OPENING_SPLINTER_ISLANDS = 0


@dataclass(frozen=True)
class AntiCombMetrics:
    passed: bool
    fg_pixels: int
    raw_components: int
    opened_components: int
    splinter_islands: int
    max_h_transitions: int
    max_v_transitions: int
    p95_h_transitions: float
    p95_v_transitions: float
    thin_run_fraction: float
    contour_perimeter_px: float
    convex_hull_perimeter_px: float
    perimeter_to_hull_ratio: float
    opening_3px_retention: float
    checks: Dict[str, bool]
    reasons: list[str]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _compute_scanline_stats(mask: np.ndarray) -> tuple[int, int, float, float, float]:
    """Computes horizontal/vertical solid-empty run transitions and <=2px thin-run ratio."""
    h, w = mask.shape
    m_u8 = mask.astype(np.uint8)

    # Pad with zeros on left/right and top/bottom so every solid run contributes 2 transitions (0->1 and 1->0)
    pad_h = np.pad(m_u8, ((0, 0), (1, 1)), mode="constant", constant_values=0)
    h_trans = np.abs(np.diff(pad_h.astype(np.int16), axis=1)).sum(axis=1)
    active_rows = h_trans[h_trans > 0]

    pad_v = np.pad(m_u8, ((1, 1), (0, 0)), mode="constant", constant_values=0)
    v_trans = np.abs(np.diff(pad_v.astype(np.int16), axis=0)).sum(axis=0)
    active_cols = v_trans[v_trans > 0]

    max_h = int(active_rows.max()) if active_rows.size else 0
    max_v = int(active_cols.max()) if active_cols.size else 0
    p95_h = float(np.percentile(active_rows, 95)) if active_rows.size else 0.0
    p95_v = float(np.percentile(active_cols, 95)) if active_cols.size else 0.0

    # Measure fraction of foreground pixels belonging to 1px or 2px thin horizontal/vertical runs
    # A pixel is in a <=2px horizontal run if opening with 1x3 removes it; similarly 3x1 for vertical.
    fg_total = int(mask.sum())
    if fg_total == 0:
        return 0, 0, 0.0, 0.0, 1.0
    open_h3 = ndimage.binary_opening(mask, structure=np.ones((1, 3), dtype=bool))
    open_v3 = ndimage.binary_opening(mask, structure=np.ones((3, 1), dtype=bool))
    thin_h = int((mask & ~open_h3).sum())
    thin_v = int((mask & ~open_v3).sum())
    thin_fraction = max(thin_h, thin_v) / float(fg_total)
    return max_h, max_v, p95_h, p95_v, float(thin_fraction)


def _compute_marching_squares_perimeter(mask: np.ndarray) -> float:
    """Computes exact Euclidean 2D contour perimeter via Marching Squares on binary grid."""
    padded = np.pad(mask.astype(np.uint8), 1, mode="constant", constant_values=0)
    tl = padded[:-1, :-1]
    tr = padded[:-1, 1:]
    br = padded[1:, 1:]
    bl = padded[1:, :-1]
    code = (tl << 3) | (tr << 2) | (br << 1) | bl

    # Marching squares edge lengths per 2x2 cell configuration:
    # 0, 15: 0
    # 1, 2, 4, 8, 7, 11, 13, 14 (single corner cut): sqrt(0.5^2 + 0.5^2) = sqrt(2)/2
    # 3, 6, 9, 12 (axis-aligned straight edge across cell): 1.0
    # 5, 10 (saddle): 2 * (sqrt(2)/2) = sqrt(2)
    diag = math.sqrt(0.5)
    lut = np.array(
        [
            0.0,        # 0000
            diag,       # 0001
            diag,       # 0010
            1.0,        # 0011
            diag,       # 0100
            2.0 * diag, # 0101
            1.0,        # 0110
            diag,       # 0111
            diag,       # 1000
            1.0,        # 1001
            2.0 * diag, # 1010
            diag,       # 1011
            1.0,        # 1100
            diag,       # 1101
            diag,       # 1110
            0.0,        # 1111
        ],
        dtype=np.float64,
    )
    return float(lut[code].sum())


def _compute_convex_hull_perimeter(mask: np.ndarray) -> float:
    """Computes Euclidean perimeter of the 2D convex hull of foreground pixel cell corners."""
    ys, xs = np.nonzero(mask)
    if xs.size < 3:
        return 0.0
    # Extract boundary pixels only so ConvexHull runs in microseconds
    eroded = ndimage.binary_erosion(mask, structure=np.ones((3, 3), dtype=bool))
    bys, bxs = np.nonzero(mask & ~eroded)
    # Represent boundary pixel centers (consistent scale with marching-squares half-integer contour)
    pts = np.column_stack([bxs.astype(np.float64), bys.astype(np.float64)])
    if pts.shape[0] < 3:
        return 0.0
    # Add 4 half-pixel corner offsets around boundary extrema so degenerate collinear sets stay 2D
    offsets = np.array([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], dtype=np.float64)
    expanded = (pts[:, None, :] + offsets[None, :, :]).reshape(-1, 2)
    hull = ConvexHull(expanded)
    hpts = expanded[hull.vertices]
    diffs = np.roll(hpts, -1, axis=0) - hpts
    return float(np.hypot(diffs[:, 0], diffs[:, 1]).sum())


def evaluate_silhouette(
    alpha_or_mask: np.ndarray,
    alpha_threshold: int = 32,
    max_transitions_hard: int = MAX_SCANLINE_TRANSITIONS_HARD,
    max_transitions_p95: float = MAX_SCANLINE_TRANSITIONS_P95,
    max_thin_run_fraction: float = MAX_THIN_RUN_FRACTION,
    max_perimeter_ratio: float = MAX_PERIMETER_TO_HULL_RATIO,
    min_opening_retention: float = MIN_OPENING_3PX_RETENTION,
) -> AntiCombMetrics:
    """Runs all 3 mandatory Anti-Comb Silhouette Gate checks on a 2D alpha buffer or boolean mask."""
    if alpha_or_mask.ndim != 2:
        raise ValueError(f"Expected 2D alpha/mask array, got shape {alpha_or_mask.shape}")

    if alpha_or_mask.dtype == np.bool_:
        mask = alpha_or_mask
    else:
        mask = alpha_or_mask >= alpha_threshold

    fg_pixels = int(mask.sum())
    if fg_pixels < 64:
        return AntiCombMetrics(
            passed=False,
            fg_pixels=fg_pixels,
            raw_components=0,
            opened_components=0,
            splinter_islands=0,
            max_h_transitions=0,
            max_v_transitions=0,
            p95_h_transitions=0.0,
            p95_v_transitions=0.0,
            thin_run_fraction=1.0,
            contour_perimeter_px=0.0,
            convex_hull_perimeter_px=0.0,
            perimeter_to_hull_ratio=999.0,
            opening_3px_retention=0.0,
            checks={"non_empty": False, "scanline_cap": False, "perimeter_ratio": False, "opening_3px": False},
            reasons=[f"Foreground silhouette too small ({fg_pixels} px < 64 px)."],
        )

    # 1. Scanline solid/empty transition cap
    max_h, max_v, p95_h, p95_v, thin_frac = _compute_scanline_stats(mask)
    scanline_ok = (
        max_h <= max_transitions_hard
        and max_v <= max_transitions_hard
        and p95_h <= max_transitions_p95
        and p95_v <= max_transitions_p95
        and thin_frac <= max_thin_run_fraction
    )

    # 2. Contour-to-Convex-Hull perimeter ratio
    p_contour = _compute_marching_squares_perimeter(mask)
    p_hull = _compute_convex_hull_perimeter(mask)
    perim_ratio = (p_contour / p_hull) if p_hull > 1e-6 else 999.0
    perim_ok = perim_ratio <= max_perimeter_ratio

    # 3. 3px Morphological Opening survival test
    struct_3px = np.ones((3, 3), dtype=bool)
    opened = ndimage.binary_opening(mask, structure=struct_3px)
    opened_area = int(opened.sum())
    retention = opened_area / float(fg_pixels)

    conn8 = np.ones((3, 3), dtype=int)
    raw_lbl, raw_comp = ndimage.label(mask, structure=conn8)
    open_lbl, open_comp = ndimage.label(opened, structure=conn8)

    splinters = 0
    if open_comp > 0:
        counts = np.bincount(open_lbl.ravel())[1:]
        splinters = int((counts < max(16, int(0.005 * fg_pixels))).sum())

    opening_ok = (
        retention >= min_opening_retention
        and open_comp >= 1
        and open_comp <= max(1, raw_comp)
        and splinters <= MAX_OPENING_SPLINTER_ISLANDS
    )

    reasons: list[str] = []
    if not scanline_ok:
        reasons.append(
            f"Scanline comb gate failed: max_h={max_h}, max_v={max_v} (cap {max_transitions_hard}), "
            f"p95_h={p95_h:.1f}, p95_v={p95_v:.1f} (cap {max_transitions_p95}), thin_frac={thin_frac:.3f}"
        )
    if not perim_ok:
        reasons.append(
            f"Perimeter ratio gate failed: P_contour/P_hull={perim_ratio:.3f} > {max_perimeter_ratio:.2f}"
        )
    if not opening_ok:
        reasons.append(
            f"3px opening survival gate failed: retention={retention:.3f} (min {min_opening_retention:.2f}), "
            f"raw_comp={raw_comp}, open_comp={open_comp}, splinters={splinters}"
        )

    checks = {
        "scanline_cap": bool(scanline_ok),
        "perimeter_ratio": bool(perim_ok),
        "opening_3px": bool(opening_ok),
    }
    return AntiCombMetrics(
        passed=bool(scanline_ok and perim_ok and opening_ok),
        fg_pixels=fg_pixels,
        raw_components=int(raw_comp),
        opened_components=int(open_comp),
        splinter_islands=splinters,
        max_h_transitions=max_h,
        max_v_transitions=max_v,
        p95_h_transitions=round(p95_h, 3),
        p95_v_transitions=round(p95_v, 3),
        thin_run_fraction=round(thin_frac, 4),
        contour_perimeter_px=round(p_contour, 2),
        convex_hull_perimeter_px=round(p_hull, 2),
        perimeter_to_hull_ratio=round(perim_ratio, 4),
        opening_3px_retention=round(retention, 4),
        checks=checks,
        reasons=reasons,
    )


def make_synthetic_comb_railing_mask(size: int = 320) -> np.ndarray:
    """Generates an adversarial slatted railing mask that MUST fail the Anti-Comb Gate."""
    m = np.zeros((size, size), dtype=np.uint8)
    # Top and bottom rails
    m[80:94, 48:272] = 255
    m[220:236, 48:272] = 255
    # 14 thin 2px vertical comb slats
    for x in range(56, 268, 15):
        m[94:220, x : x + 2] = 255
    return m


def make_synthetic_needle_burst_mask(size: int = 320) -> np.ndarray:
    """Generates an adversarial spiky needle/fern mask that MUST fail the 3px opening & perimeter gates."""
    m = np.zeros((size, size), dtype=np.uint8)
    cy, cx = size // 2 + 40, size // 2
    yy, xx = np.ogrid[:size, :size]
    # Small pot base
    m[(yy >= cy) & (yy <= cy + 44) & (np.abs(xx - cx) <= 28)] = 255
    # 18 1-2px spiky needles radiating upward
    for deg in np.linspace(-78, 78, 18):
        rad = math.radians(deg)
        for r in range(0, 130):
            px = int(round(cx + math.sin(rad) * r))
            py = int(round(cy - math.cos(rad) * r))
            if 2 <= px < size - 2 and 2 <= py < size - 2:
                m[py, px : px + 2] = 255
    return m
