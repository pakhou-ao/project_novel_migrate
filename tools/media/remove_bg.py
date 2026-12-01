#!/usr/bin/env python3
"""
High-precision local white-background removal & dark-BG anti-halo compositing
for white-background character exports.

Presets:
  - v1_pure      : Pure physical white-BG Color Unmixing + 2px edge AA (zero darkening)
  - v2_choke1px  : ~0.9px soft inward choke + edge AA + Color Unmixing
  - v3_dark_halo : v1_pure composited over a subtle 20% soft dark under-rim
"""

from __future__ import annotations

import argparse
import glob
import os
import sys
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
import runtime  # type: ignore

PRESET_NAMES = ("v1_pure", "v2_choke1px", "v3_dark_halo")
PRESET_LABELS = {
    "v1_pure": "V1: Pure Unmix (0% Dark)",
    "v2_choke1px": "V2: ~1px Soft Choke",
    "v3_dark_halo": "V3: Soft Dark Under-Rim 20%",
}


def find_default_model() -> Path:
    pattern = os.path.join(
        os.path.expanduser("~"),
        ".cache",
        "huggingface",
        "hub",
        "models--skytnt--anime-seg",
        "**",
        "isnetis.onnx",
    )
    matches = sorted(glob.glob(pattern, recursive=True))
    if not matches:
        raise FileNotFoundError(
            "Could not find cached isnetis.onnx under ~/.cache/huggingface/hub/models--skytnt--anime-seg. "
            "Pass --model <path/to/isnetis.onnx>."
        )
    return Path(matches[0])


def guided_filter_gray(guide: np.ndarray, src: np.ndarray, radius: int, eps: float) -> np.ndarray:
    """Fast box-filter Guided Filter (He et al.) with zero extra dependencies."""
    ksize = (2 * radius + 1, 2 * radius + 1)
    mean_i = cv2.boxFilter(guide, cv2.CV_32F, ksize)
    mean_p = cv2.boxFilter(src, cv2.CV_32F, ksize)
    corr_i = cv2.boxFilter(guide * guide, cv2.CV_32F, ksize)
    corr_ip = cv2.boxFilter(guide * src, cv2.CV_32F, ksize)

    var_i = corr_i - mean_i * mean_i
    cov_ip = corr_ip - mean_i * mean_p

    a = cov_ip / (var_i + eps)
    b = mean_p - a * mean_i

    mean_a = cv2.boxFilter(a, cv2.CV_32F, ksize)
    mean_b = cv2.boxFilter(b, cv2.CV_32F, ksize)
    return np.clip(mean_a * guide + mean_b, 0.0, 1.0)


def infer_isnetis_alpha(sess: ort.InferenceSession, rgb_u8: np.ndarray) -> np.ndarray:
    """Run aspect-preserving white-padded 1024x1024 inference and crop back."""
    h, w = rgb_u8.shape[:2]
    side = max(h, w)
    pad_top = (side - h) // 2
    pad_left = (side - w) // 2

    canvas = np.full((side, side, 3), 255, dtype=np.uint8)
    canvas[pad_top : pad_top + h, pad_left : pad_left + w] = rgb_u8

    in_meta = sess.get_inputs()[0]
    target_h = int(in_meta.shape[2]) if len(in_meta.shape) == 4 and isinstance(in_meta.shape[2], int) else 1024
    target_w = int(in_meta.shape[3]) if len(in_meta.shape) == 4 and isinstance(in_meta.shape[3], int) else 1024

    resized = cv2.resize(canvas, (target_w, target_h), interpolation=cv2.INTER_AREA)
    blob = resized.astype(np.float32) / 255.0
    blob = np.transpose(blob, (2, 0, 1))[None, ...]

    out_name = sess.get_outputs()[0].name
    pred = sess.run([out_name], {in_meta.name: blob})[0]
    mask_sq = np.clip(np.squeeze(pred).astype(np.float32), 0.0, 1.0)

    mask_side = cv2.resize(mask_sq, (side, side), interpolation=cv2.INTER_LINEAR)
    return mask_side[pad_top : pad_top + h, pad_left : pad_left + w]


