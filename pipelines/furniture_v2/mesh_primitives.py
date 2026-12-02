"""100% Clean-Slate Procedural 3D Mesh Toolkit for Project Nagi Furniture v2.

Pure Python + numpy + scipy implementation (zero legacy reuse):
- Smooth C^1 beveled/filleted primitives: rounded superellipsoid boxes, rectangular coping basins,
  lathed profiles, chamfered cylinders/barrels, swept 3D tubes, tufted cushions, and draped cloth runners.
- Bright-Glass procedural material variation (hinoki, red cedar, oak, walnut, oat linen, travertine,
  Izu slate, celadon stoneware, brushed copper, milky mineral & cold plunge aqua, warm glowing washi).
- Anti-laziness topology auditor: enforces triangle floor/ceiling (180-600 small, 600-2200 large,
  1200-3400 xl_architectural), y=0 floor grounding, C^1 normal smoothness, and zero floating sub-parts.
- Voxel-clustered shadow proxy hull decimator (proxyVerts, proxyIndices, proxyTriCount).
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Any, Callable, Dict, List, Sequence, Tuple
import math
import numpy as np
from scipy.spatial import cKDTree


SMALL_TRI_RANGE: Tuple[int, int] = (180, 600)
LARGE_TRI_RANGE: Tuple[int, int] = (600, 2200)
XL_TRI_RANGE: Tuple[int, int] = (1200, 3400)


# Bright-Glass sRGB base palette (aligned with docs/UI_STANDARD.md: warm natural materials, zero SaaS blue / dark obsidian)
PALETTE_SRGB: Dict[str, Tuple[float, float, float]] = {
    "hinoki_light": (0.895, 0.805, 0.665),
    "hinoki_warm": (0.855, 0.748, 0.595),
    "red_cedar": (0.812, 0.618, 0.452),
    "natural_oak": (0.835, 0.730, 0.585),
    "walnut_warm": (0.635, 0.495, 0.380),
    "oat_linen": (0.928, 0.904, 0.858),
    "cream_cushion": (0.952, 0.932, 0.892),
    "cashmere_sand": (0.865, 0.820, 0.756),
    "cognac_tan": (0.755, 0.575, 0.432),
    "sage_mist": (0.745, 0.812, 0.765),
    "moss_green": (0.505, 0.635, 0.490),
    "celadon_glaze": (0.765, 0.832, 0.798),
    "travertine_stone": (0.882, 0.852, 0.802),
    "onsen_basalt": (0.575, 0.615, 0.638),
    "onsen_rim": (0.675, 0.710, 0.725),
    "izu_slate": (0.568, 0.638, 0.662),
    "izu_boulder": (0.638, 0.692, 0.712),
    "granite_pale": (0.768, 0.792, 0.805),
    "calm_aqua_water": (0.675, 0.858, 0.875),
    "milky_mineral_water": (0.749, 0.890, 0.878),  # #BFE3E0 luminous milky aqua
    "cold_plunge_water": (0.604, 0.831, 0.875),    # #9AD4DF cool icy plunge aqua
    "roten_turquoise_water": (0.645, 0.868, 0.862),
    "brushed_copper": (0.815, 0.595, 0.435),
    "warm_brass": (0.855, 0.728, 0.495),
    "washi_glow": (0.992, 0.945, 0.825),
    "sauna_ember": (0.992, 0.755, 0.435),
    "oat_porcelain": (0.945, 0.926, 0.898),
    "mirror_mist": (0.858, 0.914, 0.935),
    "milk_bottle_white": (0.972, 0.962, 0.938),
    "coffee_milk_amber": (0.815, 0.635, 0.445),
    "fruit_milk_yellow": (0.975, 0.898, 0.615),
}


@dataclass
class ProceduralMesh:
    verts: np.ndarray        # (V, 3) float64
    faces: np.ndarray        # (F, 3) int32
    vnormals: np.ndarray     # (V, 3) float64 unit vectors
    valbedo: np.ndarray      # (V, 3) float64 sRGB [0..1]
    vemissive: np.ndarray    # (V,) float64 [0..1]
    vroughness: np.ndarray   # (V,) float64 [0..1]
    subpart_ids: np.ndarray  # (F,) int32

    @property
    def vert_count(self) -> int:
        return int(self.verts.shape[0])

    @property
    def tri_count(self) -> int:
        return int(self.faces.shape[0])

    def bounds(self) -> Tuple[np.ndarray, np.ndarray]:
        return self.verts.min(axis=0), self.verts.max(axis=0)


@dataclass(frozen=True)
class TopologyAuditReport:
    passed: bool
    tier_class: str
    vert_count: int
    tri_count: int
    tri_min_allowed: int
    tri_max_allowed: int
    subpart_count: int
    grounded_subparts: int
    connected_subparts: int
    floating_subparts: int
    min_y: float
    max_y: float
    size_x: float
    size_z: float
    degenerate_tris: int
    normal_diversity: float
    reasons: List[str]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class MeshAssembler:
    """Combines multiple C^1 procedural sub-parts while tracking sub-part IDs for connectivity verification."""

    def __init__(self) -> None:
        self._parts: List[ProceduralMesh] = []

    def add_part(self, part: ProceduralMesh) -> int:
        pid = len(self._parts)
        tagged = ProceduralMesh(
            verts=part.verts.copy(),
            faces=part.faces.copy(),
            vnormals=part.vnormals.copy(),
            valbedo=part.valbedo.copy(),
            vemissive=part.vemissive.copy(),
            vroughness=part.vroughness.copy(),
            subpart_ids=np.full(part.faces.shape[0], pid, dtype=np.int32),
        )
        self._parts.append(tagged)
        return pid

    def build(self, ground_to_zero: bool = True) -> ProceduralMesh:
        if not self._parts:
            raise ValueError("MeshAssembler has no parts")
        verts_list = []
        faces_list = []
        nrm_list = []
        alb_list = []
        emi_list = []
        rgh_list = []
        sub_list = []
        v_offset = 0
        for p in self._parts:
            verts_list.append(p.verts)
            faces_list.append(p.faces + v_offset)
            nrm_list.append(p.vnormals)
            alb_list.append(p.valbedo)
            emi_list.append(p.vemissive)
            rgh_list.append(p.vroughness)
            sub_list.append(p.subpart_ids)
            v_offset += p.verts.shape[0]

        verts = np.vstack(verts_list)
        if ground_to_zero:
            min_y = float(verts[:, 1].min())
            if abs(min_y) > 1e-6:
                verts[:, 1] -= min_y

        return ProceduralMesh(
            verts=verts,
            faces=np.vstack(faces_list).astype(np.int32),
            vnormals=np.vstack(nrm_list),
            valbedo=np.clip(np.vstack(alb_list), 0.0, 1.0),
            vemissive=np.clip(np.concatenate(emi_list), 0.0, 1.0),
            vroughness=np.clip(np.concatenate(rgh_list), 0.0, 1.0),
            subpart_ids=np.concatenate(sub_list).astype(np.int32),
        )


def compute_smooth_vertex_normals(verts: np.ndarray, faces: np.ndarray) -> np.ndarray:
    """Computes area-weighted smooth C^1 vertex normals from triangle connectivity."""
    v0 = verts[faces[:, 0]]
    v1 = verts[faces[:, 1]]
    v2 = verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    vn = np.zeros_like(verts, dtype=np.float64)
    np.add.at(vn, faces[:, 0], fn)
    np.add.at(vn, faces[:, 1], fn)
    np.add.at(vn, faces[:, 2], fn)
    lengths = np.linalg.norm(vn, axis=1, keepdims=True)
    safe = np.where(lengths > 1e-12, lengths, 1.0)
    vn = np.where(lengths > 1e-12, vn / safe, np.array([0.0, 1.0, 0.0]))
    return vn


def apply_material_variation(
    verts: np.ndarray,
    base_srgb: Sequence[float],
    material_kind: str = "wood",
    roughness: float = 0.55,
    emissive: float = 0.0,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Computes procedural sRGB albedo micro-texture, emissive, and roughness per vertex."""
    base = np.asarray(base_srgb, dtype=np.float64).reshape(1, 3)
    x = verts[:, 0]
    y = verts[:, 1]
    z = verts[:, 2]

    if material_kind == "wood":
        grain = np.sin(x * 26.0 + np.sin(z * 7.0) * 1.4) * 0.024 + np.sin(y * 19.0 + z * 13.0) * 0.014
        mod = 1.0 + grain[:, None]
    elif material_kind == "stave_wood":
        ang = np.arctan2(z, x)
        stave = np.cos(ang * 18.0) * 0.028 + np.sin(y * 22.0) * 0.012
        mod = 1.0 + stave[:, None]
    elif material_kind == "fabric":
        weave = (np.sin(x * 48.0) * np.cos(z * 48.0)) * 0.018 + np.sin((x + y + z) * 11.0) * 0.012
        mod = 1.0 + weave[:, None]
    elif material_kind == "stone":
        fleck = np.sin(x * 31.7 + y * 23.3 + z * 29.1) * 0.025 + np.cos(x * 13.0 - z * 17.0) * 0.015
        mod = 1.0 + fleck[:, None]
    elif material_kind == "ceramic":
        glaze = 0.985 + 0.030 * np.clip(y * 1.4, 0.0, 1.0)
        mod = glaze[:, None]
    elif material_kind == "metal":
        sheen = 1.0 + np.sin((x + z) * 18.0 + y * 9.0)[:, None] * 0.022
        mod = sheen
    elif material_kind == "water":
        ripple = 1.0 + (np.sin(x * 14.0) * np.cos(z * 14.0))[:, None] * 0.022
        mod = ripple
    else:
        mod = np.ones((verts.shape[0], 1), dtype=np.float64)

    # Subtle vertical warm tonal lift so tops read crisp under Bright-Glass lighting
    v_lift = (0.992 + 0.042 * np.clip(y / 1.4, 0.0, 1.0))[:, None]
    albedo = np.clip(base * mod * v_lift, 0.04, 0.995)
    emi = np.full(verts.shape[0], float(emissive), dtype=np.float64)
    rgh = np.full(verts.shape[0], float(roughness), dtype=np.float64)
    return albedo, emi, rgh


