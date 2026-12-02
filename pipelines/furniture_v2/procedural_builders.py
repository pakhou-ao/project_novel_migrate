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




# =============================================================================
# Venue A: roppongi_pool_club (7 bespoke Bright-Glass aquatic & terrace props)
# =============================================================================

def build_pool_infinity_lap_xl() -> ProceduralMesh:
    """12x6m XL rooftop infinity lap pool with travertine coping, stepped entry, and turquoise-aqua water."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((11.76, 0.28, 5.76), (0.0, 0.14, 0.0), radius=0.06, segs_u=24, segs_v=9, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    for cz in (-2.48, 2.48):
        asm.add_part(rounded_box((11.68, 0.50, 0.72), (0.0, 0.47, cz), radius=0.05, segs_u=16, segs_v=6, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    for cx in (-5.48, 5.48):
        asm.add_part(rounded_box((0.72, 0.50, 4.40), (cx, 0.47, 0.0), radius=0.05, segs_u=12, segs_v=6, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    asm.add_part(rounded_box((10.42, 0.38, 4.42), (0.0, 0.45, 0.0), radius=0.03, segs_u=24, segs_v=9, color_srgb=PALETTE_SRGB["turquoise_aqua"], material_kind="water", roughness=0.14))
    asm.add_part(rounded_box((1.10, 0.30, 3.20), (-4.65, 0.40, 0.0), radius=0.04, segs_u=12, segs_v=6, color_srgb=PALETTE_SRGB["oat_porcelain"], material_kind="stone"))
    asm.add_part(rounded_box((1.25, 0.14, 3.80), (4.75, 0.71, 0.0), radius=0.035, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["teak_warm"]))
    return asm.build()


def build_pool_hydro_spa_basin() -> ProceduralMesh:
    """6x4m XL hydro-jet spa basin with travertine coping, brass jet control, and aqua water."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((5.76, 0.30, 3.76), (0.0, 0.15, 0.0), radius=0.06, segs_u=24, segs_v=9, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    for cz in (-1.56, 1.56):
        asm.add_part(rounded_box((5.68, 0.54, 0.62), (0.0, 0.51, cz), radius=0.05, segs_u=14, segs_v=6, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    for cx in (-2.56, 2.56):
        asm.add_part(rounded_box((0.62, 0.54, 2.60), (cx, 0.51, 0.0), radius=0.05, segs_u=12, segs_v=6, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    asm.add_part(rounded_box((4.60, 0.42, 2.60), (0.0, 0.48, 0.0), radius=0.03, segs_u=22, segs_v=8, color_srgb=PALETTE_SRGB["calm_aqua_water"], material_kind="water", roughness=0.14))
    asm.add_part(chamfered_cylinder(radius_bottom=0.22, radius_top=0.18, height=0.24, center_xyz=(2.56, 0.72, 0.0), bevel=0.03, radial_segs=14, color_srgb=PALETTE_SRGB["warm_brass"], material_kind="metal"))
    return asm.build()


def build_pool_sunken_wet_bar() -> ProceduralMesh:
    """6x2m immovable sunken swim-up wet bar with travertine counter and teak stools."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((5.60, 0.90, 1.72), (0.0, 0.45, 0.0), radius=0.05, segs_u=14, segs_v=6, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    asm.add_part(rounded_box((5.84, 0.16, 1.92), (0.0, 0.96, 0.0), radius=0.04, segs_u=14, segs_v=6, color_srgb=PALETTE_SRGB["oat_porcelain"], material_kind="stone"))
    for sx in (-1.65, 1.65):
        asm.add_part(chamfered_cylinder(radius_bottom=0.34, radius_top=0.32, height=0.66, center_xyz=(sx, 0.0, 0.78), bevel=0.035, radial_segs=14, color_srgb=PALETTE_SRGB["teak_warm"]))
        asm.add_part(chamfered_cylinder(radius_bottom=0.36, radius_top=0.34, height=0.14, center_xyz=(sx, 0.62, 0.78), bevel=0.03, radial_segs=14, color_srgb=PALETTE_SRGB["cream_cushion"], material_kind="fabric"))
    return asm.build()


def build_pool_teak_cabana_daybed() -> ProceduralMesh:
    """4x2m teak cabana daybed with oat-linen mattress and bolster cushions."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((3.72, 0.34, 1.82), (0.0, 0.17, 0.0), radius=0.045, segs_u=22, segs_v=8, color_srgb=PALETTE_SRGB["teak_warm"]))
    asm.add_part(rounded_box((3.48, 0.28, 1.64), (0.0, 0.44, 0.0), radius=0.055, segs_u=22, segs_v=8, color_srgb=PALETTE_SRGB["oat_linen"], material_kind="fabric"))
    asm.add_part(rounded_box((3.64, 0.56, 0.28), (0.0, 0.54, -0.76), radius=0.04, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["teak_warm"]))
    for bx in (-0.95, 0.95):
        asm.add_part(rounded_box((1.15, 0.24, 0.36), (bx, 0.66, -0.48), radius=0.06, segs_u=10, segs_v=5, color_srgb=PALETTE_SRGB["sage_mist"], material_kind="fabric"))
    return asm.build()


def build_pool_towel_valet_locker() -> ProceduralMesh:
    """4x2m travertine & teak towel valet locker with rolled cream towels."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((3.64, 1.04, 1.48), (0.0, 0.52, 0.0), radius=0.045, segs_u=14, segs_v=6, color_srgb=PALETTE_SRGB["teak_warm"]))
    asm.add_part(rounded_box((3.76, 0.10, 1.58), (0.0, 1.05, 0.0), radius=0.03, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    asm.add_part(rounded_box((3.52, 0.64, 0.54), (0.0, 1.40, -0.44), radius=0.04, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["natural_oak"]))
    for tx in (-1.0, 0.0, 1.0):
        asm.add_part(chamfered_cylinder(radius_bottom=0.22, radius_top=0.22, height=0.28, center_xyz=(tx, 1.08, 0.25), bevel=0.04, radial_segs=12, color_srgb=PALETTE_SRGB["cream_cushion"], material_kind="fabric"))
    return asm.build()


def build_pool_citrus_pitcher_tray() -> ProceduralMesh:
    """1x1m stackable teak tray with frosted glass citrus pitcher & two tumblers."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((0.56, 0.06, 0.42), (0.0, 0.03, 0.0), radius=0.02, segs_u=10, segs_v=4, color_srgb=PALETTE_SRGB["teak_warm"]))
    asm.add_part(chamfered_cylinder(radius_bottom=0.11, radius_top=0.09, height=0.28, center_xyz=(-0.10, 0.05, 0.0), bevel=0.02, radial_segs=10, color_srgb=PALETTE_SRGB["turquoise_aqua"], material_kind="ceramic", roughness=0.18))
    for gx, gz in ((0.14, -0.08), (0.14, 0.09)):
        asm.add_part(chamfered_cylinder(radius_bottom=0.055, radius_top=0.06, height=0.14, center_xyz=(gx, 0.05, gz), bevel=0.012, radial_segs=10, color_srgb=PALETTE_SRGB["oat_porcelain"], material_kind="ceramic"))
    return asm.build()


def build_pool_terrace_lantern_bollard() -> ProceduralMesh:
    """1x1m travertine & brass terrace bollard lantern with warm emissive washi core."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((0.46, 0.18, 0.46), (0.0, 0.09, 0.0), radius=0.03, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    asm.add_part(chamfered_cylinder(radius_bottom=0.17, radius_top=0.17, height=0.48, center_xyz=(0.0, 0.16, 0.0), bevel=0.025, radial_segs=14, color_srgb=PALETTE_SRGB["washi_glow"], material_kind="ceramic", emissive=1.0))
    asm.add_part(rounded_box((0.44, 0.12, 0.44), (0.0, 0.66, 0.0), radius=0.03, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["warm_brass"], material_kind="metal"))
    return asm.build()


# =============================================================================
# Venue B: shibuya_gym (7 bespoke Bright-Glass athletic & recovery props)
# =============================================================================

def build_gym_olympic_power_rack() -> ProceduralMesh:
    """4x4m immovable Olympic power rack on solid oak/sage platform (anti-comb safe)."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((3.76, 0.16, 3.76), (0.0, 0.08, 0.0), radius=0.04, segs_u=14, segs_v=6, color_srgb=PALETTE_SRGB["sage_rubber"], material_kind="stone"))
    asm.add_part(rounded_box((2.40, 0.06, 3.40), (0.0, 0.17, 0.0), radius=0.02, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["natural_oak"]))
    asm.add_part(rounded_box((3.10, 2.28, 0.42), (0.0, 1.28, -1.25), radius=0.05, segs_u=14, segs_v=6, color_srgb=PALETTE_SRGB["brushed_steel"], material_kind="metal"))
    for sx in (-1.36, 1.36):
        asm.add_part(rounded_box((0.46, 2.34, 2.20), (sx, 1.31, -0.30), radius=0.05, segs_u=12, segs_v=6, color_srgb=PALETTE_SRGB["brushed_steel"], material_kind="metal"))
    asm.add_part(rounded_box((3.22, 0.34, 2.30), (0.0, 2.34, -0.30), radius=0.05, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["warm_brass"], material_kind="metal"))
    asm.add_part(rounded_box((3.40, 0.18, 0.22), (0.0, 1.32, 0.45), radius=0.04, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["warm_brass"], material_kind="metal"))
    for px in (-1.58, 1.58):
        asm.add_part(chamfered_cylinder(radius_bottom=0.38, radius_top=0.38, height=0.28, center_xyz=(px, 1.18, 0.45), bevel=0.04, radial_segs=14, color_srgb=PALETTE_SRGB["sage_mist"], material_kind="stone"))
    return asm.build()


def build_gym_turf_sled_lane() -> ProceduralMesh:
    """6x2m immovable sage-rubber turf sled lane with oak perimeter curb & weighted sled."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((5.76, 0.04, 1.84), (0.0, 0.02, 0.0), radius=0.015, segs_u=24, segs_v=9, color_srgb=PALETTE_SRGB["natural_oak"]))
    asm.add_part(rounded_box((5.40, 0.038, 1.54), (0.0, 0.029, 0.0), radius=0.014, segs_u=24, segs_v=9, color_srgb=PALETTE_SRGB["sage_rubber"], material_kind="fabric"))
    asm.add_part(rounded_box((0.95, 0.24, 0.86), (-1.90, 0.16, 0.0), radius=0.04, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["brushed_steel"], material_kind="metal"))
    asm.add_part(rounded_box((0.24, 0.42, 0.72), (-2.15, 0.36, 0.0), radius=0.035, segs_u=10, segs_v=5, color_srgb=PALETTE_SRGB["warm_brass"], material_kind="metal"))
    return asm.build()


def build_gym_protein_shake_counter() -> ProceduralMesh:
    """4x2m natural oak & travertine protein shake bar counter."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((3.64, 0.90, 1.52), (0.0, 0.45, 0.0), radius=0.045, segs_u=24, segs_v=9, color_srgb=PALETTE_SRGB["natural_oak"]))
    asm.add_part(rounded_box((3.82, 0.14, 1.68), (0.0, 0.95, 0.0), radius=0.035, segs_u=22, segs_v=8, color_srgb=PALETTE_SRGB["travertine_stone"], material_kind="stone"))
    asm.add_part(rounded_box((0.54, 0.34, 0.48), (-1.20, 1.18, -0.25), radius=0.035, segs_u=10, segs_v=5, color_srgb=PALETTE_SRGB["brushed_steel"], material_kind="metal"))
    return asm.build()


def build_gym_dumbbell_mirror_rack() -> ProceduralMesh:
    """4x2m oak & steel dumbbell mirror rack with tiered shelf."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((3.68, 0.98, 1.44), (0.0, 0.49, 0.0), radius=0.045, segs_u=24, segs_v=9, color_srgb=PALETTE_SRGB["natural_oak"]))
    asm.add_part(rounded_box((3.76, 0.10, 1.52), (0.0, 1.01, 0.0), radius=0.03, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["brushed_steel"], material_kind="metal"))
    asm.add_part(rounded_box((3.56, 1.04, 0.24), (0.0, 1.50, -0.56), radius=0.04, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["oat_porcelain"], material_kind="ceramic"))
    for dx in (-1.1, 0.0, 1.1):
        asm.add_part(rounded_box((0.58, 0.18, 0.24), (dx, 1.12, 0.34), radius=0.04, segs_u=10, segs_v=5, color_srgb=PALETTE_SRGB["warm_brass"], material_kind="metal"))
    return asm.build()


def build_gym_recovery_cryo_pod() -> ProceduralMesh:
    """2x2m brushed-steel & aqua-lit recovery cryo pod."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((1.76, 0.22, 1.76), (0.0, 0.11, 0.0), radius=0.05, segs_u=14, segs_v=6, color_srgb=PALETTE_SRGB["sage_rubber"], material_kind="stone"))
    asm.add_part(hollow_tub_shell(outer_radius=0.78, wall_thick=0.16, height=0.98, cavity_floor_y=0.22, center_xyz=(0.0, 0.18, 0.0), radial_segs=24, color_srgb=PALETTE_SRGB["brushed_steel"], material_kind="metal"))
    asm.add_part(chamfered_cylinder(radius_bottom=0.60, radius_top=0.60, height=0.72, center_xyz=(0.0, 0.20, 0.0), bevel=0.02, radial_segs=20, color_srgb=PALETTE_SRGB["calm_aqua_water"], material_kind="ceramic", emissive=1.0))
    return asm.build()


def build_gym_adjustable_bench() -> ProceduralMesh:
    """2x2m oak & sage-padded adjustable weight bench."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((1.68, 0.28, 1.12), (0.0, 0.14, 0.0), radius=0.04, segs_u=22, segs_v=8, color_srgb=PALETTE_SRGB["brushed_steel"], material_kind="metal"))
    asm.add_part(rounded_box((1.62, 0.26, 0.86), (0.0, 0.39, 0.0), radius=0.055, segs_u=22, segs_v=8, color_srgb=PALETTE_SRGB["sage_mist"], material_kind="fabric"))
    asm.add_part(rounded_box((0.52, 0.34, 0.82), (-0.52, 0.62, 0.0), radius=0.05, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["natural_oak"]))
    return asm.build()


def build_gym_kettlebell_chalk_stand() -> ProceduralMesh:
    """1x1m stackable oak chalk bowl & warm-brass kettlebell stand."""
    asm = MeshAssembler()
    asm.add_part(rounded_box((0.56, 0.14, 0.56), (0.0, 0.07, 0.0), radius=0.03, segs_u=12, segs_v=5, color_srgb=PALETTE_SRGB["natural_oak"]))
    asm.add_part(chamfered_cylinder(radius_bottom=0.14, radius_top=0.11, height=0.24, center_xyz=(-0.10, 0.12, 0.0), bevel=0.035, radial_segs=14, color_srgb=PALETTE_SRGB["warm_brass"], material_kind="metal"))
    asm.add_part(chamfered_cylinder(radius_bottom=0.10, radius_top=0.13, height=0.16, center_xyz=(0.14, 0.12, 0.05), bevel=0.025, radial_segs=14, color_srgb=PALETTE_SRGB["oat_porcelain"], material_kind="ceramic"))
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
    "pool_infinity_lap_xl": build_pool_infinity_lap_xl,
    "pool_hydro_spa_basin": build_pool_hydro_spa_basin,
    "pool_sunken_wet_bar": build_pool_sunken_wet_bar,
    "pool_teak_cabana_daybed": build_pool_teak_cabana_daybed,
    "pool_towel_valet_locker": build_pool_towel_valet_locker,
    "pool_citrus_pitcher_tray": build_pool_citrus_pitcher_tray,
    "pool_terrace_lantern_bollard": build_pool_terrace_lantern_bollard,
    "gym_olympic_power_rack": build_gym_olympic_power_rack,
    "gym_turf_sled_lane": build_gym_turf_sled_lane,
    "gym_protein_shake_counter": build_gym_protein_shake_counter,
    "gym_dumbbell_mirror_rack": build_gym_dumbbell_mirror_rack,
    "gym_recovery_cryo_pod": build_gym_recovery_cryo_pod,
    "gym_adjustable_bench": build_gym_adjustable_bench,
    "gym_kettlebell_chalk_stand": build_gym_kettlebell_chalk_stand,
}
