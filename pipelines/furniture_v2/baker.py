"""Clean-Slate WebGL2 Orthographic Sprite Baker for Project Nagi Furniture v2.

Produces 4-yaw (0/90/180/270) RGBA8 .webp texture triads compatible with WebglSimsBuildCanvas.tsx:
- color: Straight sRGB albedo + 2x-SSAA coverage alpha (uploaded with UNPACK_PREMULTIPLY_ALPHA_WEBGL=1).
- nh:    World-space unit normal encoded in RGB (n*0.5+0.5) + emissive mask in A (255 when emissive).
- aux:   16-bit big-endian camera-forward offset sFwd in RG + inward silhouette SDF in B + cutGate in A.

Every baked view is validated through anti_comb_gate.evaluate_silhouette before export.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Sequence, Tuple
import json
import math
import numpy as np
from scipy import ndimage
from PIL import Image

from .anti_comb_gate import AntiCombMetrics, evaluate_silhouette
from .mesh_primitives import (
    ProceduralMesh,
    decimate_shadow_proxy,
    rotate_mesh_yaw,
    rotate_xz_point,
)


CAM_POS = np.array([46.0, 44.0, 46.0], dtype=np.float64)
CAM_LOOK = np.array([0.0, 1.2000000476837158, 0.0], dtype=np.float64)
ANCHOR_UV: Tuple[float, float] = (0.5, 0.65)
YAW_ANGLES: Tuple[int, int, int, int] = (0, 90, 180, 270)


def compute_camera_basis() -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    fwd = CAM_LOOK - CAM_POS
    fwd = fwd / np.linalg.norm(fwd)
    world_up = np.array([0.0, 1.0, 0.0], dtype=np.float64)
    right = np.cross(fwd, world_up)
    right = right / np.linalg.norm(right)
    up = np.cross(right, fwd)
    up = up / np.linalg.norm(up)
    return right, up, fwd


CAM_RIGHT, CAM_UP, CAM_FWD = compute_camera_basis()


@dataclass
class BakedViewResult:
    sprite_key: str
    yaw_deg: int
    size_px: int
    ortho_units: float
    color_rgba: np.ndarray  # (H, W, 4) uint8
    nh_rgba: np.ndarray     # (H, W, 4) uint8
    aux_rgba: np.ndarray    # (H, W, 4) uint8
    anti_comb: AntiCombMetrics
    manifest_entry: Dict[str, Any]


def _dilate_nearest_channels(arr: np.ndarray, valid_mask: np.ndarray, max_dist_px: int = 8) -> np.ndarray:
    """Extends foreground values outward into transparent border pixels to prevent linear/mipmap halos."""
    if not np.any(valid_mask) or np.all(valid_mask):
        return arr
    dist, indices = ndimage.distance_transform_edt(~valid_mask, return_indices=True)
    out = arr.copy()
    fill_zone = (~valid_mask) & (dist <= max_dist_px)
    iy = indices[0][fill_zone]
    ix = indices[1][fill_zone]
    out[fill_zone] = arr[iy, ix]
    return out


def rasterize_orthographic_ssaa(
    mesh: ProceduralMesh,
    size_px: int,
    ortho_units: float,
    ssaa: int = 2,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Renders rotated 3D mesh at (size_px * ssaa) and resolves into (color_rgba, nh_rgba, aux_rgba)."""
    hr = int(size_px * ssaa)
    verts = mesh.verts
    faces = mesh.faces
    vnormals = mesh.vnormals
    valbedo = mesh.valbedo
    vemissive = mesh.vemissive

    # Project vertices onto orthographic sprite UV matching PROP_VERT_SRC / PROP_FRAG_SRC:
    # u = 0.5 + dot(P, CAM_RIGHT) / ortho_units
    # v = 0.65 - dot(P, CAM_UP) / ortho_units
    # sFwd = dot(P, CAM_FWD)  (smaller sFwd is closer to camera!)
    u = ANCHOR_UV[0] + (verts @ CAM_RIGHT) / ortho_units
    v = ANCHOR_UV[1] - (verts @ CAM_UP) / ortho_units
    sfwd = verts @ CAM_FWD

    px = u * hr - 0.5
    py = v * hr - 0.5

    # High-res framebuffers
    depth_buf = np.full((hr, hr), np.inf, dtype=np.float64)
    hit_buf = np.zeros((hr, hr), dtype=bool)
    alb_buf = np.zeros((hr, hr, 3), dtype=np.float64)
    nrm_buf = np.zeros((hr, hr, 3), dtype=np.float64)
    emi_buf = np.zeros((hr, hr), dtype=np.float64)
    wy_buf = np.zeros((hr, hr), dtype=np.float64)

    # Sort or iterate triangles; compute 2D signed area for front/two-sided rasterization
    i0, i1, i2 = faces[:, 0], faces[:, 1], faces[:, 2]
    x0, y0, z0 = px[i0], py[i0], sfwd[i0]
    x1, y1, z1 = px[i1], py[i1], sfwd[i1]
    x2, y2, z2 = px[i2], py[i2], sfwd[i2]

    # Note: screen Y goes downward while camera Up goes upward, so front-facing triangles have negative det
    det = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
    valid_tri = np.abs(det) > 1e-6

    min_x = np.maximum(0, np.floor(np.minimum(np.minimum(x0, x1), x2)).astype(np.int32))
    max_x = np.minimum(hr - 1, np.ceil(np.maximum(np.maximum(x0, x1), x2)).astype(np.int32))
    min_y = np.maximum(0, np.floor(np.minimum(np.minimum(y0, y1), y2)).astype(np.int32))
    max_y = np.minimum(hr - 1, np.ceil(np.maximum(np.maximum(y0, y1), y2)).astype(np.int32))

    valid_tri &= (min_x <= max_x) & (min_y <= max_y)
    tri_indices = np.nonzero(valid_tri)[0]

    n0_all, n1_all, n2_all = vnormals[i0], vnormals[i1], vnormals[i2]
    c0_all, c1_all, c2_all = valbedo[i0], valbedo[i1], valbedo[i2]
    e0_all, e1_all, e2_all = vemissive[i0], vemissive[i1], vemissive[i2]
    wy0_all, wy1_all, wy2_all = verts[i0, 1], verts[i1, 1], verts[i2, 1]

    for t in tri_indices:
        bx0, bx1 = int(min_x[t]), int(max_x[t])
        by0, by1 = int(min_y[t]), int(max_y[t])
        inv_d = 1.0 / float(det[t])

        tx0, ty0 = float(x0[t]), float(y0[t])
        tx1, ty1 = float(x1[t]), float(y1[t])
        tx2, ty2 = float(x2[t]), float(y2[t])

        gx = np.arange(bx0, bx1 + 1, dtype=np.float64)[None, :]
        gy = np.arange(by0, by1 + 1, dtype=np.float64)[:, None]

        w0 = ((tx1 - gx) * (ty2 - gy) - (ty1 - gy) * (tx2 - gx)) * inv_d
        w1 = ((tx2 - gx) * (ty0 - gy) - (ty2 - gy) * (tx0 - gx)) * inv_d
        w2 = 1.0 - w0 - w1

        inside = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not np.any(inside):
            continue

        tz = w0 * float(z0[t]) + w1 * float(z1[t]) + w2 * float(z2[t])
        cur_z = depth_buf[by0 : by1 + 1, bx0 : bx1 + 1]
        closer = inside & (tz < cur_z)
        if not np.any(closer):
            continue

        cur_z[closer] = tz[closer]
        hit_buf[by0 : by1 + 1, bx0 : bx1 + 1][closer] = True

        cw0 = w0[closer][:, None]
        cw1 = w1[closer][:, None]
        cw2 = w2[closer][:, None]

        # Flip normal toward camera if back-face hit inside hollow rim
        sign_n = -1.0 if det[t] > 0.0 else 1.0
        interp_n = (cw0 * n0_all[t] + cw1 * n1_all[t] + cw2 * n2_all[t]) * sign_n
        n_len = np.maximum(1e-9, np.linalg.norm(interp_n, axis=1, keepdims=True))
        interp_n /= n_len

        interp_c = cw0 * c0_all[t] + cw1 * c1_all[t] + cw2 * c2_all[t]
        interp_e = (cw0[:, 0] * float(e0_all[t]) + cw1[:, 0] * float(e1_all[t]) + cw2[:, 0] * float(e2_all[t]))
        interp_wy = (cw0[:, 0] * float(wy0_all[t]) + cw1[:, 0] * float(wy1_all[t]) + cw2[:, 0] * float(wy2_all[t]))

        sub_alb = alb_buf[by0 : by1 + 1, bx0 : bx1 + 1]
        sub_nrm = nrm_buf[by0 : by1 + 1, bx0 : bx1 + 1]
        sub_emi = emi_buf[by0 : by1 + 1, bx0 : bx1 + 1]
        sub_wy = wy_buf[by0 : by1 + 1, bx0 : bx1 + 1]

        sub_alb[closer] = interp_c
        sub_nrm[closer] = interp_n
        sub_emi[closer] = interp_e
        sub_wy[closer] = interp_wy

    # Screen-Space Crevice Ambient Occlusion on high-res depth buffer (keeps Bright-Glass soft & crisp)
    if np.any(hit_buf):
        filled_depth = _dilate_nearest_channels(
            np.where(hit_buf, depth_buf, 0.0), hit_buf, max_dist_px=6
        )
        local_mean = ndimage.uniform_filter(filled_depth, size=7 * ssaa)
        # Positive diff means pixel is recessed deeper (farther from camera) than neighbors
        crevice = np.clip((filled_depth - local_mean) * 1.45, 0.0, 0.08)
        ao = 1.0 - np.where(hit_buf, crevice, 0.0)
        # Subtle upward bevel sheen so curved fillets read distinctly even before sun lighting
        bevel_lift = 0.99 + 0.052 * np.clip(nrm_buf[:, :, 1], -0.25, 1.0)
        alb_shaded = np.clip(alb_buf * (ao * bevel_lift)[:, :, None], 0.04, 0.995)
        alb_buf = np.where(emi_buf[:, :, None] > 0.5, alb_buf, alb_shaded)

    # Resolve SSAA (hr x hr) -> (size_px x size_px)
    hit_blocks = hit_buf.reshape(size_px, ssaa, size_px, ssaa).transpose(0, 2, 1, 3)
    cov_count = hit_blocks.sum(axis=(2, 3))  # [0 .. ssaa^2]
    alpha_f = cov_count.astype(np.float64) / float(ssaa * ssaa)
    fg_mask = cov_count > 0

    # Average foreground-only subpixels for straight color & normals (zero background black bleed!)
    safe_cnt = np.maximum(1, cov_count)[:, :, None].astype(np.float64)
    alb_blocks = (alb_buf * hit_buf[:, :, None]).reshape(size_px, ssaa, size_px, ssaa, 3).transpose(0, 2, 1, 3, 4)
    straight_rgb = alb_blocks.sum(axis=(2, 3)) / safe_cnt

    nrm_blocks = (nrm_buf * hit_buf[:, :, None]).reshape(size_px, ssaa, size_px, ssaa, 3).transpose(0, 2, 1, 3, 4)
    avg_nrm = nrm_blocks.sum(axis=(2, 3)) / safe_cnt
    n_len = np.linalg.norm(avg_nrm, axis=2, keepdims=True)
    avg_nrm = np.where(n_len > 1e-6, avg_nrm / np.maximum(1e-6, n_len), np.array([0.0, 1.0, 0.0]))

    emi_blocks = (emi_buf * hit_buf).reshape(size_px, ssaa, size_px, ssaa).transpose(0, 2, 1, 3)
    avg_emi = emi_blocks.sum(axis=(2, 3)) / np.maximum(1, cov_count)

    # Minimum depth (front-most valid subpixel) for exact 16-bit sFwd reconstruction without edge averaging spikes
    depth_blocks = depth_buf.reshape(size_px, ssaa, size_px, ssaa).transpose(0, 2, 1, 3)
    min_sfwd = depth_blocks.min(axis=(2, 3))
    min_sfwd = np.where(fg_mask, min_sfwd, 0.0)

    wy_blocks = np.where(hit_buf, wy_buf, np.inf).reshape(size_px, ssaa, size_px, ssaa).transpose(0, 2, 1, 3)
    min_wy = np.where(fg_mask, wy_blocks.min(axis=(2, 3)), 0.0)

    # Dilate straight RGB, normals, and depth into exterior border pixels to prevent WebGL linear/mipmap fringe
    straight_rgb_dil = _dilate_nearest_channels(straight_rgb, fg_mask, max_dist_px=8)
    avg_nrm_dil = _dilate_nearest_channels(avg_nrm, fg_mask, max_dist_px=4)
    sfwd_dil = _dilate_nearest_channels(min_sfwd, fg_mask, max_dist_px=6)

    # 1. Pack color_rgba (straight sRGB + SSAA alpha; zero RGB where alpha==0 beyond 4px dilation)
    color_rgba = np.zeros((size_px, size_px, 4), dtype=np.uint8)
    color_rgba[:, :, :3] = np.clip(np.round(straight_rgb_dil * 255.0), 0, 255).astype(np.uint8)
    color_rgba[:, :, 3] = np.clip(np.round(alpha_f * 255.0), 0, 255).astype(np.uint8)
    # Zero out far background so lossless WebP compresses background to <1 KB
    far_bg = ndimage.distance_transform_edt(~fg_mask) > 4.0
    color_rgba[far_bg] = 0

    # 2. Pack nh_rgba (RGB = world normal * 0.5 + 0.5, A = 250 emissive / 128 opaque / 0 bg)
    nh_rgba = np.zeros((size_px, size_px, 4), dtype=np.uint8)
    nh_rgba[:, :, :3] = np.clip(np.round((avg_nrm_dil * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    nh_rgba[:, :, 3] = np.where(fg_mask, np.where(avg_emi > 0.5, 250, 128), 0).astype(np.uint8)
    nh_rgba[far_bg, :3] = 128
    nh_rgba[far_bg, 3] = 0

    # 3. Pack aux_rgba:
    #    R, G = u16 big-endian of clamp((sFwd + 6.0) / 12.0, 0, 1) * 65535
    #    B    = sdfNorm: 1.0 on silhouette boundary decaying inward over ~5.5px (smoothed at SSAA res)
    #    A    = cutGate: 1.0 on non-emissive pixels (damped on emissive surfaces per PROP_FRAG_SRC Method 3)
    u16 = np.clip(np.round(((sfwd_dil + 6.0) / 12.0) * 65535.0), 0, 65535).astype(np.uint16)
    aux_r = ((u16 >> 8) & 0xFF).astype(np.uint8)
    aux_g = (u16 & 0xFF).astype(np.uint8)

    in_dist_hr = ndimage.gaussian_filter(
        ndimage.distance_transform_edt(hit_buf).astype(np.float64), sigma=0.75 * ssaa
    )
    rim_band_hr = max(4.5, size_px * 0.0115) * ssaa
    sdf_hr = np.where(hit_buf, np.clip(1.0 - (in_dist_hr - float(ssaa)) / rim_band_hr, 0.0, 1.0), 0.0)
    sdf_blocks = sdf_hr.reshape(size_px, ssaa, size_px, ssaa).transpose(0, 2, 1, 3)
    sdf_norm = np.where(fg_mask, sdf_blocks.sum(axis=(2, 3)) / np.maximum(1, cov_count), 0.0)

    # Zero emissive damping + subtle floor-contact fade on very thin rugs
    floor_fade = np.clip(min_wy / 0.025, 0.35, 1.0)
    cut_gate = np.where(fg_mask, (1.0 - np.clip(avg_emi, 0.0, 1.0)) * floor_fade, 0.0)

    aux_rgba = np.zeros((size_px, size_px, 4), dtype=np.uint8)
    aux_rgba[:, :, 0] = aux_r
    aux_rgba[:, :, 1] = aux_g
    aux_rgba[:, :, 2] = np.clip(np.round(sdf_norm * 255.0), 0, 255).astype(np.uint8)
    aux_rgba[:, :, 3] = np.clip(np.round(cut_gate * 255.0), 0, 255).astype(np.uint8)
    aux_rgba[far_bg, 0] = 128
    aux_rgba[far_bg, 1] = 0
    aux_rgba[far_bg, 2] = 0
    aux_rgba[far_bg, 3] = 0

    return color_rgba, nh_rgba, aux_rgba


def bake_prop_four_yaws(
    catalog_id: str,
    label_zh: str,
    theme: str,
    base_mesh: ProceduralMesh,
    fw: float,
    fd: float,
    is_lamp: bool,
    lights_y0: Sequence[Sequence[float]],
    size_px: int | None = None,
    ortho_units: float | None = None,
    ssaa: int = 2,
    enforce_anti_comb: bool = True,
    tier_class: str = "large",
) -> List[BakedViewResult]:
    """Bakes all 4 yaws (0, 90, 180, 270), runs Anti-Comb Gate, and builds manifest sprite records."""
    # Match smoke manifest scaling: large items (>=2.5 tiles or >=3.5m) use 640px / 6.4m, compact use 480px / 4.8m
    vmin, vmax = base_mesh.bounds()
    max_span = max(float(vmax[0] - vmin[0]), float(vmax[2] - vmin[2]), float(vmax[1] - vmin[1]))
    if tier_class == "xl_architectural":
        default_ortho = 14.4
        default_px = 768
    elif max(fw, fd) >= 2.0 or max_span > 2.6:
        default_ortho = 6.4
        default_px = 640
    else:
        default_ortho = 4.8
        default_px = 480
    eff_ortho = float(ortho_units if ortho_units is not None else default_ortho)
    eff_size_px = int(size_px if size_px is not None else default_px)

    # Build decimated shadow proxy once in yaw=0 and rotate per yaw
    proxy_cap = 380 if tier_class == "xl_architectural" else 340
    base_pverts_flat, proxy_indices, proxy_tri_count = decimate_shadow_proxy(base_mesh, target_max_tris=proxy_cap)
    base_pverts = np.asarray(base_pverts_flat, dtype=np.float64).reshape(-1, 3)

    results: List[BakedViewResult] = []
    for yaw in YAW_ANGLES:
        rot_mesh = rotate_mesh_yaw(base_mesh, yaw)
        color_rgba, nh_rgba, aux_rgba = rasterize_orthographic_ssaa(
            rot_mesh, size_px=eff_size_px, ortho_units=eff_ortho, ssaa=ssaa
        )
        gate_res = evaluate_silhouette(color_rgba[:, :, 3])
        if enforce_anti_comb and not gate_res.passed:
            raise RuntimeError(
                f"Anti-Comb Silhouette Gate REJECTED '{catalog_id}' at yaw={yaw}: {'; '.join(gate_res.reasons)}"
            )

        # Rotate proxy vertices
        rad = math.radians(float(yaw))
        c, s = math.cos(rad), math.sin(rad)
        rpv = base_pverts.copy()
        rpv[:, 0] = base_pverts[:, 0] * c + base_pverts[:, 2] * s
        rpv[:, 2] = -base_pverts[:, 0] * s + base_pverts[:, 2] * c
        proxy_verts_list = [round(float(x), 4) for x in rpv.ravel()]

        # Rotate point lights [lx, ly, lz, r, g, b, radius, intensity]
        rot_lights: List[List[float]] = []
        for lgt in lights_y0:
            lx, lz = rotate_xz_point(float(lgt[0]), float(lgt[2]), yaw)
            rot_lights.append(
                [
                    round(lx, 4),
                    round(float(lgt[1]), 4),
                    round(lz, 4),
                    round(float(lgt[3]), 4),
                    round(float(lgt[4]), 4),
                    round(float(lgt[5]), 4),
                    round(float(lgt[6]), 3),
                    round(float(lgt[7]), 3),
                ]
            )

        # World footprint in meters (2.0m per tile unit fw/fd, swapped at 90/270)
        sx_m = round(float(fw * 2.0 if yaw in (0, 180) else fd * 2.0), 3)
        sz_m = round(float(fd * 2.0 if yaw in (0, 180) else fw * 2.0), 3)

        sprite_key = f"{catalog_id}__y{yaw}__{theme}"
        manifest_entry = {
            "spriteKey": sprite_key,
            "catalogId": catalog_id,
            "labelZh": label_zh,
            "yawDeg": yaw,
            "sizePx": eff_size_px,
            "orthoUnits": eff_ortho,
            "anchorUv": [ANCHOR_UV[0], ANCHOR_UV[1]],
            "isLamp": bool(is_lamp),
            "sizeX_m": sx_m,
            "sizeZ_m": sz_m,
            "lights": rot_lights,
            "proxyVerts": proxy_verts_list,
            "proxyIndices": proxy_indices,
            "proxyTriCount": proxy_tri_count,
            "colorFile": f"props/prop_{sprite_key}_color.webp",
            "nhFile": f"props/prop_{sprite_key}_nh.webp",
            "auxFile": f"props/prop_{sprite_key}_aux.webp",
        }
        results.append(
            BakedViewResult(
                sprite_key=sprite_key,
                yaw_deg=yaw,
                size_px=eff_size_px,
                ortho_units=eff_ortho,
                color_rgba=color_rgba,
                nh_rgba=nh_rgba,
                aux_rgba=aux_rgba,
                anti_comb=gate_res,
                manifest_entry=manifest_entry,
            )
        )
    return results


def save_baked_views_to_dir(views: Sequence[BakedViewResult], assets_root: Path) -> List[str]:
    """Saves color, nh, and aux lossless WebP textures under assets_root/props/."""
    props_dir = assets_root / "props"
    props_dir.mkdir(parents=True, exist_ok=True)
    written: List[str] = []

    for v in views:
        c_path = assets_root / v.manifest_entry["colorFile"]
        n_path = assets_root / v.manifest_entry["nhFile"]
        a_path = assets_root / v.manifest_entry["auxFile"]

        # Lossless WebP with exact=True preserves RGB under alpha==0 (normals & 16-bit depth)
        Image.fromarray(v.color_rgba, mode="RGBA").save(c_path, format="WEBP", lossless=True, exact=True, method=4)
        Image.fromarray(v.nh_rgba, mode="RGBA").save(n_path, format="WEBP", lossless=True, exact=True, method=4)
        Image.fromarray(v.aux_rgba, mode="RGBA").save(a_path, format="WEBP", lossless=True, exact=True, method=4)
        written.extend([str(c_path), str(n_path), str(a_path)])

    return written


def build_manifest_dict(
    catalog_entries: Sequence[Dict[str, Any]],
    all_views: Sequence[BakedViewResult],
) -> Dict[str, Any]:
    """Constructs a complete build_mode_manifest.json payload."""
    sprites_map: Dict[str, Any] = {}
    for v in sorted(all_views, key=lambda x: x.sprite_key):
        sprites_map[v.sprite_key] = v.manifest_entry

    return {
        "version": 2,
        "rimDefaultMult": 1.5,
        "camPos": [float(x) for x in CAM_POS],
        "camLook": [float(x) for x in CAM_LOOK],
        "catalog": list(catalog_entries),
        "sprites": sprites_map,
    }