def build_clean_fg_mask(rgb_u8: np.ndarray, raw_alpha: np.ndarray) -> np.ndarray:
    """
    Build a watertight binary foreground mask (1=fg, 0=bg):
      - Pure-white components touching top/left/right borders -> bg (clears hair V-notches)
      - Pure-white components touching bottom border with raw_alpha < 0.72 -> bg (protects cut-off towels)
      - Enclosed pure-white cavities with low alpha or dark/skin surrounding rim -> bg
      - Non-white interior pixels (skin/hair/clothing) -> locked fg
    """
    rgb_f = rgb_u8.astype(np.float32)
    min_c = np.min(rgb_f, axis=2)
    max_c = np.max(rgb_f, axis=2)
    chroma = max_c - min_c

    is_white = ((min_c >= 242.0) & (chroma <= 14.0)).astype(np.uint8)
    num_cc, cc_labels = cv2.connectedComponents(is_white, connectivity=4)

    tlr_labels = set()
    tlr_labels.update(np.unique(cc_labels[0, :]).tolist())
    tlr_labels.update(np.unique(cc_labels[:, 0]).tolist())
    tlr_labels.update(np.unique(cc_labels[:, -1]).tolist())
    tlr_labels.discard(0)

    bottom_labels = set(np.unique(cc_labels[-1, :]).tolist())
    bottom_labels.discard(0)
    border_labels = tlr_labels | bottom_labels

    bg_bin = np.zeros(raw_alpha.shape, dtype=bool)

    if tlr_labels:
        # Pure-white pixels connected to top/left/right canvas are exterior BG even inside narrow hair gaps
        tlr_mask = np.isin(cc_labels, list(tlr_labels))
        bg_bin |= tlr_mask & ((min_c >= 245.0) & (chroma <= 11.0) | (raw_alpha < 0.75))

    only_bottom = bottom_labels - tlr_labels
    if only_bottom:
        bot_mask = np.isin(cc_labels, list(only_bottom))
        bg_bin |= bot_mask & (raw_alpha < 0.72)

    # Check enclosed white cavities (finger/glasses gaps, hair loops, armpits).
    # Eye sclera and specular eye highlights have min_a >= 0.98 and must never be punched.
    is_pure_white = (min_c >= 246.0) & (chroma <= 10.0)
    for lbl in range(1, num_cc):
        if lbl in border_labels:
            continue
        comp_mask = cc_labels == lbl
        area = int(np.sum(comp_mask))
        if area < 4:
            continue
        comp_a = raw_alpha[comp_mask]
        mean_a = float(np.mean(comp_a))
        min_a = float(np.min(comp_a))
        pure_ratio = float(np.mean(is_pure_white[comp_mask]))
        if pure_ratio >= 0.35 and (mean_a < 0.85 or (mean_a < 0.92 and min_a < 0.78)):
            bg_bin |= comp_mask

    bg_bin |= raw_alpha < 0.22

    # Lock non-white interior pixels (protects light skin tones without grabbing 1px halo)
    non_white_fg = ((min_c < 225.0) | (chroma > 20.0)) & (raw_alpha >= 0.35)
    fg_bin = (~bg_bin) | non_white_fg
    return fg_bin.astype(np.uint8)