def _weld_and_orient_closed_grid(
    grid: np.ndarray,
    wrap_u: bool,
    center_hint: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Converts a (Nu, Nv, 3) surface grid into outward-oriented triangles with smooth normals."""
    nu, nv, _ = grid.shape
    verts = grid.reshape(-1, 3)
    faces: List[Tuple[int, int, int]] = []
    u_lim = nu if wrap_u else nu - 1

    for i in range(u_lim):
        i_next = (i + 1) % nu
        for j in range(nv - 1):
            a = i * nv + j
            b = i_next * nv + j
            c = i_next * nv + (j + 1)
            d = i * nv + (j + 1)
            faces.append((a, b, c))
            faces.append((a, c, d))

    f_arr = np.asarray(faces, dtype=np.int32)
    v0 = verts[f_arr[:, 0]]
    v1 = verts[f_arr[:, 1]]
    v2 = verts[f_arr[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    areas2 = np.linalg.norm(fn, axis=1)
    keep = areas2 > 1e-10
    f_arr = f_arr[keep]

    # Weld near-coincident pole/seam vertices so normals across seams and poles are C^1 continuous
    tree = cKDTree(verts)
    groups = tree.query_ball_tree(tree, r=1e-6)
    remap = np.arange(verts.shape[0], dtype=np.int32)
    for idx, nbrs in enumerate(groups):
        m = min(nbrs)
        if m < remap[idx]:
            remap[idx] = m
    unique_ids, inv = np.unique(remap, return_inverse=True)
    w_verts = verts[unique_ids]
    w_faces = inv[f_arr].astype(np.int32)

    non_deg = (
        (w_faces[:, 0] != w_faces[:, 1])
        & (w_faces[:, 1] != w_faces[:, 2])
        & (w_faces[:, 2] != w_faces[:, 0])
    )
    w_faces = w_faces[non_deg]

    centroids = (w_verts[w_faces[:, 0]] + w_verts[w_faces[:, 1]] + w_verts[w_faces[:, 2]]) / 3.0
    tri_n = np.cross(
        w_verts[w_faces[:, 1]] - w_verts[w_faces[:, 0]],
        w_verts[w_faces[:, 2]] - w_verts[w_faces[:, 0]],
    )
    score = np.sum(np.einsum("ij,ij->i", tri_n, centroids - center_hint.reshape(1, 3)))
    if score < 0.0:
        w_faces = w_faces[:, [0, 2, 1]]

    vnormals = compute_smooth_vertex_normals(w_verts, w_faces)
    return w_verts, w_faces, vnormals


def rounded_box(
    size_xyz: Sequence[float],
    center_xyz: Sequence[float],
    radius: float = 0.045,
    segs_u: int = 16,
    segs_v: int = 9,
    color_srgb: Sequence[float] = PALETTE_SRGB["hinoki_warm"],
    material_kind: str = "wood",
    roughness: float = 0.52,
    emissive: float = 0.0,
    yaw_rad: float = 0.0,
    deform_fn: Callable[[np.ndarray], np.ndarray] | None = None,
) -> ProceduralMesh:
    """Generates a C^1 smooth filleted rounded box via split-hemisphere + corner-fillet mapping."""
    sx, sy, sz = [max(0.012, float(v)) for v in size_xyz]
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    max_r = min(hx, hy, hz) * 0.92
    r = float(np.clip(radius, min(0.004, max_r), max_r))
    ix, iy, iz = max(0.0, hx - r), max(0.0, hy - r), max(0.0, hz - r)

    u_angles = np.linspace(0.0, 2.0 * math.pi, segs_u, endpoint=False)
    v_angles = np.linspace(-0.5 * math.pi, 0.5 * math.pi, segs_v)

    cu = np.cos(u_angles)[:, None]
    su = np.sin(u_angles)[:, None]
    cv = np.cos(v_angles)[None, :]
    sv = np.sin(v_angles)[None, :]

    nx = cv * cu
    ny = np.broadcast_to(sv, nx.shape)
    nz = cv * su

    def spow(arr: np.ndarray, p: float) -> np.ndarray:
        return np.sign(arr) * (np.abs(arr) ** p)

    ux = spow(nx, 0.78)
    uy = spow(ny, 0.78)
    uz = spow(nz, 0.78)
    ulen = np.maximum(1e-9, np.sqrt(ux * ux + uy * uy + uz * uz))
    ux, uy, uz = ux / ulen, uy / ulen, uz / ulen

    px = np.tanh(ux * 6.5) * ix + ux * r
    py = np.tanh(uy * 6.5) * iy + uy * r
    pz = np.tanh(uz * 6.5) * iz + uz * r
    px *= hx / max(1e-9, float(np.abs(px).max()))
    py *= hy / max(1e-9, float(np.abs(py).max()))
    pz *= hz / max(1e-9, float(np.abs(pz).max()))

    grid = np.stack([px, py, pz], axis=-1)
    if deform_fn is not None:
        grid = deform_fn(grid)

    if abs(yaw_rad) > 1e-9:
        c, s = math.cos(yaw_rad), math.sin(yaw_rad)
        gx = grid[..., 0] * c + grid[..., 2] * s
        gz = -grid[..., 0] * s + grid[..., 2] * c
        grid = np.stack([gx, grid[..., 1], gz], axis=-1)

    center = np.asarray(center_xyz, dtype=np.float64)
    grid = grid + center.reshape(1, 1, 3)

    verts, faces, vnormals = _weld_and_orient_closed_grid(grid, wrap_u=True, center_hint=center)
    albedo, emi, rgh = apply_material_variation(verts, color_srgb, material_kind, roughness, emissive)
    return ProceduralMesh(
        verts=verts,
        faces=faces,
        vnormals=vnormals,
        valbedo=albedo,
        vemissive=emi,
        vroughness=rgh,
        subpart_ids=np.zeros(faces.shape[0], dtype=np.int32),
    )


def hollow_rect_basin(
    outer_xz: Sequence[float],
    wall_thick: float,
    height: float,
    cavity_floor_y: float,
    center_xyz: Sequence[float] = (0.0, 0.0, 0.0),
    corner_radius: float = 0.28,
    radial_segs: int = 36,
    bevel: float = 0.045,
    color_srgb: Sequence[float] = PALETTE_SRGB["hinoki_warm"],
    material_kind: str = "wood",
    roughness: float = 0.48,
    emissive: float = 0.0,
    organic_ripple: float = 0.0,
) -> ProceduralMesh:
    """Builds a watertight C^1 rounded-rectangular architectural bath/pool shell with recessed cavity.

    Base sits at center_xyz.y, coping top at center_xyz.y + height, and interior cavity floor at
    center_xyz.y + cavity_floor_y.
    """
    sx_out, sz_out = max(0.30, float(outer_xz[0])), max(0.30, float(outer_xz[1]))
    hx_out, hz_out = sx_out * 0.5, sz_out * 0.5
    wt = float(np.clip(wall_thick, 0.04, min(hx_out, hz_out) * 0.65))
    hx_in, hz_in = max(0.08, hx_out - wt), max(0.08, hz_out - wt)

    h = max(0.08, float(height))
    cf = float(np.clip(cavity_floor_y, 0.02, h - 0.03))
    b = min(float(bevel), wt * 0.38, h * 0.28)

    angles = np.linspace(0.0, 2.0 * math.pi, radial_segs, endpoint=False)
    ca = np.cos(angles)
    sa = np.sin(angles)

    def _rect_loop(hx: float, hz: float, rad: float) -> Tuple[np.ndarray, np.ndarray]:
        cr = float(np.clip(rad, 0.02, min(hx, hz) * 0.88))
        ix, iz = max(0.0, hx - cr), max(0.0, hz - cr)
        ux = np.sign(ca) * (np.abs(ca) ** 0.78)
        uz = np.sign(sa) * (np.abs(sa) ** 0.78)
        ulen = np.maximum(1e-9, np.sqrt(ux * ux + uz * uz))
        ux, uz = ux / ulen, uz / ulen
        lx = np.tanh(ux * 6.2) * ix + ux * cr
        lz = np.tanh(uz * 6.2) * iz + uz * cr
        lx *= hx / max(1e-9, float(np.abs(lx).max()))
        lz *= hz / max(1e-9, float(np.abs(lz).max()))
        if abs(organic_ripple) > 1e-6:
            wave = 1.0 + organic_ripple * (0.65 * np.sin(angles * 3.0 + 0.4) + 0.35 * np.cos(angles * 5.0 - 0.7))
            lx = lx * wave
            lz = lz * wave
        return lx, lz

    r_in_corner = max(0.03, corner_radius - wt * 0.55)
    ox_b, oz_b = _rect_loop(max(0.05, hx_out - b), max(0.05, hz_out - b), corner_radius)
    ox, oz = _rect_loop(hx_out, hz_out, corner_radius)
    ox_ti, oz_ti = _rect_loop(max(0.05, hx_out - b * 0.5), max(0.05, hz_out - b * 0.5), corner_radius)
    ix_to, iz_to = _rect_loop(hx_in + b * 0.5, hz_in + b * 0.5, r_in_corner)
    ix, iz = _rect_loop(hx_in, hz_in, r_in_corner)
    ix_b, iz_b = _rect_loop(max(0.04, hx_in - b * 0.6), max(0.04, hz_in - b * 0.6), r_in_corner)
    zeros = np.zeros_like(angles)

    # Profile stations from bottom pole -> outer wall -> coping rim -> inner cavity wall -> cavity center
    stations = [
        (zeros, zeros, 0.0),
        (ox_b, oz_b, 0.0),
        (ox, oz, b),
        (ox, oz, h * 0.52),
        (ox, oz, h - b),
        (ox_ti, oz_ti, h),
        (ix_to, iz_to, h),
        (ix, iz, h - b),
        (ix, iz, 0.5 * (h + cf)),
        (ix, iz, cf + b * 0.6),
        (ix_b, iz_b, cf),
        (zeros, zeros, cf),
    ]

    n_v = len(stations)
    grid = np.zeros((radial_segs, n_v, 3), dtype=np.float64)
    for j, (sx_arr, sz_arr, y_val) in enumerate(stations):
        grid[:, j, 0] = sx_arr
        grid[:, j, 1] = y_val
        grid[:, j, 2] = sz_arr

    center = np.asarray(center_xyz, dtype=np.float64)
    grid = grid + center.reshape(1, 1, 3)

    # Hint near bottom slab interior so closed shell normals face outward on exterior and upward on coping/cavity
    hint = center + np.array([0.0, cf * 0.45, 0.0])
    verts, faces, vnormals = _weld_and_orient_closed_grid(grid, wrap_u=True, center_hint=hint)
    albedo, emi, rgh = apply_material_variation(verts, color_srgb, material_kind, roughness, emissive)
    return ProceduralMesh(
        verts=verts,
        faces=faces,
        vnormals=vnormals,
        valbedo=albedo,
        vemissive=emi,
        vroughness=rgh,
        subpart_ids=np.zeros(faces.shape[0], dtype=np.int32),
    )


def lathed_revolve(
    profile_ry: Sequence[Tuple[float, float]],
    center_xyz: Sequence[float] = (0.0, 0.0, 0.0),
    radial_segs: int = 20,
    color_srgb: Sequence[float] = PALETTE_SRGB["hinoki_warm"],
    material_kind: str = "wood",
    roughness: float = 0.48,
    emissive: float = 0.0,
    flute_amp: float = 0.0,
    flute_freq: int = 12,
    scale_xz: Tuple[float, float] = (1.0, 1.0),
) -> ProceduralMesh:
    """Revolves a 2D (radius, y) profile around the Y-axis with smooth C^1 normals."""
    prof = np.asarray(profile_ry, dtype=np.float64)
    if prof.ndim != 2 or prof.shape[1] != 2 or prof.shape[0] < 3:
        raise ValueError("profile_ry must be a sequence of >= 3 (r, y) pairs")

    angles = np.linspace(0.0, 2.0 * math.pi, radial_segs, endpoint=False)
    ca = np.cos(angles)[:, None]
    sa = np.sin(angles)[:, None]

    r_vals = np.maximum(0.0, prof[:, 0])[None, :]
    y_vals = np.broadcast_to(prof[:, 1][None, :], (radial_segs, prof.shape[0])).copy()

    if abs(flute_amp) > 1e-6:
        flute = 1.0 + flute_amp * np.cos(angles * flute_freq)[:, None]
        pole_mask = (prof[:, 0] <= 1e-6)[None, :]
        r_mod = np.where(pole_mask, 0.0, r_vals * flute)
    else:
        r_mod = np.broadcast_to(r_vals, (radial_segs, prof.shape[0]))

    gx = r_mod * ca * float(scale_xz[0])
    gz = r_mod * sa * float(scale_xz[1])
    center = np.asarray(center_xyz, dtype=np.float64)
    grid = np.stack([gx, y_vals, gz], axis=-1) + center.reshape(1, 1, 3)

    mid_y = float(0.5 * (prof[:, 1].min() + prof[:, 1].max()))
    hint = center + np.array([0.0, mid_y, 0.0])
    verts, faces, vnormals = _weld_and_orient_closed_grid(grid, wrap_u=True, center_hint=hint)
    albedo, emi, rgh = apply_material_variation(verts, color_srgb, material_kind, roughness, emissive)
    return ProceduralMesh(
        verts=verts,
        faces=faces,
        vnormals=vnormals,
        valbedo=albedo,
        vemissive=emi,
        vroughness=rgh,
        subpart_ids=np.zeros(faces.shape[0], dtype=np.int32),
    )


def chamfered_cylinder(
    radius_bottom: float,
    radius_top: float,
    height: float,
    center_xyz: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.03,
    radial_segs: int = 20,
    color_srgb: Sequence[float] = PALETTE_SRGB["hinoki_warm"],
    material_kind: str = "wood",
    roughness: float = 0.50,
    emissive: float = 0.0,
    scale_xz: Tuple[float, float] = (1.0, 1.0),
    flute_amp: float = 0.0,
    flute_freq: int = 16,
) -> ProceduralMesh:
    """Builds a solid cylinder/frustum with C^1 multi-step bottom and top bevels around center_xyz (base at center_xyz.y)."""
    b = min(bevel, height * 0.35, min(radius_bottom, radius_top) * 0.45)
    rb_in = max(0.002, radius_bottom - b)
    rt_in = max(0.002, radius_top - b)
    profile = [
        (0.0, 0.0),
        (rb_in, 0.0),
        (rb_in + b * 0.72, b * 0.28),
        (radius_bottom, b),
        (0.5 * (radius_bottom + radius_top), height * 0.5),
        (radius_top, height - b),
        (rt_in + b * 0.72, height - b * 0.28),
        (rt_in, height),
        (0.0, height),
    ]
    return lathed_revolve(
        profile_ry=profile,
        center_xyz=center_xyz,
        radial_segs=radial_segs,
        color_srgb=color_srgb,
        material_kind=material_kind,
        roughness=roughness,
        emissive=emissive,
        flute_amp=flute_amp,
        flute_freq=flute_freq,
        scale_xz=scale_xz,
    )


def hollow_tub_shell(
    outer_radius: float,
    wall_thick: float,
    height: float,
    cavity_floor_y: float,
    center_xyz: Sequence[float] = (0.0, 0.0, 0.0),
    radial_segs: int = 24,
    scale_xz: Tuple[float, float] = (1.0, 1.0),
    color_srgb: Sequence[float] = PALETTE_SRGB["hinoki_warm"],
    material_kind: str = "stave_wood",
    roughness: float = 0.48,
) -> ProceduralMesh:
    """Builds a watertight open-top vessel/tub with C^1 rounded coping rim and recessed interior cavity."""
    r_out = float(outer_radius)
    r_in = max(0.08, r_out - float(wall_thick))
    b = min(0.035, wall_thick * 0.42)
    h = float(height)
    cf = float(np.clip(cavity_floor_y, 0.05, h - 0.08))
    profile = [
        (0.0, 0.0),
        (r_out - b, 0.0),
        (r_out, b),
        (r_out, h * 0.55),
        (r_out, h - b),
        (r_out - b * 0.45, h),
        (r_in + b * 0.45, h),
        (r_in, h - b),
        (r_in, cf + b),
        (r_in - b * 0.6, cf),
        (0.0, cf),
    ]
    return lathed_revolve(
        profile_ry=profile,
        center_xyz=center_xyz,
        radial_segs=radial_segs,
        color_srgb=color_srgb,
        material_kind=material_kind,
        roughness=roughness,
        scale_xz=scale_xz,
    )


def swept_tube(
    curve_pts: Sequence[Sequence[float]],
    radii: Sequence[float] | float,
    radial_segs: int = 12,
    color_srgb: Sequence[float] = PALETTE_SRGB["warm_brass"],
    material_kind: str = "metal",
    roughness: float = 0.34,
    emissive: float = 0.0,
) -> ProceduralMesh:
    """Sweeps a smooth circular cross-section with C^1 rounded hemispherical end-caps along a 3D curve."""
    pts = np.asarray(curve_pts, dtype=np.float64)
    n_pts = pts.shape[0]
    if n_pts < 2:
        raise ValueError("curve_pts requires at least 2 points")

    if isinstance(radii, (int, float)):
        r_arr = np.full(n_pts, float(radii), dtype=np.float64)
    else:
        r_arr = np.asarray(radii, dtype=np.float64)

    tangents = np.zeros_like(pts)
    tangents[0] = pts[1] - pts[0]
    tangents[-1] = pts[-1] - pts[-2]
    if n_pts > 2:
        tangents[1:-1] = pts[2:] - pts[:-2]
    t_len = np.maximum(1e-9, np.linalg.norm(tangents, axis=1, keepdims=True))
    tangents /= t_len

    normals = np.zeros_like(pts)
    binormals = np.zeros_like(pts)
    up_ref = np.array([0.0, 1.0, 0.0])
    if abs(float(np.dot(tangents[0], up_ref))) > 0.92:
        up_ref = np.array([1.0, 0.0, 0.0])
    n0 = np.cross(tangents[0], up_ref)
    n0 /= max(1e-9, float(np.linalg.norm(n0)))
    normals[0] = n0
    binormals[0] = np.cross(tangents[0], normals[0])

    for i in range(1, n_pts):
        prev_n = normals[i - 1]
        proj_n = prev_n - tangents[i] * float(np.dot(prev_n, tangents[i]))
        ln = float(np.linalg.norm(proj_n))
        if ln < 1e-7:
            proj_n = binormals[i - 1]
            ln = float(np.linalg.norm(proj_n))
        normals[i] = proj_n / max(1e-9, ln)
        binormals[i] = np.cross(tangents[i], normals[i])

    angles = np.linspace(0.0, 2.0 * math.pi, radial_segs, endpoint=False)
    ca = np.cos(angles)
    sa = np.sin(angles)

    rings: List[np.ndarray] = []
    rings.append(np.repeat((pts[0] - tangents[0] * (r_arr[0] * 0.45))[None, :], radial_segs, axis=0))
    rings.append(
        pts[0][None, :]
        - tangents[0][None, :] * (r_arr[0] * 0.20)
        + (ca[:, None] * normals[0][None, :] + sa[:, None] * binormals[0][None, :]) * (r_arr[0] * 0.72)
    )
    for i in range(n_pts):
        ring = pts[i][None, :] + (ca[:, None] * normals[i][None, :] + sa[:, None] * binormals[i][None, :]) * r_arr[i]
        rings.append(ring)
    rings.append(
        pts[-1][None, :]
        + tangents[-1][None, :] * (r_arr[-1] * 0.20)
        + (ca[:, None] * normals[-1][None, :] + sa[:, None] * binormals[-1][None, :]) * (r_arr[-1] * 0.72)
    )
    rings.append(np.repeat((pts[-1] + tangents[-1] * (r_arr[-1] * 0.45))[None, :], radial_segs, axis=0))

    grid = np.stack(rings, axis=1)
    verts, faces, vnormals = _weld_and_orient_closed_grid(grid, wrap_u=True, center_hint=pts.mean(axis=0))
    albedo, emi, rgh = apply_material_variation(verts, color_srgb, material_kind, roughness, emissive)
    return ProceduralMesh(
        verts=verts,
        faces=faces,
        vnormals=vnormals,
        valbedo=albedo,
        vemissive=emi,
        vroughness=rgh,
        subpart_ids=np.zeros(faces.shape[0], dtype=np.int32),
    )


def tufted_cushion(
    size_xyz: Sequence[float],
    center_xyz: Sequence[float],
    radius: float = 0.065,
    tuft_cols: int = 3,
    tuft_rows: int = 2,
    tuft_depth: float = 0.018,
    segs_u: int = 20,
    segs_v: int = 11,
    color_srgb: Sequence[float] = PALETTE_SRGB["cream_cushion"],
    yaw_rad: float = 0.0,
) -> ProceduralMesh:
    """Builds a plush C^1 rounded pillow/mattress with soft quilted tuft dimples on its top face."""
    sx, sy, sz = [float(v) for v in size_xyz]

    def _tuft_deform(local_grid: np.ndarray) -> np.ndarray:
        out = local_grid.copy()
        top_mask = out[..., 1] > (sy * 0.18)
        if tuft_depth > 0.0 and np.any(top_mask):
            nx_norm = out[..., 0] / max(1e-6, sx * 0.5)
            nz_norm = out[..., 2] / max(1e-6, sz * 0.5)
            crown = np.maximum(0.0, (1.0 - nx_norm * nx_norm) * (1.0 - nz_norm * nz_norm)) * (sy * 0.08)
            dimple = (
                np.maximum(0.0, np.cos(nx_norm * math.pi * tuft_cols) * np.cos(nz_norm * math.pi * tuft_rows)) ** 2
            ) * tuft_depth
            weight = np.clip((out[..., 1] - sy * 0.18) / max(1e-6, sy * 0.32), 0.0, 1.0)
            out[..., 1] += (crown - dimple) * weight
        return out

    return rounded_box(
        size_xyz=size_xyz,
        center_xyz=center_xyz,
        radius=radius,
        segs_u=segs_u,
        segs_v=segs_v,
        color_srgb=color_srgb,
        material_kind="fabric",
        roughness=0.78,
        yaw_rad=yaw_rad,
        deform_fn=_tuft_deform,
    )


def rotate_mesh_yaw(mesh: ProceduralMesh, yaw_deg: int) -> ProceduralMesh:
    """Rotates mesh vertices and normals around +Y matching WebglSimsBuildCanvas.tsx convention."""
    if yaw_deg % 360 == 0:
        return mesh
    rad = math.radians(float(yaw_deg))
    c, s = math.cos(rad), math.sin(rad)

    def _rot(arr: np.ndarray) -> np.ndarray:
        out = arr.copy()
        out[:, 0] = arr[:, 0] * c + arr[:, 2] * s
        out[:, 2] = -arr[:, 0] * s + arr[:, 2] * c
        return out

    return ProceduralMesh(
        verts=_rot(mesh.verts),
        faces=mesh.faces.copy(),
        vnormals=_rot(mesh.vnormals),
        valbedo=mesh.valbedo.copy(),
        vemissive=mesh.vemissive.copy(),
        vroughness=mesh.vroughness.copy(),
        subpart_ids=mesh.subpart_ids.copy(),
    )


def rotate_xz_point(x: float, z: float, yaw_deg: int) -> Tuple[float, float]:
    rad = math.radians(float(yaw_deg))
    c, s = math.cos(rad), math.sin(rad)
    return (x * c + z * s, -x * s + z * c)


def _triangles_touch_or_penetrate(
    va: np.ndarray,
    fa: np.ndarray,
    vb: np.ndarray,
    fb: np.ndarray,
    tol: float = 0.016,
) -> bool:
    """Exact 3D surface proximity + Moller-Trumbore edge-triangle penetration check between two sub-parts."""
    def _sample(v: np.ndarray, f: np.ndarray) -> np.ndarray:
        t0, t1, t2 = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        chunks = [v[np.unique(f.ravel())]]
        for u in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0):
            for w in np.linspace(0.0, 1.0 - u, max(1, int(round((1.0 - u) * 5)) + 1)):
                chunks.append(u * t0 + w * t1 + (1.0 - u - w) * t2)
        return np.vstack(chunks)

    sa = _sample(va, fa)
    sb = _sample(vb, fb)
    if float(cKDTree(sa).query(sb, k=1)[0].min()) <= tol:
        return True

    def _edges_cross_tris(v_edge: np.ndarray, f_edge: np.ndarray, v_tri: np.ndarray, f_tri: np.ndarray) -> bool:
        e_pairs = np.vstack([f_edge[:, [0, 1]], f_edge[:, [1, 2]], f_edge[:, [2, 0]]])
        e_pairs = np.unique(np.sort(e_pairs, axis=1), axis=0)
        p0 = v_edge[e_pairs[:, 0]]
        d = v_edge[e_pairs[:, 1]] - p0

        t0 = v_tri[f_tri[:, 0]]
        e1 = v_tri[f_tri[:, 1]] - t0
        e2 = v_tri[f_tri[:, 2]] - t0

        emin = np.minimum(p0, p0 + d)
        emax = np.maximum(p0, p0 + d)
        tmin = np.minimum(np.minimum(t0, t0 + e1), t0 + e2)
        tmax = np.maximum(np.maximum(t0, t0 + e1), t0 + e2)

        overlap = np.all((emin[:, None, :] <= tmax[None, :, :] + 1e-5) & (emax[:, None, :] >= tmin[None, :, :] - 1e-5), axis=2)
        ei, ti = np.nonzero(overlap)
        if ei.size == 0:
            return False

        dp = d[ei]
        te1 = e1[ti]
        te2 = e2[ti]
        h = np.cross(dp, te2)
        a = np.einsum("ij,ij->i", te1, h)
        valid = np.abs(a) > 1e-9
        if not np.any(valid):
            return False
        ei, ti, dp, te1, te2, h, a = ei[valid], ti[valid], dp[valid], te1[valid], te2[valid], h[valid], a[valid]
        f_inv = 1.0 / a
        s = p0[ei] - t0[ti]
        u = f_inv * np.einsum("ij,ij->i", s, h)
        keep_u = (u >= -1e-4) & (u <= 1.0001)
        if not np.any(keep_u):
            return False
        s, dp, te1, te2, f_inv, u = s[keep_u], dp[keep_u], te1[keep_u], te2[keep_u], f_inv[keep_u], u[keep_u]
        q = np.cross(s, te1)
        v_bary = f_inv * np.einsum("ij,ij->i", dp, q)
        t_seg = f_inv * np.einsum("ij,ij->i", te2, q)
        hit = (v_bary >= -1e-4) & (u + v_bary <= 1.0001) & (t_seg >= -1e-4) & (t_seg <= 1.0001)
        return bool(np.any(hit))

    return _edges_cross_tris(va, fa, vb, fb) or _edges_cross_tris(vb, fb, va, fa)


def resolve_tri_range_for_tier(tier_class: str) -> Tuple[int, int]:
    """Returns allowed (min_tris, max_tris) budget for small, large, or xl_architectural."""
    if tier_class == "small":
        return SMALL_TRI_RANGE
    if tier_class == "large":
        return LARGE_TRI_RANGE
    if tier_class == "xl_architectural":
        return XL_TRI_RANGE
    raise ValueError(f"Unsupported tier_class '{tier_class}' (expected 'small', 'large', or 'xl_architectural')")


def audit_mesh_topology(mesh: ProceduralMesh, tier_class: str) -> TopologyAuditReport:
    """Verifies anti-laziness triangle count floor/ceiling, y=0 grounding, XL height cap, C^1 normal diversity,
    and 100% physical attachment (zero floating disconnected sub-parts).
    """
    reasons: List[str] = []
    if tier_class == "small":
        tri_min, tri_max = SMALL_TRI_RANGE
    elif tier_class == "large":
        tri_min, tri_max = LARGE_TRI_RANGE
    elif tier_class == "xl_architectural":
        tri_min, tri_max = XL_TRI_RANGE
    else:
        tri_min, tri_max = LARGE_TRI_RANGE
        reasons.append(f"Unknown tier_class '{tier_class}'.")

    tri_count = mesh.tri_count
    if not (tri_min <= tri_count <= tri_max):
        reasons.append(f"Triangle count {tri_count} outside {tier_class} budget [{tri_min}, {tri_max}].")

    vmin, vmax = mesh.bounds()
    min_y = float(vmin[1])
    max_y = float(vmax[1])
    size_x = float(vmax[0] - vmin[0])
    size_z = float(vmax[2] - vmin[2])

    if abs(min_y) > 0.004:
        reasons.append(f"Mesh is not grounded at y=0 (min_y={min_y:.4f}m).")

    if tier_class == "xl_architectural" and max_y > 1.25:
        reasons.append(
            f"xl_architectural basin height max_y={max_y:.4f}m exceeds 1.25m depth-budget cap."
        )

    v0 = mesh.verts[mesh.faces[:, 0]]
    v1 = mesh.verts[mesh.faces[:, 1]]
    v2 = mesh.verts[mesh.faces[:, 2]]
    areas = 0.5 * np.linalg.norm(np.cross(v1 - v0, v2 - v0), axis=1)
    deg_tris = int((areas <= 1e-11).sum())
    if deg_tris > 0:
        reasons.append(f"Mesh contains {deg_tris} degenerate zero-area triangles.")

    quant_nrm = np.round(mesh.vnormals * 20.0).astype(np.int32)
    unique_nrms = np.unique(quant_nrm, axis=0).shape[0]
    nrm_diversity = float(unique_nrms)
    if unique_nrms < 24:
        reasons.append(f"Insufficient C^1 curvature normal diversity ({unique_nrms} < 24 unique directions).")

    unique_subs = np.unique(mesh.subpart_ids)
    subpart_count = int(unique_subs.size)
    if subpart_count < 2:
        reasons.append(f"Single-primitive placeholder forbidden (subpart_count={subpart_count} < 2).")

    sub_faces: Dict[int, np.ndarray] = {}
    sub_aabbs: Dict[int, Tuple[np.ndarray, np.ndarray]] = {}
    grounded_roots: List[int] = []

    for sid in unique_subs:
        f_mask = mesh.subpart_ids == sid
        f_sub = mesh.faces[f_mask]
        sub_faces[int(sid)] = f_sub
        pts = mesh.verts[np.unique(f_sub.ravel())]
        smin, smax = pts.min(axis=0), pts.max(axis=0)
        sub_aabbs[int(sid)] = (smin, smax)
        if float(smin[1]) <= 0.008:
            grounded_roots.append(int(sid))

    if not grounded_roots:
        reasons.append("Zero sub-parts touch the y=0 floor plane.")

    adj: Dict[int, List[int]] = {int(s): [] for s in unique_subs}
    s_list = [int(s) for s in unique_subs]
    aabb_pad = 0.016

    for i in range(len(s_list)):
        sa = s_list[i]
        amin, amax = sub_aabbs[sa]
        for j in range(i + 1, len(s_list)):
            sb = s_list[j]
            bmin, bmax = sub_aabbs[sb]
            if np.all((amin - aabb_pad) <= (bmax + aabb_pad)) and np.all((bmin - aabb_pad) <= (amax + aabb_pad)):
                if _triangles_touch_or_penetrate(mesh.verts, sub_faces[sa], mesh.verts, sub_faces[sb], tol=0.016):
                    adj[sa].append(sb)
                    adj[sb].append(sa)

    visited: set[int] = set(grounded_roots)
    queue: List[int] = list(grounded_roots)
    while queue:
        cur = queue.pop(0)
        for nxt in adj[cur]:
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)

    floating = subpart_count - len(visited)
    if floating > 0:
        unreached = sorted(set(s_list) - visited)
        reasons.append(f"Detected {floating} floating disconnected sub-part(s): IDs {unreached}.")

    return TopologyAuditReport(
        passed=len(reasons) == 0,
        tier_class=tier_class,
        vert_count=mesh.vert_count,
        tri_count=tri_count,
        tri_min_allowed=tri_min,
        tri_max_allowed=tri_max,
        subpart_count=subpart_count,
        grounded_subparts=len(grounded_roots),
        connected_subparts=len(visited),
        floating_subparts=floating,
        min_y=round(min_y, 5),
        max_y=round(max_y, 4),
        size_x=round(size_x, 4),
        size_z=round(size_z, 4),
        degenerate_tris=deg_tris,
        normal_diversity=nrm_diversity,
        reasons=reasons,
    )


def decimate_shadow_proxy(
    mesh: ProceduralMesh,
    target_max_tris: int = 340,
    tier_class: str | None = None,
) -> Tuple[List[float], List[int], int]:
    """Generates a compact Uint16-compatible 3D shadow proxy hull via adaptive voxel vertex clustering.

    Allows up to 380 tris for xl_architectural when tier_class == 'xl_architectural' (340 for small/large).
    """
    eff_max_tris = 380 if tier_class == "xl_architectural" else int(target_max_tris)
    verts = mesh.verts
    faces = mesh.faces

    if faces.shape[0] <= eff_max_tris and verts.shape[0] < 65000:
        p_verts = np.round(verts, 4).ravel().tolist()
        p_idx = faces.ravel().astype(int).tolist()
        return p_verts, p_idx, int(faces.shape[0])

    vmin, vmax = verts.min(axis=0), verts.max(axis=0)
    diag = max(0.25, float(np.linalg.norm(vmax - vmin)))

    best_v = verts
    best_f = faces
    for div in (22.0, 18.0, 14.0, 11.0, 9.0, 7.5, 6.2, 5.0, 4.0):
        cell = diag / div
        q = np.floor((verts - vmin) / cell).astype(np.int64)
        _, inv = np.unique(q, axis=0, return_inverse=True)
        n_clusters = int(inv.max()) + 1
        c_verts = np.zeros((n_clusters, 3), dtype=np.float64)
        counts = np.bincount(inv).astype(np.float64)[:, None]
        np.add.at(c_verts, inv, verts)
        c_verts /= np.maximum(1.0, counts)

        c_faces = inv[faces]
        non_deg = (
            (c_faces[:, 0] != c_faces[:, 1])
            & (c_faces[:, 1] != c_faces[:, 2])
            & (c_faces[:, 2] != c_faces[:, 0])
        )
        c_faces = c_faces[non_deg]
        if c_faces.shape[0] > 0:
            sorted_tri = np.sort(c_faces, axis=1)
            _, uniq_idx = np.unique(sorted_tri, axis=0, return_index=True)
            c_faces = c_faces[np.sort(uniq_idx)]
        best_v, best_f = c_verts, c_faces
        if c_faces.shape[0] <= eff_max_tris:
            break

    p_verts = [round(float(x), 4) for x in best_v.ravel()]
    p_idx = [int(i) for i in best_f.ravel()]
    return p_verts, p_idx, int(best_f.shape[0])
