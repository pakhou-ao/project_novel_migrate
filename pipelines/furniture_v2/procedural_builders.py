"""100% Clean-Slate Procedural 3D Furniture Builders for Project Nagi Furniture v2.

Covers all S/M/L venue tiers, essential venue hotspot icons, backwards-compatible starter IDs,
and stackable surface decor props using ONLY numpy + scipy primitives from mesh_primitives.py.
Every builder uses mortised physical overlap between sub-parts (zero floating parts) and
solid-backed / generous C^1 beveled forms (zero comb/needle artifacts).
"""

from __future__ import annotations

from typing import Callable, Dict
import math
import numpy as np

from .mesh_primitives import (
    MeshAssembler,
    PALETTE_SRGB,
    ProceduralMesh,
    chamfered_cylinder,
    hollow_rect_basin,
    hollow_tub_shell,
    lathed_revolve,
    rounded_box,
    swept_tube,
    tufted_cushion,
)


def build_v2_treatment_bed_hinoki() -> ProceduralMesh:
    """Hinoki spa treatment table with recessed lower linen shelf, plush mattress, face cradle & bolster."""
    asm = MeshAssembler()
    # 4 sturdy chamfered corner posts (mortised from y=0 up into frame at y=0.62)
    for sx in (-0.64, 0.64):
        for sz in (-1.42, 1.42):
            asm.add_part(
                rounded_box(
                    (0.14, 0.62, 0.14),
                    (sx, 0.31, sz),
                    radius=0.032,
                    segs_u=12,
                    segs_v=6,
                    color_srgb=PALETTE_SRGB["hinoki_warm"],
                )
            )
    # Lower solid hinoki linen storage deck (connects all 4 legs cleanly and blocks comb gaps)
    asm.add_part(
        rounded_box(
            (1.40, 0.10, 2.96),
            (0.0, 0.22, 0.0),
            radius=0.028,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # Folded spa towels stacked on lower shelf
    asm.add_part(
        rounded_box(
            (0.86, 0.14, 0.92),
            (0.0, 0.32, -0.35),
            radius=0.045,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["oat_linen"],
            material_kind="fabric",
        )
    )
    # Upper mortised timber bed apron frame
    asm.add_part(
        rounded_box(
            (1.52, 0.15, 3.12),
            (0.0, 0.58, 0.0),
            radius=0.035,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # Plush C^1 upholstered treatment mattress
    asm.add_part(
        tufted_cushion(
            (1.58, 0.20, 3.16),
            (0.0, 0.73, -0.04),
            radius=0.068,
            tuft_cols=2,
            tuft_rows=4,
            tuft_depth=0.010,
            segs_u=18,
            segs_v=9,
            color_srgb=PALETTE_SRGB["cream_cushion"],
        )
    )
    # Sage-mist linen treatment runner across midsection
    asm.add_part(
        rounded_box(
            (1.61, 0.06, 1.05),
            (0.0, 0.81, -0.15),
            radius=0.022,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["sage_mist"],
            material_kind="fabric",
        )
    )
    # Contoured horseshoed/torus-like cushioned face cradle at +Z head end (overlaps frame & mattress)
    asm.add_part(
        rounded_box(
            (0.64, 0.14, 0.44),
            (0.0, 0.76, 1.66),
            radius=0.055,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["oat_linen"],
            material_kind="fabric",
        )
    )
    # Cylindrical knee bolster pillow at -Z foot end
    asm.add_part(
        rounded_box(
            (1.18, 0.16, 0.28),
            (0.0, 0.86, -1.12),
            radius=0.075,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["cashmere_sand"],
            material_kind="fabric",
        )
    )
    return asm.build()


def build_f003_hinoki_cold_plunge_barrel() -> ProceduralMesh:
    """Circular hinoki stave cold plunge barrel tub with copper bands, water surface & attached step stool."""
    asm = MeshAssembler()
    # Main stave barrel shell
    asm.add_part(
        hollow_tub_shell(
            outer_radius=1.32,
            wall_thick=0.14,
            height=1.08,
            cavity_floor_y=0.22,
            center_xyz=(0.0, 0.0, -0.12),
            radial_segs=28,
            scale_xz=(1.04, 0.96),
            color_srgb=PALETTE_SRGB["hinoki_warm"],
            material_kind="stave_wood",
        )
    )
    # Lower & upper brushed-copper tension hoops
    for hoop_y in (0.28, 0.78):
        asm.add_part(
            chamfered_cylinder(
                radius_bottom=1.345,
                radius_top=1.345,
                height=0.065,
                center_xyz=(0.0, hoop_y, -0.12),
                bevel=0.015,
                radial_segs=26,
                color_srgb=PALETTE_SRGB["brushed_copper"],
                material_kind="metal",
                roughness=0.30,
                scale_xz=(1.04, 0.96),
            )
        )
    # Calm mineral cold-plunge water disc inside barrel
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=1.19,
            radius_top=1.19,
            height=0.08,
            center_xyz=(0.0, 0.88, -0.12),
            bevel=0.02,
            radial_segs=24,
            color_srgb=PALETTE_SRGB["calm_aqua_water"],
            material_kind="water",
            roughness=0.16,
            scale_xz=(1.04, 0.96),
        )
    )
    # Attached 2-step solid hinoki entry block overlapping front of barrel at +Z
    asm.add_part(
        rounded_box(
            (1.18, 0.26, 0.62),
            (0.0, 0.13, 1.20),
            radius=0.035,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    asm.add_part(
        rounded_box(
            (1.08, 0.24, 0.36),
            (0.0, 0.36, 1.02),
            radius=0.032,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    return asm.build()


def build_v2_onsen_stone_bath() -> ProceduralMesh:
    """Honed basalt onsen soaking bath with wide coping rim, mineral water, hinoki headrest & brass spout."""
    asm = MeshAssembler()
    # Grounded stone plinth base
    asm.add_part(
        rounded_box(
            (3.28, 0.22, 2.76),
            (0.0, 0.11, 0.0),
            radius=0.04,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["onsen_basalt"],
            material_kind="stone",
        )
    )
    # Sculpted rounded-rect stone soaking vessel (elliptical/superquadric tub shell)
    asm.add_part(
        hollow_tub_shell(
            outer_radius=1.52,
            wall_thick=0.22,
            height=0.78,
            cavity_floor_y=0.20,
            center_xyz=(0.0, 0.18, 0.0),
            radial_segs=28,
            scale_xz=(1.04, 0.86),
            color_srgb=PALETTE_SRGB["onsen_rim"],
            material_kind="stone",
            roughness=0.58,
        )
    )
    # Warm mineral water plane
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=1.31,
            radius_top=1.31,
            height=0.08,
            center_xyz=(0.0, 0.78, 0.0),
            bevel=0.02,
            radial_segs=24,
            color_srgb=PALETTE_SRGB["calm_aqua_water"],
            material_kind="water",
            roughness=0.14,
            scale_xz=(1.04, 0.86),
        )
    )
    # Warm hinoki bath-edge neck pillow & bucket rest block
    asm.add_part(
        rounded_box(
            (0.92, 0.12, 0.30),
            (-0.75, 0.97, -1.06),
            radius=0.038,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # Stone + copper water spout block on +X rim
    asm.add_part(
        rounded_box(
            (0.36, 0.34, 0.38),
            (1.42, 1.02, 0.0),
            radius=0.035,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["onsen_basalt"],
            material_kind="stone",
        )
    )
    asm.add_part(
        rounded_box(
            (0.34, 0.09, 0.16),
            (1.22, 1.06, 0.0),
            radius=0.028,
            segs_u=10,
            segs_v=6,
            color_srgb=PALETTE_SRGB["brushed_copper"],
            material_kind="metal",
        )
    )
    return asm.build()


def build_v2_tea_bar_counter() -> ProceduralMesh:
    """Solid-backed hinoki & travertine herbal tea reception counter (provideSurface: counter_top, topY=0.96)."""
    asm = MeshAssembler()
    # Recessed dark walnut toe-kick plinth
    asm.add_part(
        rounded_box(
            (3.36, 0.14, 1.24),
            (0.0, 0.07, 0.0),
            radius=0.025,
            segs_u=14,
            segs_v=6,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # Main solid hinoki cabinet body with subtle fluted front relief (solid backing -> zero comb gaps!)
    def _wainscot_relief(g: np.ndarray) -> np.ndarray:
        out = g.copy()
        front = out[..., 2] > 0.45
        rib = np.cos(out[..., 0] * (2.0 * math.pi / 0.28)) * 0.014
        out[..., 2] = np.where(front, out[..., 2] + rib, out[..., 2])
        return out

    asm.add_part(
        rounded_box(
            (3.48, 0.78, 1.36),
            (0.0, 0.50, 0.0),
            radius=0.042,
            segs_u=22,
            segs_v=9,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
            deform_fn=_wainscot_relief,
        )
    )
    # Overhanging honed travertine stone countertop slab (top at y = 0.96m)
    asm.add_part(
        rounded_box(
            (3.64, 0.10, 1.52),
            (0.0, 0.91, 0.03),
            radius=0.036,
            segs_u=18,
            segs_v=8,
            color_srgb=PALETTE_SRGB["travertine_stone"],
            material_kind="stone",
            roughness=0.40,
        )
    )
    # Raised walnut customer tea-tasting ledge along front half
    asm.add_part(
        rounded_box(
            (2.10, 0.08, 0.44),
            (-0.55, 0.99, 0.48),
            radius=0.028,
            segs_u=14,
            segs_v=6,
            color_srgb=PALETTE_SRGB["natural_oak"],
        )
    )
    # Built-in celadon matcha/tea kettle vessel on right side of counter
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.18,
            radius_top=0.15,
            height=0.22,
            center_xyz=(1.22, 0.94, -0.15),
            bevel=0.035,
            radial_segs=16,
            color_srgb=PALETTE_SRGB["celadon_glaze"],
            material_kind="ceramic",
            roughness=0.28,
        )
    )
    return asm.build()


def build_v2_apothecary_shop_shelf() -> ProceduralMesh:
    """Solid-backed walnut & oat-ash apothecary retail display shelf (provideSurface: shelf_tier)."""
    asm = MeshAssembler()
    # Lower enclosed storage cabinet base (y = 0..0.56m)
    asm.add_part(
        rounded_box(
            (3.36, 0.56, 1.18),
            (0.0, 0.28, 0.0),
            radius=0.040,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # Full-height solid oat-ash back panel (eliminates any open comb lattice!)
    asm.add_part(
        rounded_box(
            (3.32, 1.52, 0.16),
            (0.0, 1.28, -0.48),
            radius=0.032,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["oat_linen"],
            material_kind="wood",
        )
    )
    # Two solid side gable cheeks overlapping cabinet base & back panel
    for sx in (-1.58, 1.58):
        asm.add_part(
            rounded_box(
                (0.16, 1.52, 1.08),
                (sx, 1.28, -0.02),
                radius=0.032,
                segs_u=12,
                segs_v=6,
                color_srgb=PALETTE_SRGB["walnut_warm"],
            )
        )
    # Three thick beveled hinoki display shelf tiers (middle tier at y=1.04m matches shelf_tier heightY)
    for sy in (1.02, 1.50, 1.98):
        asm.add_part(
            rounded_box(
                (3.26, 0.08, 1.04),
                (0.0, sy, -0.02),
                radius=0.026,
                segs_u=14,
                segs_v=6,
                color_srgb=PALETTE_SRGB["hinoki_light"],
            )
        )
    # Grouped apothecary amber/celadon jar clusters anchored into tiers
    for bx, by, col in (
        (-0.92, 1.05, PALETTE_SRGB["celadon_glaze"]),
        (0.88, 1.05, PALETTE_SRGB["oat_porcelain"]),
        (-0.35, 1.53, PALETTE_SRGB["brushed_copper"]),
    ):
        asm.add_part(
            chamfered_cylinder(
                radius_bottom=0.16,
                radius_top=0.14,
                height=0.26,
                center_xyz=(bx, by, -0.08),
                bevel=0.03,
                radial_segs=14,
                color_srgb=col,
                material_kind="ceramic",
            )
        )
    return asm.build()


def build_v2_ginza_study_desk() -> ProceduralMesh:
    """Warm walnut & natural oak executive study desk with modesty panel, drawer pedestal & tucked chair."""
    asm = MeshAssembler()
    # Left drawer pedestal cabinet (grounded at y=0..0.74)
    asm.add_part(
        rounded_box(
            (0.92, 0.74, 1.36),
            (-1.12, 0.37, -0.06),
            radius=0.038,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # Right solid slab leg panel
    asm.add_part(
        rounded_box(
            (0.22, 0.74, 1.34),
            (1.38, 0.37, -0.06),
            radius=0.035,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # Solid oak modesty back apron connecting left pedestal and right slab leg (prevents open comb legs)
    asm.add_part(
        rounded_box(
            (2.62, 0.52, 0.14),
            (0.14, 0.44, -0.58),
            radius=0.028,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["natural_oak"],
        )
    )
    # Wide C^1 bullnose natural oak desktop (top at y = 0.80m)
    asm.add_part(
        rounded_box(
            (3.38, 0.10, 1.56),
            (0.0, 0.75, -0.04),
            radius=0.038,
            segs_u=18,
            segs_v=8,
            color_srgb=PALETTE_SRGB["natural_oak"],
        )
    )
    # Leather/linen desk blotter mat
    asm.add_part(
        rounded_box(
            (1.24, 0.03, 0.76),
            (0.22, 0.805, 0.05),
            radius=0.012,
            segs_u=12,
            segs_v=5,
            color_srgb=PALETTE_SRGB["oat_linen"],
            material_kind="fabric",
        )
    )
    # Tucked-in sculpted upholstered study chair overlapping desk kneehole
    asm.add_part(
        rounded_box(
            (0.82, 0.46, 0.78),
            (0.22, 0.23, 0.56),
            radius=0.045,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    asm.add_part(
        tufted_cushion(
            (0.86, 0.14, 0.80),
            (0.22, 0.50, 0.56),
            radius=0.05,
            tuft_cols=2,
            tuft_rows=2,
            tuft_depth=0.008,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["cognac_tan"],
        )
    )
    asm.add_part(
        rounded_box(
            (0.84, 0.44, 0.16),
            (0.22, 0.74, 0.90),
            radius=0.045,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["cognac_tan"],
            material_kind="fabric",
        )
    )
    return asm.build()


def build_v2_loft_platform_sleep_bed() -> ProceduralMesh:
    """Japanese-modern hinoki platform sleep bed with oat-linen headboard, plush mattress & sage duvet."""
    asm = MeshAssembler()
    # Recessed plinth base
    asm.add_part(
        rounded_box(
            (3.16, 0.16, 3.36),
            (0.0, 0.08, 0.0),
            radius=0.030,
            segs_u=14,
            segs_v=6,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # Wide beveled hinoki platform surround
    asm.add_part(
        rounded_box(
            (3.52, 0.18, 3.68),
            (0.0, 0.23, 0.0),
            radius=0.048,
            segs_u=18,
            segs_v=8,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # Upholstered oat-linen & timber headboard at -Z
    asm.add_part(
        rounded_box(
            (3.48, 0.96, 0.24),
            (0.0, 0.66, -1.68),
            radius=0.052,
            segs_u=16,
            segs_v=8,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    asm.add_part(
        tufted_cushion(
            (3.12, 0.66, 0.18),
            (0.0, 0.72, -1.52),
            radius=0.055,
            tuft_cols=4,
            tuft_rows=2,
            tuft_depth=0.012,
            segs_u=16,
            segs_v=8,
            color_srgb=PALETTE_SRGB["oat_linen"],
        )
    )
    # Thick rounded cream mattress (top around y = 0.56m)
    asm.add_part(
        tufted_cushion(
            (3.08, 0.28, 3.16),
            (0.0, 0.44, 0.10),
            radius=0.080,
            tuft_cols=3,
            tuft_rows=3,
            tuft_depth=0.010,
            segs_u=18,
            segs_v=9,
            color_srgb=PALETTE_SRGB["cream_cushion"],
        )
    )
    # Folded sage-mist duvet blanket over foot half
    asm.add_part(
        rounded_box(
            (3.14, 0.16, 1.78),
            (0.0, 0.54, 0.76),
            radius=0.055,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["sage_mist"],
            material_kind="fabric",
        )
    )
    # Twin plump sleeping pillows
    for px in (-0.74, 0.74):
        asm.add_part(
            rounded_box(
                (1.18, 0.18, 0.54),
                (px, 0.585, -1.08),
                radius=0.068,
                segs_u=14,
                segs_v=7,
                color_srgb=PALETTE_SRGB["oat_porcelain"],
                material_kind="fabric",
            )
        )
    return asm.build()


def build_f095_chesterfield_tufted_sofa_3seat() -> ProceduralMesh:
    """3-seat Bright-Glass tufted lounge sofa on solid oak plinth with rolled arms & 3 cushions."""
    asm = MeshAssembler()
    # Grounded warm oak plinth frame
    asm.add_part(
        rounded_box(
            (4.84, 0.18, 1.56),
            (0.0, 0.09, 0.0),
            radius=0.035,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["natural_oak"],
        )
    )
    # Lower upholstered seat deck
    asm.add_part(
        rounded_box(
            (4.96, 0.24, 1.66),
            (0.0, 0.28, 0.02),
            radius=0.055,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["cashmere_sand"],
            material_kind="fabric",
        )
    )
    # Deep button-tufted Chesterfield backrest
    asm.add_part(
        tufted_cushion(
            (4.96, 0.66, 0.46),
            (0.0, 0.66, -0.58),
            radius=0.12,
            tuft_cols=6,
            tuft_rows=2,
            tuft_depth=0.018,
            segs_u=20,
            segs_v=9,
            color_srgb=PALETTE_SRGB["cashmere_sand"],
        )
    )
    # Left & right rolled C^1 bolster armrests
    for ax in (-2.26, 2.26):
        asm.add_part(
            rounded_box(
                (0.50, 0.54, 1.68),
                (ax, 0.60, 0.02),
                radius=0.14,
                segs_u=14,
                segs_v=7,
                color_srgb=PALETTE_SRGB["cashmere_sand"],
                material_kind="fabric",
            )
        )
    # Three plush seat cushions
    for cx in (-1.34, 0.0, 1.34):
        asm.add_part(
            tufted_cushion(
                (1.30, 0.20, 1.18),
                (cx, 0.47, 0.18),
                radius=0.065,
                tuft_cols=2,
                tuft_rows=2,
                tuft_depth=0.010,
                segs_u=14,
                segs_v=7,
                color_srgb=PALETTE_SRGB["cream_cushion"],
            )
        )
    return asm.build()


def build_f107_cashmere_throw_lounge_daybed() -> ProceduralMesh:
    """Boucle & hinoki lounge daybed with cylindrical bolster and draped cashmere throw."""
    asm = MeshAssembler()
    # Recessed solid timber sled base + stretcher plinth
    asm.add_part(
        rounded_box(
            (3.32, 0.22, 1.44),
            (0.0, 0.11, 0.0),
            radius=0.038,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # Thick hinoki platform frame
    asm.add_part(
        rounded_box(
            (3.56, 0.14, 1.62),
            (0.0, 0.27, 0.0),
            radius=0.042,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # Plush tufted daybed cushion
    asm.add_part(
        tufted_cushion(
            (3.48, 0.22, 1.54),
            (0.0, 0.43, 0.0),
            radius=0.072,
            tuft_cols=5,
            tuft_rows=2,
            tuft_depth=0.014,
            segs_u=20,
            segs_v=9,
            color_srgb=PALETTE_SRGB["oat_linen"],
        )
    )
    # Draped warm cashmere throw band wrapping across right third
    asm.add_part(
        rounded_box(
            (1.12, 0.25, 1.60),
            (0.86, 0.44, 0.0),
            radius=0.055,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["cashmere_sand"],
            material_kind="fabric",
        )
    )
    # Cylindrical headrest bolster at -X end
    asm.add_part(
        rounded_box(
            (0.34, 0.24, 1.36),
            (-1.38, 0.61, 0.0),
            radius=0.095,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["cognac_tan"],
            material_kind="fabric",
        )
    )
    return asm.build()


def build_f054_hinoki_cypress_steam_bench() -> ProceduralMesh:
    """Two-tier solid-riser hinoki cypress steam sauna bench with warm cove glow strip."""
    asm = MeshAssembler()
    # Lower tier solid hinoki base & bench seat (solid risers eliminate comb gaps!)
    asm.add_part(
        rounded_box(
            (3.48, 0.44, 0.92),
            (0.0, 0.22, 0.36),
            radius=0.042,
            segs_u=18,
            segs_v=8,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # Overhanging beveled lower bench bullnose plank
    asm.add_part(
        rounded_box(
            (3.58, 0.09, 0.98),
            (0.0, 0.46, 0.38),
            radius=0.032,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # Upper tier solid hinoki bench block overlapping lower tier
    asm.add_part(
        rounded_box(
            (3.48, 0.82, 0.88),
            (0.0, 0.41, -0.38),
            radius=0.042,
            segs_u=18,
            segs_v=8,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    asm.add_part(
        rounded_box(
            (3.58, 0.09, 0.94),
            (0.0, 0.84, -0.36),
            radius=0.032,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # Warm linear cove LED diffuser tucked under upper lip
    asm.add_part(
        rounded_box(
            (3.10, 0.06, 0.08),
            (0.0, 0.76, 0.06),
            radius=0.020,
            segs_u=12,
            segs_v=5,
            color_srgb=PALETTE_SRGB["washi_glow"],
            material_kind="ceramic",
            emissive=1.0,
        )
    )
    return asm.build()


def build_v2_chabudai_low_tea_table() -> ProceduralMesh:
    """Rounded-square natural oak chabudai tea table with lower tatami tray shelf (provideSurface: table_top)."""
    asm = MeshAssembler()
    # Grounded cross-stretcher plinth shelf
    asm.add_part(
        rounded_box(
            (1.76, 0.10, 1.76),
            (0.0, 0.05, 0.0),
            radius=0.032,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # 4 sturdy sculpted pillar legs mortised from plinth shelf up into tabletop apron
    for lx in (-0.68, 0.68):
        for lz in (-0.68, 0.68):
            asm.add_part(
                rounded_box(
                    (0.20, 0.42, 0.20),
                    (lx, 0.24, lz),
                    radius=0.048,
                    segs_u=12,
                    segs_v=6,
                    color_srgb=PALETTE_SRGB["natural_oak"],
                )
            )
    # Center recessed tea-caddy box shelf bridging all 4 legs (adds functional richness & solid silhouette core)
    asm.add_part(
        rounded_box(
            (1.56, 0.14, 1.56),
            (0.0, 0.24, 0.0),
            radius=0.035,
            segs_u=14,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # Wide C^1 beveled oak tabletop (top at y = 0.52m)
    asm.add_part(
        rounded_box(
            (2.24, 0.11, 2.24),
            (0.0, 0.465, 0.0),
            radius=0.048,
            segs_u=20,
            segs_v=9,
            color_srgb=PALETTE_SRGB["natural_oak"],
        )
    )
    return asm.build()


# ============================================================================
# Compact & Stackable Surface / Lighting / Botanical Props (180 - 600 tris)
# ============================================================================


def build_f243_cantilevered_arc_floor_lamp() -> ProceduralMesh:
    """Modern sculptural cantilevered arc floor lamp with travertine base, sturdy walnut/brass spine & warm dome."""
    asm = MeshAssembler()
    # Heavy chamfered travertine stone drum base
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.44,
            radius_top=0.40,
            height=0.16,
            center_xyz=(-0.14, 0.0, 0.06),
            bevel=0.032,
            radial_segs=14,
            color_srgb=PALETTE_SRGB["travertine_stone"],
            material_kind="stone",
        )
    )
    # Sturdy curved cantilevered column (thick radius 0.095..0.068m -> zero needle breakup!)
    curve = [
        (-0.16, 0.12, 0.06),
        (-0.18, 0.54, 0.07),
        (-0.14, 0.98, 0.05),
        (-0.04, 1.38, 0.00),
        (0.10, 1.68, -0.06),
        (0.24, 1.80, -0.12),
    ]
    radii = [0.095, 0.088, 0.082, 0.076, 0.072, 0.068]
    asm.add_part(
        swept_tube(
            curve_pts=curve,
            radii=radii,
            radial_segs=10,
            color_srgb=PALETTE_SRGB["warm_brass"],
            material_kind="metal",
            roughness=0.32,
        )
    )
    # Warm glowing washi & brass dome shade suspended overlapping the arc tip
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.38,
            radius_top=0.22,
            height=0.32,
            center_xyz=(0.22, 1.54, -0.11),
            bevel=0.045,
            radial_segs=14,
            color_srgb=PALETTE_SRGB["washi_glow"],
            material_kind="ceramic",
            roughness=0.25,
            emissive=1.0,
        )
    )
    return asm.build()


def build_v2_washi_andon_table_lamp() -> ProceduralMesh:
    """Compact hinoki & glowing washi table lantern (stackable on counter_top, table_top, shelf_tier)."""
    asm = MeshAssembler()
    # Beveled walnut/hinoki base plinth
    asm.add_part(
        rounded_box(
            (0.46, 0.10, 0.46),
            (0.0, 0.05, 0.0),
            radius=0.025,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # Glowing cylindrical washi paper lantern body
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.20,
            radius_top=0.19,
            height=0.52,
            center_xyz=(0.0, 0.08, 0.0),
            bevel=0.032,
            radial_segs=16,
            color_srgb=PALETTE_SRGB["washi_glow"],
            material_kind="ceramic",
            emissive=1.0,
        )
    )
    # Hinoki top cap crown ring
    asm.add_part(
        rounded_box(
            (0.42, 0.07, 0.42),
            (0.0, 0.60, 0.0),
            radius=0.022,
            segs_u=10,
            segs_v=5,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    return asm.build()


def build_v2_ceramic_aroma_diffuser() -> ProceduralMesh:
    """Lathed matte oat-porcelain ultrasonic aroma diffuser on walnut dish coaster."""
    asm = MeshAssembler()
    # Turned walnut coaster dish
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.26,
            radius_top=0.28,
            height=0.07,
            center_xyz=(0.0, 0.0, 0.0),
            bevel=0.020,
            radial_segs=14,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # Sculptural teardrop porcelain diffuser body
    profile = [
        (0.0, 0.05),
        (0.18, 0.05),
        (0.24, 0.14),
        (0.23, 0.28),
        (0.16, 0.42),
        (0.09, 0.52),
        (0.06, 0.56),
        (0.0, 0.56),
    ]
    asm.add_part(
        lathed_revolve(
            profile_ry=profile,
            center_xyz=(0.0, 0.0, 0.0),
            radial_segs=15,
            color_srgb=PALETTE_SRGB["oat_porcelain"],
            material_kind="ceramic",
            roughness=0.32,
        )
    )
    # Brass collar accent ring
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.095,
            radius_top=0.082,
            height=0.05,
            center_xyz=(0.0, 0.50, 0.0),
            bevel=0.012,
            radial_segs=12,
            color_srgb=PALETTE_SRGB["warm_brass"],
            material_kind="metal",
        )
    )
    return asm.build()


def build_v2_hinoki_towel_tray() -> ProceduralMesh:
    """Beveled hinoki hospitality tray with two plump rolled spa towels & celadon oil bottle."""
    asm = MeshAssembler()
    # Solid beveled hinoki tray base
    asm.add_part(
        rounded_box(
            (0.74, 0.09, 0.54),
            (0.0, 0.045, 0.0),
            radius=0.026,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # Two rolled cream & sage linen towels nestled into tray
    asm.add_part(
        rounded_box(
            (0.22, 0.18, 0.42),
            (-0.18, 0.15, 0.0),
            radius=0.075,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["cream_cushion"],
            material_kind="fabric",
        )
    )
    asm.add_part(
        rounded_box(
            (0.22, 0.18, 0.42),
            (0.04, 0.15, 0.0),
            radius=0.075,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["sage_mist"],
            material_kind="fabric",
        )
    )
    # Small celadon essential oil bottle on right side of tray
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.09,
            radius_top=0.07,
            height=0.24,
            center_xyz=(0.24, 0.07, 0.0),
            bevel=0.022,
            radial_segs=12,
            color_srgb=PALETTE_SRGB["celadon_glaze"],
            material_kind="ceramic",
        )
    )
    return asm.build()


def build_v2_ikebana_moss_planter() -> ProceduralMesh:
    """Glazed celadon stoneware bowl with lush Kyoto moss dome & river stone accent (zero comb spikes)."""
    asm = MeshAssembler()
    # Wide footed celadon bowl
    bowl_profile = [
        (0.0, 0.0),
        (0.18, 0.0),
        (0.22, 0.05),
        (0.34, 0.16),
        (0.36, 0.26),
        (0.32, 0.30),
        (0.0, 0.28),
    ]
    asm.add_part(
        lathed_revolve(
            profile_ry=bowl_profile,
            center_xyz=(0.0, 0.0, 0.0),
            radial_segs=18,
            color_srgb=PALETTE_SRGB["celadon_glaze"],
            material_kind="ceramic",
            roughness=0.28,
        )
    )
    # Lush mounded Kyoto moss cushion
    asm.add_part(
        rounded_box(
            (0.54, 0.22, 0.50),
            (-0.03, 0.30, 0.0),
            radius=0.095,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["moss_green"],
            material_kind="fabric",
        )
    )
    # Sculptural river stone nestled into moss
    asm.add_part(
        rounded_box(
            (0.24, 0.22, 0.22),
            (0.11, 0.36, 0.06),
            radius=0.085,
            segs_u=10,
            segs_v=6,
            color_srgb=PALETTE_SRGB["onsen_basalt"],
            material_kind="stone",
        )
    )
    return asm.build()


def build_v2_woven_linen_floor_rug() -> ProceduralMesh:
    """Woven oat-linen & sage-bordered low-profile area rug (provideSurface: floor_rug)."""
    asm = MeshAssembler()
    # Outer sage-mist bound border slab (grounded y=0..0.032m)
    asm.add_part(
        rounded_box(
            (3.68, 0.032, 2.68),
            (0.0, 0.016, 0.0),
            radius=0.014,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["sage_mist"],
            material_kind="fabric",
        )
    )
    # Inner woven oat-linen center field slightly proud (y=0.006..0.038m)
    asm.add_part(
        rounded_box(
            (3.24, 0.032, 2.24),
            (0.0, 0.022, 0.0),
            radius=0.014,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["oat_linen"],
            material_kind="fabric",
        )
    )
    return asm.build()


# ============================================================================
# Pilot Venue #3B (`canal_sento` 隅田運河超大型三湯大浴場) — 8 Bespoke Builders
# ============================================================================


def build_sento_grand_hinoki_bath_xl() -> ProceduralMesh:
    """XL 10x6m grand Hinoki milky-mineral bath with Izu stone apron, stepped corner entry, inner benches, underwater glow & spout monolith."""
    asm = MeshAssembler()
    # 1. Grounded Izu volcanic blue-grey stone wet-overflow apron plinth
    asm.add_part(
        rounded_box(
            (9.48, 0.16, 5.48),
            (0.0, 0.08, 0.0),
            radius=0.058,
            segs_u=28,
            segs_v=9,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
            roughness=0.56,
        )
    )
    # 2. Thick beveled golden Hinoki outer timber basin shell (coping top at y = 0.74m)
    asm.add_part(
        hollow_rect_basin(
            outer_xz=(8.96, 4.96),
            wall_thick=0.46,
            height=0.66,
            cavity_floor_y=0.14,
            center_xyz=(0.0, 0.08, 0.0),
            corner_radius=0.30,
            radial_segs=42,
            bevel=0.048,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
            material_kind="wood",
            roughness=0.46,
        )
    )
    # 3. North & South submerged Hinoki soaking benches mortised into inner walls
    for bz in (-1.68, 1.68):
        asm.add_part(
            rounded_box(
                (7.56, 0.28, 0.72),
                (0.0, 0.28, bz),
                radius=0.048,
                segs_u=18,
                segs_v=8,
                color_srgb=PALETTE_SRGB["hinoki_light"],
                material_kind="wood",
            )
        )
    # 4. Wide stepped corner entry stairs at (-X, +Z) + warm underwater step glow
    asm.add_part(
        rounded_box(
            (2.16, 0.26, 0.62),
            (-2.95, 0.19, 2.50),
            radius=0.042,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    asm.add_part(
        rounded_box(
            (2.02, 0.44, 0.50),
            (-2.95, 0.30, 2.26),
            radius=0.040,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    asm.add_part(
        rounded_box(
            (1.96, 0.38, 0.56),
            (-2.95, 0.33, 1.56),
            radius=0.040,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    asm.add_part(
        rounded_box(
            (1.82, 0.08, 0.16),
            (-2.95, 0.50, 1.32),
            radius=0.025,
            segs_u=12,
            segs_v=5,
            color_srgb=PALETTE_SRGB["washi_glow"],
            material_kind="ceramic",
            roughness=0.22,
            emissive=1.0,
        )
    )
    # 5. Luminous milky-aqua (#BFE3E0) mineral water plane
    asm.add_part(
        rounded_box(
            (8.18, 0.09, 4.18),
            (0.0, 0.62, 0.0),
            radius=0.036,
            segs_u=22,
            segs_v=8,
            color_srgb=PALETTE_SRGB["milky_mineral_water"],
            material_kind="water",
            roughness=0.14,
        )
    )
    # 6. Solid corner hot-spring spout monolith (+X, -Z) capping heightY at 0.82m
    asm.add_part(
        rounded_box(
            (0.92, 0.58, 0.86),
            (3.82, 0.53, -1.86),
            radius=0.062,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["izu_boulder"],
            material_kind="stone",
            roughness=0.52,
        )
    )
    asm.add_part(
        rounded_box(
            (0.76, 0.14, 0.34),
            (3.36, 0.72, -1.74),
            radius=0.035,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_light"],
            material_kind="wood",
        )
    )
    return asm.build()


def build_sento_roten_canal_rock_bath() -> ProceduralMesh:
    """XL 8x4m canal-view Izu blue-stone outdoor rotenburo with smooth chunky volcanic boulders & mineral turquoise water."""
    asm = MeshAssembler()
    # 1. Grounded Izu slate garden apron slab
    asm.add_part(
        rounded_box(
            (7.48, 0.16, 3.64),
            (0.0, 0.08, 0.0),
            radius=0.058,
            segs_u=24,
            segs_v=8,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
            roughness=0.58,
        )
    )
    # 2. Organically sculpted volcanic rock basin shell
    asm.add_part(
        hollow_rect_basin(
            outer_xz=(7.04, 3.24),
            wall_thick=0.50,
            height=0.64,
            cavity_floor_y=0.14,
            center_xyz=(0.0, 0.08, 0.0),
            corner_radius=0.44,
            radial_segs=40,
            bevel=0.052,
            color_srgb=PALETTE_SRGB["izu_boulder"],
            material_kind="stone",
            roughness=0.54,
            organic_ripple=0.020,
        )
    )
    # 3. Smooth-beveled chunky volcanic boulder masses along rim (zero jagged spikes -> P_contour/P_hull <= 1.65)
    boulders = [
        ((1.44, 0.64, 1.06), (2.82, 0.54, -1.14), 0.22, PALETTE_SRGB["izu_boulder"]),   # top = 0.86m
        ((1.38, 0.58, 1.02), (-2.78, 0.50, -1.12), 0.21, PALETTE_SRGB["onsen_rim"]),
        ((1.88, 0.44, 0.78), (-0.30, 0.56, -1.30), 0.18, PALETTE_SRGB["izu_slate"]),
        ((1.54, 0.46, 0.82), (2.56, 0.55, 1.22), 0.19, PALETTE_SRGB["onsen_rim"]),
        ((1.84, 0.34, 0.68), (-2.08, 0.25, 1.46), 0.12, PALETTE_SRGB["travertine_stone"]),
    ]
    for b_sz, b_ctr, b_rad, b_col in boulders:
        asm.add_part(
            rounded_box(
                b_sz,
                b_ctr,
                radius=b_rad,
                segs_u=14,
                segs_v=7,
                color_srgb=b_col,
                material_kind="stone",
                roughness=0.56,
            )
        )
    # 4. Submerged stone seating steps inside cavity
    asm.add_part(
        rounded_box(
            (2.40, 0.26, 0.74),
            (-1.55, 0.28, 0.84),
            radius=0.055,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
        )
    )
    asm.add_part(
        rounded_box(
            (2.50, 0.26, 0.72),
            (0.85, 0.28, -0.84),
            radius=0.055,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
        )
    )
    # 5. Luminous mineral turquoise water plane
    asm.add_part(
        rounded_box(
            (6.20, 0.09, 2.40),
            (0.0, 0.59, 0.0),
            radius=0.038,
            segs_u=20,
            segs_v=8,
            color_srgb=PALETTE_SRGB["roten_turquoise_water"],
            material_kind="water",
            roughness=0.13,
        )
    )
    # 6. Hinoki bamboo-trough spout nestled into rear-right boulder
    asm.add_part(
        rounded_box(
            (0.68, 0.13, 0.28),
            (2.28, 0.72, -0.96),
            radius=0.038,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
            material_kind="wood",
        )
    )
    return asm.build()


def build_sento_mizuburo_cold_plunge() -> ProceduralMesh:
    """Crisp 4x4m squared granite-slate cold plunge basin with thick chamfered Hinoki rim, entry step & icy-aqua (#9AD4DF) water."""
    asm = MeshAssembler()
    # 1. Grounded squared granite-slate overflow plinth
    asm.add_part(
        rounded_box(
            (3.44, 0.16, 3.44),
            (0.0, 0.08, -0.06),
            radius=0.042,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
        )
    )
    # 2. Squared pale-granite stone basin body
    asm.add_part(
        hollow_rect_basin(
            outer_xz=(3.08, 2.92),
            wall_thick=0.34,
            height=0.74,
            cavity_floor_y=0.16,
            center_xyz=(0.0, 0.08, -0.06),
            corner_radius=0.20,
            radial_segs=28,
            bevel=0.038,
            color_srgb=PALETTE_SRGB["granite_pale"],
            material_kind="stone",
            roughness=0.48,
        )
    )
    # 3. Thick chamfered Hinoki top coping rim (top at y = 0.92m, cavity floor at y = 0.60m below water!)
    asm.add_part(
        hollow_rect_basin(
            outer_xz=(3.22, 3.06),
            wall_thick=0.42,
            height=0.36,
            cavity_floor_y=0.04,
            center_xyz=(0.0, 0.56, -0.06),
            corner_radius=0.22,
            radial_segs=28,
            bevel=0.034,
            color_srgb=PALETTE_SRGB["hinoki_light"],
            material_kind="wood",
            roughness=0.44,
        )
    )
    # 4. Crisp icy-aqua (#9AD4DF) water surface at y = 0.80m inside the 0.92m Hinoki coping
    asm.add_part(
        rounded_box(
            (2.54, 0.12, 2.38),
            (0.0, 0.76, -0.06),
            radius=0.032,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["cold_plunge_water"],
            material_kind="water",
            roughness=0.12,
        )
    )
    # 5. Front 2-step solid Hinoki entry block at +Z
    asm.add_part(
        rounded_box(
            (1.56, 0.26, 0.56),
            (0.0, 0.13, 1.48),
            radius=0.036,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    asm.add_part(
        rounded_box(
            (1.42, 0.44, 0.40),
            (0.0, 0.24, 1.30),
            radius=0.034,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # 6. Chilled water brass/copper spout block on rear rim
    asm.add_part(
        rounded_box(
            (0.42, 0.10, 0.34),
            (0.0, 0.87, -1.32),
            radius=0.028,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["brushed_copper"],
            material_kind="metal",
            roughness=0.30,
        )
    )
    return asm.build()


def build_sento_cedar_tiered_sauna_bench() -> ProceduralMesh:
    """6x2m solid-riser two-tier warm red-cedar stadium sauna bench + integrated corner cylindrical stone stove with glowing amber stones."""
    asm = MeshAssembler()
    # 1. Continuous grounded red-cedar sauna deck plinth uniting benches & stove corner
    asm.add_part(
        rounded_box(
            (4.92, 0.14, 1.72),
            (0.0, 0.07, 0.0),
            radius=0.036,
            segs_u=18,
            segs_v=7,
            color_srgb=PALETTE_SRGB["red_cedar"],
            material_kind="wood",
        )
    )
    # 2. Lower solid-riser red-cedar stadium bench + bullnose plank (zero open-slat comb gaps!)
    asm.add_part(
        rounded_box(
            (3.56, 0.42, 0.86),
            (-0.66, 0.26, 0.38),
            radius=0.042,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["red_cedar"],
        )
    )
    asm.add_part(
        rounded_box(
            (3.64, 0.09, 0.92),
            (-0.66, 0.49, 0.40),
            radius=0.032,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # 3. Upper solid-riser red-cedar stadium bench + bullnose seat + solid backrest rail (top = 1.18m)
    asm.add_part(
        rounded_box(
            (3.56, 0.80, 0.84),
            (-0.66, 0.45, -0.38),
            radius=0.042,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["red_cedar"],
        )
    )
    asm.add_part(
        rounded_box(
            (3.64, 0.09, 0.90),
            (-0.66, 0.87, -0.36),
            radius=0.032,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    asm.add_part(
        rounded_box(
            (3.58, 0.32, 0.18),
            (-0.66, 1.02, -0.72),
            radius=0.038,
            segs_u=14,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # 4. Solid timber safety surround curb at +X corner
    asm.add_part(
        rounded_box(
            (1.24, 0.68, 1.56),
            (1.80, 0.38, 0.0),
            radius=0.045,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    # 5. Cylindrical stone sauna stove (`サウナストーブ`) + glowing warm amber peridotite stone crown
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.44,
            radius_top=0.42,
            height=0.86,
            center_xyz=(1.84, 0.10, 0.0),
            bevel=0.04,
            radial_segs=18,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
            roughness=0.58,
        )
    )
    asm.add_part(
        rounded_box(
            (0.68, 0.22, 0.68),
            (1.84, 0.98, 0.0),
            radius=0.095,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["sauna_ember"],
            material_kind="stone",
            roughness=0.35,
            emissive=1.0,
        )
    )
    return asm.build()


def build_sento_washing_station_row() -> ProceduralMesh:
    """6x2m 3-bay Japanese sento karan seated washing station row (provideSurface: counter_top, heightY=0.78m)."""
    asm = MeshAssembler()
    # 1. Grounded continuous non-slip Izu stone base apron uniting partition + stools
    asm.add_part(
        rounded_box(
            (4.92, 0.14, 1.48),
            (0.0, 0.07, 0.02),
            radius=0.036,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
        )
    )
    # 2. Full-width solid stone utility partition wall (top at y = 1.32m -> cohesive anti-comb silhouette!)
    asm.add_part(
        rounded_box(
            (4.92, 1.32, 0.34),
            (0.0, 0.66, -0.52),
            radius=0.042,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["izu_boulder"],
            material_kind="stone",
            roughness=0.50,
        )
    )
    # 3. Solid lower plumbing backing block
    asm.add_part(
        rounded_box(
            (4.84, 0.72, 0.68),
            (0.0, 0.40, -0.22),
            radius=0.038,
            segs_u=14,
            segs_v=7,
            color_srgb=PALETTE_SRGB["izu_slate"],
            material_kind="stone",
        )
    )
    # 4. Continuous honed travertine shelf counter (top at y = 0.78m matching provideSurface)
    asm.add_part(
        rounded_box(
            (4.96, 0.10, 0.88),
            (0.0, 0.73, -0.14),
            radius=0.034,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["travertine_stone"],
            material_kind="stone",
            roughness=0.38,
        )
    )
    # 5. Three thick rounded mirror panels, brass mixer taps, and tucked solid Hinoki wash stools
    for cx in (-1.55, 0.0, 1.55):
        asm.add_part(
            rounded_box(
                (0.92, 0.44, 0.10),
                (cx, 1.04, -0.34),
                radius=0.032,
                segs_u=12,
                segs_v=6,
                color_srgb=PALETTE_SRGB["mirror_mist"],
                material_kind="ceramic",
                roughness=0.14,
            )
        )
        asm.add_part(
            rounded_box(
                (0.32, 0.12, 0.24),
                (cx, 0.62, -0.28),
                radius=0.028,
                segs_u=10,
                segs_v=5,
                color_srgb=PALETTE_SRGB["warm_brass"],
                material_kind="metal",
                roughness=0.28,
            )
        )
        asm.add_part(
            rounded_box(
                (0.62, 0.30, 0.48),
                (cx, 0.24, 0.38),
                radius=0.045,
                segs_u=12,
                segs_v=6,
                color_srgb=PALETTE_SRGB["hinoki_warm"],
                material_kind="wood",
            )
        )
    return asm.build()


def build_sento_bandai_milk_counter() -> ProceduralMesh:
    """4x2m Bandai reception counter paired with an illuminated cream-framed chilled milk bottle showcase (provideSurface: counter_top, heightY=0.96m)."""
    asm = MeshAssembler()
    # 1. Recessed warm walnut toe-kick plinth
    asm.add_part(
        rounded_box(
            (3.52, 0.14, 1.36),
            (0.0, 0.07, 0.0),
            radius=0.028,
            segs_u=14,
            segs_v=6,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # 2. Left warm Hinoki reception counter body with subtle fluted front relief
    def _bandai_flutes(g: np.ndarray) -> np.ndarray:
        out = g.copy()
        front = out[..., 2] > 0.48
        rib = np.cos(out[..., 0] * (2.0 * math.pi / 0.26)) * 0.014
        out[..., 2] = np.where(front, out[..., 2] + rib, out[..., 2])
        return out

    asm.add_part(
        rounded_box(
            (2.16, 0.80, 1.44),
            (-0.72, 0.50, 0.0),
            radius=0.042,
            segs_u=18,
            segs_v=8,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
            deform_fn=_bandai_flutes,
        )
    )
    # 3. Right cream-framed chilled milk showcase body
    asm.add_part(
        rounded_box(
            (1.52, 0.80, 1.44),
            (0.98, 0.50, 0.0),
            radius=0.042,
            segs_u=16,
            segs_v=7,
            color_srgb=PALETTE_SRGB["oat_porcelain"],
            material_kind="ceramic",
            roughness=0.34,
        )
    )
    # 4. Warm illuminated showcase alcove panel + 3 chunky milk bottle cluster blocks
    asm.add_part(
        rounded_box(
            (1.18, 0.54, 0.22),
            (0.98, 0.54, 0.64),
            radius=0.032,
            segs_u=12,
            segs_v=6,
            color_srgb=PALETTE_SRGB["washi_glow"],
            material_kind="ceramic",
            emissive=1.0,
        )
    )
    for bx, col in (
        (0.68, PALETTE_SRGB["milk_bottle_white"]),
        (0.98, PALETTE_SRGB["coffee_milk_amber"]),
        (1.28, PALETTE_SRGB["fruit_milk_yellow"]),
    ):
        asm.add_part(
            rounded_box(
                (0.24, 0.30, 0.18),
                (bx, 0.48, 0.68),
                radius=0.045,
                segs_u=10,
                segs_v=5,
                color_srgb=col,
                material_kind="ceramic",
                roughness=0.22,
            )
        )
    # 5. Continuous overhanging travertine countertop slab (top at y = 0.96m)
    asm.add_part(
        rounded_box(
            (3.68, 0.10, 1.56),
            (0.0, 0.91, 0.02),
            radius=0.036,
            segs_u=18,
            segs_v=8,
            color_srgb=PALETTE_SRGB["travertine_stone"],
            material_kind="stone",
            roughness=0.38,
        )
    )
    # 6. Raised Bandai wooden key-tag register podium on left corner (top at y = 1.16m)
    asm.add_part(
        rounded_box(
            (0.96, 0.22, 0.72),
            (-1.24, 1.05, -0.18),
            radius=0.035,
            segs_u=14,
            segs_v=6,
            color_srgb=PALETTE_SRGB["hinoki_light"],
            material_kind="wood",
        )
    )
    return asm.build()


def build_sento_hinoki_oke_stool_set() -> ProceduralMesh:
    """Compact 1x1m copper-hooped Hinoki wash bucket (oke) & rounded bath stool on a cohesive wet-mat base."""
    asm = MeshAssembler()
    # 1. Thin beveled non-slip wet-mat base uniting stool and bucket (100% connected)
    asm.add_part(
        rounded_box(
            (0.78, 0.05, 0.68),
            (0.0, 0.025, 0.0),
            radius=0.018,
            segs_u=10,
            segs_v=5,
            color_srgb=PALETTE_SRGB["sage_mist"],
            material_kind="stone",
            roughness=0.60,
        )
    )
    # 2. Thick rounded Hinoki bath stool (`腰掛`) base & seat plank
    asm.add_part(
        rounded_box(
            (0.42, 0.25, 0.36),
            (-0.15, 0.155, 0.02),
            radius=0.042,
            segs_u=10,
            segs_v=5,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    asm.add_part(
        rounded_box(
            (0.46, 0.07, 0.38),
            (-0.15, 0.295, 0.02),
            radius=0.028,
            segs_u=10,
            segs_v=5,
            color_srgb=PALETTE_SRGB["hinoki_light"],
        )
    )
    # 3. Copper-hooped Hinoki wash bucket (`桶`) nestled beside/against stool
    asm.add_part(
        hollow_tub_shell(
            outer_radius=0.175,
            wall_thick=0.036,
            height=0.22,
            cavity_floor_y=0.05,
            center_xyz=(0.17, 0.03, -0.02),
            radial_segs=12,
            color_srgb=PALETTE_SRGB["hinoki_light"],
            material_kind="stave_wood",
        )
    )
    asm.add_part(
        chamfered_cylinder(
            radius_bottom=0.181,
            radius_top=0.181,
            height=0.042,
            center_xyz=(0.17, 0.125, -0.02),
            bevel=0.008,
            radial_segs=10,
            color_srgb=PALETTE_SRGB["brushed_copper"],
            material_kind="metal",
            roughness=0.30,
        )
    )
    return asm.build()


def build_sento_glass_milk_crate_caddy() -> ProceduralMesh:
    """Compact 1x1m vintage beveled wooden crate holding 6 rounded glass milk bottles (white, coffee-milk, fruit-milk)."""
    asm = MeshAssembler()
    # 1. Vintage beveled wooden crate outer shell & recessed bottle bed
    asm.add_part(
        rounded_box(
            (0.70, 0.22, 0.52),
            (0.0, 0.11, 0.0),
            radius=0.032,
            segs_u=12,
            segs_v=5,
            color_srgb=PALETTE_SRGB["hinoki_warm"],
        )
    )
    asm.add_part(
        rounded_box(
            (0.60, 0.08, 0.42),
            (0.0, 0.19, 0.0),
            radius=0.022,
            segs_u=10,
            segs_v=5,
            color_srgb=PALETTE_SRGB["walnut_warm"],
        )
    )
    # 2. Six rounded glass milk bottles (3x2 grid) fused cleanly into crate bed
    bottle_profile = [
        (0.0, 0.14),
        (0.074, 0.14),
        (0.078, 0.27),
        (0.048, 0.33),
        (0.052, 0.39),
        (0.0, 0.39),
    ]
    flavors = [
        (-0.18, -0.10, PALETTE_SRGB["milk_bottle_white"], PALETTE_SRGB["sage_mist"]),
        (0.00, -0.10, PALETTE_SRGB["coffee_milk_amber"], PALETTE_SRGB["walnut_warm"]),
        (0.18, -0.10, PALETTE_SRGB["fruit_milk_yellow"], PALETTE_SRGB["fruit_milk_yellow"]),
        (-0.18, 0.10, PALETTE_SRGB["milk_bottle_white"], PALETTE_SRGB["sage_mist"]),
        (0.00, 0.10, PALETTE_SRGB["coffee_milk_amber"], PALETTE_SRGB["walnut_warm"]),
        (0.18, 0.10, PALETTE_SRGB["fruit_milk_yellow"], PALETTE_SRGB["fruit_milk_yellow"]),
    ]
    for bx, bz, body_col, cap_col in flavors:
        btl = lathed_revolve(
            profile_ry=bottle_profile,
            center_xyz=(bx, 0.0, bz),
            radial_segs=8,
            color_srgb=body_col,
            material_kind="ceramic",
            roughness=0.18,
        )
        # Tint pastel/amber foil cap on neck top vertices
        cap_mask = btl.verts[:, 1] >= 0.345
        if np.any(cap_mask):
            btl.valbedo[cap_mask] = np.asarray(cap_col, dtype=np.float64)
        asm.add_part(btl)
    return asm.build()


BUILDER_REGISTRY: Dict[str, Callable[[], ProceduralMesh]] = {
    "v2_treatment_bed_hinoki": build_v2_treatment_bed_hinoki,
    "f003_hinoki_cold_plunge_barrel": build_f003_hinoki_cold_plunge_barrel,
    "v2_onsen_stone_bath": build_v2_onsen_stone_bath,
    "v2_tea_bar_counter": build_v2_tea_bar_counter,
    "v2_apothecary_shop_shelf": build_v2_apothecary_shop_shelf,
    "v2_ginza_study_desk": build_v2_ginza_study_desk,
    "v2_loft_platform_sleep_bed": build_v2_loft_platform_sleep_bed,
    "f095_chesterfield_tufted_sofa_3seat": build_f095_chesterfield_tufted_sofa_3seat,
    "f107_cashmere_throw_lounge_daybed": build_f107_cashmere_throw_lounge_daybed,
    "f054_hinoki_cypress_steam_bench": build_f054_hinoki_cypress_steam_bench,
    "v2_chabudai_low_tea_table": build_v2_chabudai_low_tea_table,
    "f243_cantilevered_arc_floor_lamp": build_f243_cantilevered_arc_floor_lamp,
    "v2_washi_andon_table_lamp": build_v2_washi_andon_table_lamp,
    "v2_ceramic_aroma_diffuser": build_v2_ceramic_aroma_diffuser,
    "v2_hinoki_towel_tray": build_v2_hinoki_towel_tray,
    "v2_ikebana_moss_planter": build_v2_ikebana_moss_planter,
    "v2_woven_linen_floor_rug": build_v2_woven_linen_floor_rug,
    "sento_grand_hinoki_bath_xl": build_sento_grand_hinoki_bath_xl,
    "sento_roten_canal_rock_bath": build_sento_roten_canal_rock_bath,
    "sento_mizuburo_cold_plunge": build_sento_mizuburo_cold_plunge,
    "sento_cedar_tiered_sauna_bench": build_sento_cedar_tiered_sauna_bench,
    "sento_washing_station_row": build_sento_washing_station_row,
    "sento_bandai_milk_counter": build_sento_bandai_milk_counter,
    "sento_hinoki_oke_stool_set": build_sento_hinoki_oke_stool_set,
    "sento_glass_milk_crate_caddy": build_sento_glass_milk_crate_caddy,
}