def unmix_white_bg_colors(rgb_f: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Propagate interior foreground colors to the rim and unmix pure-white background."""
    sure_fg = (alpha >= 0.99).astype(np.uint8)
    if np.any(sure_fg):
        inv = (1 - sure_fg).astype(np.uint8)
        _, labels = cv2.distanceTransformWithLabels(
            inv, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL
        )
        zero_coords = np.argwhere(inv == 0)
        safe_labels = np.clip(labels - 1, 0, len(zero_coords) - 1)
        nearest_yx = zero_coords[safe_labels]
        f_prop = rgb_f[nearest_yx[..., 0], nearest_yx[..., 1]]
    else:
        f_prop = rgb_f.copy()

    safe_a = np.maximum(alpha[..., None], 0.10)
    f_unmixed = np.clip((rgb_f - (1.0 - alpha[..., None]) * 255.0) / safe_a, 0.0, 255.0)
    unmix_w = np.clip((alpha - 0.20) / 0.55, 0.0, 1.0)[..., None]
    f_clean = unmix_w * f_unmixed + (1.0 - unmix_w) * f_prop
    return np.where(alpha[..., None] > 0.0, f_clean, 0.0)


def apply_preset(
    rgb_u8: np.ndarray,
    raw_alpha: np.ndarray,
    fg_bin: np.ndarray,
    preset: str,
) -> np.ndarray:
    """Apply one of the 3 edge-handling presets cleanly without hurting interior pixels."""
    rgb_f = rgb_u8.astype(np.float32)
    guide_gray = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    gf_alpha = guided_filter_gray(guide_gray, raw_alpha, radius=2, eps=1e-4)

    dist_to_bg = cv2.distanceTransform(fg_bin, cv2.DIST_L2, 5)
    dist_to_fg = cv2.distanceTransform((1 - fg_bin).astype(np.uint8), cv2.DIST_L2, 5)

    # Lock interior (dist_to_bg > 2.2) at 1.0 and far exterior (dist_to_fg > 2.0) at 0.0
    in_band = (dist_to_bg <= 2.2) & (dist_to_fg <= 2.0)

    if preset == "v1_pure":
        # Gentle AA right along the true contour + pure white unmixing
        base_a = np.where(fg_bin > 0, np.maximum(gf_alpha, 0.85), gf_alpha * 0.45)
        alpha = np.where(dist_to_bg > 2.2, 1.0, np.where(dist_to_fg > 2.0, 0.0, base_a))
        alpha = np.clip((alpha - 0.02) / 0.96, 0.0, 1.0)
        blurred = cv2.GaussianBlur(alpha, (0, 0), sigmaX=0.55, sigmaY=0.55)
        alpha = np.where(in_band, blurred, alpha)
        alpha = np.where(dist_to_bg > 2.2, 1.0, np.where(alpha < 0.015, 0.0, alpha))
        f_rgb = unmix_white_bg_colors(rgb_f, alpha)

    elif preset == "v2_choke1px":
        # Smooth ~1.1px inward choke along contour via signed distance + soft feather
        signed_d = dist_to_bg - dist_to_fg
        dist_alpha = np.clip((signed_d - 1.10) / 1.40 + 0.5, 0.0, 1.0)
        alpha = np.where(dist_to_bg > 2.8, 1.0, np.where(dist_to_fg > 1.5, 0.0, dist_alpha))
        # Blend lightly with guided alpha in the rim to preserve hair strand nuance
        alpha = np.where(in_band, 0.70 * alpha + 0.30 * np.minimum(alpha, gf_alpha), alpha)
        blurred = cv2.GaussianBlur(alpha, (0, 0), sigmaX=0.75, sigmaY=0.75)
        alpha = np.where(in_band, blurred, alpha)
        alpha = np.where(dist_to_bg > 2.8, 1.0, np.where(alpha < 0.02, 0.0, alpha))
        f_rgb = unmix_white_bg_colors(rgb_f, alpha)

    elif preset == "v3_dark_halo":
        # Start from v1_pure clean foreground, then place a soft 20% dark semi-transparent rim UNDER it
        base_a = np.where(fg_bin > 0, np.maximum(gf_alpha, 0.85), gf_alpha * 0.45)
        alpha = np.where(dist_to_bg > 2.2, 1.0, np.where(dist_to_fg > 2.0, 0.0, base_a))
        alpha = np.clip((alpha - 0.02) / 0.96, 0.0, 1.0)
        blurred = cv2.GaussianBlur(alpha, (0, 0), sigmaX=0.55, sigmaY=0.55)
        alpha = np.where(in_band, blurred, alpha)
        alpha = np.where(dist_to_bg > 2.2, 1.0, np.where(alpha < 0.015, 0.0, alpha))
        f_rgb = unmix_white_bg_colors(rgb_f, alpha)

        # Build subtle inverted dark under-layer (max 20% opacity, 1px outward soft blur)
        halo_seed = cv2.dilate(alpha, np.ones((3, 3), np.uint8), iterations=1)
        halo_a = np.clip(cv2.GaussianBlur(halo_seed, (0, 0), sigmaX=1.35, sigmaY=1.35) * 0.20, 0.0, 0.20)
        halo_rgb = np.array([8.0, 12.0, 18.0], dtype=np.float32)[None, None, :]

        # Porter-Duff: fg OVER halo (interior pixels with alpha=1.0 remain 100% untouched)
        out_a = alpha + halo_a * (1.0 - alpha)
        safe_out_a = np.maximum(out_a[..., None], 1e-5)
        out_rgb = (f_rgb * alpha[..., None] + halo_rgb * halo_a[..., None] * (1.0 - alpha[..., None])) / safe_out_a
        alpha = np.where(out_a < 0.01, 0.0, out_a)
        f_rgb = np.where(alpha[..., None] > 0.0, out_rgb, 0.0)

    else:
        raise ValueError(f"Unknown preset: {preset}")

    rgba = np.zeros((rgb_u8.shape[0], rgb_u8.shape[1], 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(np.rint(f_rgb), 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(np.rint(alpha * 255.0), 0, 255).astype(np.uint8)
    return rgba


def composite_on_bg(rgba_u8: np.ndarray, bg_rgb: np.ndarray) -> np.ndarray:
    a = rgba_u8[..., 3:4].astype(np.float32) / 255.0
    fg = rgba_u8[..., :3].astype(np.float32)
    out = fg * a + bg_rgb.astype(np.float32) * (1.0 - a)
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def prepare_bg_crop(bg_path: Path | None, w: int, h: int) -> np.ndarray:
    if bg_path and bg_path.exists() and bg_path.is_file():
        bg = Image.open(bg_path).convert("RGB")
        scale = max(w / bg.width, h / bg.height)
        nw, nh = int(round(bg.width * scale)), int(round(bg.height * scale))
        bg = bg.resize((nw, nh), Image.Resampling.LANCZOS)
        left = (nw - w) // 2
        top = (nh - h) // 2
        return np.array(bg.crop((left, top, left + w, top + h)), dtype=np.uint8)
    return np.full((h, w, 3), (18, 24, 34), dtype=np.uint8)


def find_edge_zoom_crop(rgba_u8: np.ndarray, comp_bg: np.ndarray, zoom_w: int, zoom_h: int) -> np.ndarray:
    h, w = rgba_u8.shape[:2]
    a = rgba_u8[..., 3]
    ys, xs = np.where(a > 20)
    if len(ys) == 0:
        crop_w, crop_h = w // 2, h // 2
        cx, cy = w // 2, h // 3
    else:
        top_y = int(np.min(ys))
        target_y = min(h - 1, top_y + int((np.max(ys) - top_y) * 0.14))
        row_xs = np.where(a[max(0, target_y - 20) : min(h, target_y + 20), :] > 20)[1]
        edge_x = int(np.min(row_xs)) if len(row_xs) else w // 2
        crop_w = int(round(zoom_w / 2.5))
        crop_h = int(round(zoom_h / 2.5))
        cx = edge_x + crop_w // 4
        cy = target_y

    x0 = max(0, min(w - crop_w, cx - crop_w // 2))
    y0 = max(0, min(h - crop_h, cy - crop_h // 2))
    patch = Image.fromarray(comp_bg[y0 : y0 + crop_h, x0 : x0 + crop_w])
    return np.array(patch.resize((zoom_w, zoom_h), Image.Resampling.NEAREST), dtype=np.uint8)


def build_compare_presets_sheet(
    items: list[tuple[str, dict[str, np.ndarray]]],
    bg_path: Path,
    out_path: Path,
) -> None:
    cell_w, cell_h = 432, 576
    pad = 16
    header_h = 34
    cols = len(PRESET_NAMES)
    sheet_w = pad + cols * (cell_w + pad)
    sheet_h = pad + len(items) * 2 * (cell_h + header_h + pad)

    canvas = Image.new("RGB", (sheet_w, sheet_h), (12, 15, 22))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    vn_bg_full = None

    for idx, (name, preset_map) in enumerate(items):
        sample_rgba = preset_map[PRESET_NAMES[0]]
        h, w = sample_rgba.shape[:2]
        if vn_bg_full is None or vn_bg_full.shape[:2] != (h, w):
            vn_bg_full = prepare_bg_crop(bg_path, w, h)

        y_far = pad + (idx * 2) * (cell_h + header_h + pad)
        y_zoom = pad + (idx * 2 + 1) * (cell_h + header_h + pad)

        draw.text((pad, y_far), f"[{idx + 1}] {name} — Full View (VN Dark BG)", fill=(230, 236, 248), font=font)
        draw.text((pad, y_zoom), f"[{idx + 1}] {name} — 2.5x Edge Zoom (VN Dark BG)", fill=(160, 185, 220), font=font)

        for c_idx, p_name in enumerate(PRESET_NAMES):
            x0 = pad + c_idx * (cell_w + pad)
            comp = composite_on_bg(preset_map[p_name], vn_bg_full)
            far_thumb = np.array(Image.fromarray(comp).resize((cell_w, cell_h), Image.Resampling.LANCZOS))
            zoom_thumb = find_edge_zoom_crop(preset_map[p_name], comp, cell_w, cell_h)

            draw.text((x0, y_far + 16), PRESET_LABELS[p_name], fill=(150, 210, 195), font=font)
            draw.text((x0, y_zoom + 16), PRESET_LABELS[p_name], fill=(150, 210, 195), font=font)
            canvas.paste(Image.fromarray(far_thumb), (x0, y_far + header_h))
            canvas.paste(Image.fromarray(zoom_thumb), (x0, y_zoom + header_h))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, "PNG")


def main() -> int:
    parser = argparse.ArgumentParser(description="Remove white BG from Google Flow exports with dark-BG edge blending.")
    parser.add_argument("--input", required=True, help="Input file or directory")
    parser.add_argument("--output", required=True, help="Output directory for RGBA PNGs")
    parser.add_argument("--files", default="", help="Comma-separated filenames inside --input dir")
    parser.add_argument("--model", default="", help="Optional path to isnetis.onnx")
    parser.add_argument("--preset", choices=PRESET_NAMES, default="v2_choke1px", help="Edge preset (default: v2_choke1px)")
    parser.add_argument("--compare-presets", action="store_true", help="Output all 3 presets and a comparison sheet")
    parser.add_argument("--proof-sheet", default="", help="Comparison sheet output PNG path")
    parser.add_argument("--bg", default="", help="Optional dark background image for proof sheet")
    args = parser.parse_args()

    model_path = Path(args.model) if args.model else find_default_model()
    sess = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])

    in_path = Path(args.input)
    out_dir = Path(args.output)
    out_dir.mkdir(parents=True, exist_ok=True)

    if in_path.is_file():
        targets = [in_path]
    elif args.files.strip():
        names = [n.strip() for n in args.files.split(",") if n.strip()]
        targets = [in_path / n for n in names]
    else:
        targets = sorted(
            [p for p in in_path.iterdir() if p.is_file() and p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}]
        )

    written_outputs: list[Path] = []
    compare_rows: list[tuple[str, dict[str, np.ndarray]]] = []
    for idx, src in enumerate(targets, 1):
        if not src.exists():
            print(f"[remove-bg] MISSING: {src}", file=sys.stderr)
            return 1
        orig_rgb = np.array(Image.open(src).convert("RGB"), dtype=np.uint8)
        raw_alpha = infer_isnetis_alpha(sess, orig_rgb)
        fg_bin = build_clean_fg_mask(orig_rgb, raw_alpha)

        if args.compare_presets:
            preset_map: dict[str, np.ndarray] = {}
            for p_name in PRESET_NAMES:
                rgba = apply_preset(orig_rgb, raw_alpha, fg_bin, p_name)
                p_dir = out_dir / p_name
                p_dir.mkdir(parents=True, exist_ok=True)
                p_out = p_dir / f"{src.stem}.png"
                Image.fromarray(rgba, mode="RGBA").save(p_out, "PNG")
                written_outputs.append(p_out)
                preset_map[p_name] = rgba
            compare_rows.append((src.name, preset_map))
            print(f"[{idx}/{len(targets)}] {src.name} -> {len(PRESET_NAMES)} presets generated")
        else:
            rgba = apply_preset(orig_rgb, raw_alpha, fg_bin, args.preset)
            dest = out_dir / f"{src.stem}.png"
            Image.fromarray(rgba, mode="RGBA").save(dest, "PNG")
            written_outputs.append(dest)
            fg_pct = float(np.mean(rgba[..., 3] > 128) * 100.0)
            print(f"[{idx}/{len(targets)}] {src.name} -> {dest.name} ({args.preset}, fg={fg_pct:.1f}%)")

    if args.compare_presets:
        sheet_path = Path(args.proof_sheet) if args.proof_sheet else out_dir / "smoke_3versions_compare.png"
        bg_opt = Path(args.bg) if args.bg else Path("")
        build_compare_presets_sheet(compare_rows, bg_opt, sheet_path)
        written_outputs.append(sheet_path)
        print(f"[remove-bg] 3-version compare sheet saved: {sheet_path}")

    runtime.write_receipt(
        out_dir=out_dir.resolve(),
        job_id=f"remove-bg-{args.preset}",
        tool_id="remove-bg",
        entry_path=Path(__file__).resolve(),
        inputs=[p.resolve() for p in targets],
        outputs=[p.resolve() for p in written_outputs],
        metrics={"preset": args.preset, "inputCount": len(targets), "outputCount": len(written_outputs)},
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
