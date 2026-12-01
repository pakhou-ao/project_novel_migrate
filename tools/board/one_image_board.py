"""Minimal dark-theme 1-image evaluation board renderer ('board' Shared Utility).

Design principles:
  - Matches Character Baseline Viewer minimal dark aesthetic (#0f1115 / #171a21).
  - Enforces short titles (<= 40 chars), mandatory generation environment banner (Model, Aspect, etc.),
    and readable full-length prompt blocks (no tiny unreadable text on mobile).
  - Supports 3 modes: 'gallery' (minimal card wall), 'flow' (input refs -> output + full prompt),
    and 'matrix' (X x Y parameter/style control table with ==diff== highlights).
  - Dual output: bounded '_full.{png|jpg}' + mobile '_phone.jpg' (<= 1440px wide, <= 1.8 MB).
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Sequence

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# Minimal Dark Palette & Large Readable Typography
# ---------------------------------------------------------------------------

BG_CANVAS = (15, 17, 21)       # #0f1115
BG_SURFACE = (23, 26, 33)      # #171a21
BG_FRAME = (30, 34, 43)        # #1e222b
BG_AXIS = (28, 33, 44)         # #1c212c
BORDER = (44, 51, 66)          # #2c3342
TEXT_MAIN = (243, 244, 246)    # #f3f4f6
TEXT_MUTED = (148, 163, 184)   # #94a3b8
ARROW_COL = (125, 211, 252)    # #7dd3fc

HL_BG = (78, 52, 12)           # Warm dark amber highlight
HL_INK = (254, 240, 138)       # Crisp bright yellow text

ENV_PILL_BG = (30, 41, 59)
ENV_PILL_INK = (226, 232, 240)
MODEL_PILL_BG = (226, 232, 240)
MODEL_PILL_INK = (15, 17, 21)

BADGE_STYLES: dict[str, tuple[tuple[int, int, int], tuple[int, int, int]]] = {
    "ok": ((20, 83, 45), (187, 247, 208)),
    "warn": ((113, 63, 18), (254, 240, 138)),
    "fail": ((127, 29, 29), (254, 202, 202)),
    "info": ((30, 58, 138), (191, 219, 254)),
}

TAG_PALETTE: list[tuple[tuple[int, int, int], tuple[int, int, int]]] = [
    ((30, 58, 138), (191, 219, 254)),
    ((20, 83, 45), (187, 247, 208)),
    ((88, 28, 135), (233, 213, 255)),
    ((124, 45, 18), (254, 215, 170)),
    ((131, 24, 67), (251, 207, 232)),
]

MAX_TITLE_CHARS = 40


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        ["msjhbd.ttc", "msjh.ttc", "NotoSansCJK-Bold.ttc", "arialbd.ttf", "DejaVuSans-Bold.ttf"]
        if bold
        else ["msjh.ttc", "mingliu.ttc", "NotoSansCJK-Regular.ttc", "arial.ttf", "DejaVuSans.ttf"]
    )
    for name in candidates:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


# ---------------------------------------------------------------------------
# Data Models
# ---------------------------------------------------------------------------

ImageSource = Path | str | Image.Image | Sequence[Path | str | Image.Image] | None


@dataclass
class CellSpec:
    image: ImageSource = None
    title: str = ""
    subtitle: str = ""
    badge: str = ""
    badge_tone: str = "info"
    rescale_mode: str = "contain"


@dataclass
class FlowRow:
    row_label: str
    stages: list[CellSpec | ImageSource] = field(default_factory=list)
    prompt: str = ""
    badge: str = ""
    badge_tone: str = "info"


@dataclass
class DualOutput:
    full_path: Path
    phone_path: Path
    full_wh: tuple[int, int]
    phone_wh: tuple[int, int]
    full_kb: float
    phone_kb: float


def validate_short_title(title: str) -> str:
    clean = " ".join(str(title).strip().split())
    if not clean:
        raise ValueError("Board 'title' is required.")
    if len(clean) > MAX_TITLE_CHARS:
        raise ValueError(
            f"Board title too long ({len(clean)} chars > max {MAX_TITLE_CHARS}). Keep title short and put details in environment/prompt."
        )
    return clean


def validate_environment(env: dict[str, Any] | None) -> list[tuple[str, str, bool]]:
    if not env or not isinstance(env, dict) or not str(env.get("model", "")).strip():
        raise ValueError("Board 'environment' dict with non-empty 'model' is required (e.g. {'model': 'Seedream 5.5 Edit'}).")
    pills: list[tuple[str, str, bool]] = [("MODEL", str(env["model"]).strip(), True)]
    for k, v in env.items():
        if k == "model" or v is None or str(v).strip() == "":
            continue
        pills.append((k.upper(), str(v).strip(), False))
    return pills


# ---------------------------------------------------------------------------
# Image Helpers & Inline Inspection Ops
# ---------------------------------------------------------------------------


def load_rgb_image(src: Path | str | Image.Image, bg: tuple[int, int, int] = BG_FRAME) -> Image.Image:
    if isinstance(src, Image.Image):
        im = src.copy()
    else:
        p = Path(src)
        if not p.exists():
            raise FileNotFoundError(f"Image not found: {p}")
        im = Image.open(p)
    if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
        rgba = im.convert("RGBA")
        canvas = Image.new("RGBA", rgba.size, (*bg, 255))
        return Image.alpha_composite(canvas, rgba).convert("RGB")
    return im.convert("RGB")


def _missing_placeholder(w: int, h: int, label: str = "PENDING") -> Image.Image:
    im = Image.new("RGB", (max(32, w), max(32, h)), BG_FRAME)
    d = ImageDraw.Draw(im)
    f = load_font(max(20, min(32, w // 12)), bold=True)
    bb = d.textbbox((0, 0), label, font=f)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    d.text(((w - tw) // 2, (h - th) // 2), label, font=f, fill=TEXT_MUTED)
    return im


def smart_rescale(
    img: Image.Image,
    target_w: int,
    target_h: int,
    mode: str = "contain",
    bg: tuple[int, int, int] = BG_FRAME,
) -> Image.Image:
    tw, th = max(16, int(target_w)), max(16, int(target_h))
    src = img.convert("RGB")
    sw, sh = src.size
    if sw == tw and sh == th:
        return src
    if mode == "cover":
        scale = max(tw / sw, th / sh)
        nw, nh = max(1, round(sw * scale)), max(1, round(sh * scale))
        rs = src.resize((nw, nh), Image.Resampling.LANCZOS)
        x0, y0 = max(0, (nw - tw) // 2), max(0, (nh - th) // 2)
        return rs.crop((x0, y0, x0 + tw, y0 + th))
    scale = min(tw / sw, th / sh)
    nw, nh = max(1, round(sw * scale)), max(1, round(sh * scale))
    rs = src.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (tw, th), bg)
    canvas.paste(rs, ((tw - rs.width) // 2, (th - rs.height) // 2))
    return canvas


def tile_mini_grid(images: Sequence[Path | str | Image.Image], target_w: int, target_h: int, gap: int = 8) -> Image.Image:
    imgs = [load_rgb_image(x) for x in images]
    if not imgs:
        return _missing_placeholder(target_w, target_h, "EMPTY")
    if len(imgs) == 1:
        return smart_rescale(imgs[0], target_w, target_h)
    cols = 2 if len(imgs) <= 4 else 3
    rows = math.ceil(len(imgs) / cols)
    sub_w = max(24, (target_w - gap * (cols + 1)) // cols)
    sub_h = max(24, (target_h - gap * (rows + 1)) // rows)
    canvas = Image.new("RGB", (target_w, target_h), BG_FRAME)
    for idx, im in enumerate(imgs):
        r, c = divmod(idx, cols)
        tile = smart_rescale(im, sub_w, sub_h)
        canvas.paste(tile, (gap + c * (sub_w + gap), gap + r * (sub_h + gap)))
    return canvas


def make_overlay_compare(
    img_a: Path | str | Image.Image,
    img_b: Path | str | Image.Image,
    mode: str = "split",
    alpha: float = 0.5,
    split_ratio: float = 0.5,
) -> Image.Image:
    a = load_rgb_image(img_a)
    b = load_rgb_image(img_b)
    if b.size != a.size:
        b = smart_rescale(b, a.width, a.height)
    if mode == "split":
        out = a.copy()
        sx = max(1, min(a.width - 1, int(round(a.width * split_ratio))))
        out.paste(b.crop((sx, 0, b.width, b.height)), (sx, 0))
        ImageDraw.Draw(out).line([(sx, 0), (sx, a.height)], fill=(250, 204, 21), width=max(3, a.width // 200))
        return out
    arr_a = np.asarray(a, dtype=np.float32)
    arr_b = np.asarray(b, dtype=np.float32)
    if mode == "diff_heatmap":
        diff = np.abs(arr_a - arr_b).mean(axis=-1)
        norm = np.clip(diff / 64.0, 0.0, 1.0)
        base = arr_a.mean(axis=-1) * 0.35
        heat = np.zeros_like(arr_a)
        heat[..., 0] = np.clip(base + 240.0 * norm, 0, 255)
        heat[..., 1] = np.clip(base + 140.0 * norm * (1.0 - norm) * 4.0, 0, 255)
        heat[..., 2] = np.clip(base * (1.0 - norm * 0.8), 0, 255)
        return Image.fromarray(heat.astype(np.uint8), "RGB")
    if mode == "checker":
        tile = max(16, min(a.width, a.height) // 10)
        yy, xx = np.mgrid[0 : a.height, 0 : a.width]
        mask = (((xx // tile) + (yy // tile)) % 2 == 0)[..., None]
        return Image.fromarray(np.clip(np.where(mask, arr_a, arr_b), 0, 255).astype(np.uint8), "RGB")
    t = max(0.0, min(1.0, float(alpha)))
    return Image.fromarray(np.clip((1.0 - t) * arr_a + t * arr_b, 0, 255).astype(np.uint8), "RGB")


def make_mask_overlay(
    base_img: Path | str | Image.Image,
    mask_img: Path | str | Image.Image,
    tint: tuple[int, int, int] = (244, 63, 94),
    alpha: float = 0.42,
) -> Image.Image:
    base = load_rgb_image(base_img)
    m = Image.open(mask_img).convert("L") if not isinstance(mask_img, Image.Image) else mask_img.convert("L")
    if m.size != base.size:
        m = m.resize(base.size, Image.Resampling.NEAREST)
    b_arr = np.asarray(base, dtype=np.float32)
    m_arr = (np.asarray(m, dtype=np.float32) / 255.0)[..., None] * max(0.0, min(1.0, alpha))
    out = b_arr * (1.0 - m_arr) + np.array(tint, dtype=np.float32).reshape((1, 1, 3)) * m_arr
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")


def make_zoom_crop(
    img: Path | str | Image.Image,
    box_norm: tuple[float, float, float, float] = (0.25, 0.05, 0.75, 0.40),
) -> Image.Image:
    im = load_rgb_image(img)
    x0 = max(0, min(im.width - 2, int(round(im.width * box_norm[0]))))
    y0 = max(0, min(im.height - 2, int(round(im.height * box_norm[1]))))
    x1 = max(x0 + 2, min(im.width, int(round(im.width * box_norm[2]))))
    y1 = max(y0 + 2, min(im.height, int(round(im.height * box_norm[3]))))
    return im.crop((x0, y0, x1, y1))


def compute_smart_cell_size(
    n_cols: int,
    n_rows: int,
    aspect_ratio: float = 3.0 / 4.0,
    preferred_cell_w: int = 480,
    max_canvas_w: int = 3800,
    max_canvas_h: int = 6400,
    max_megapixels: float = 24.0,
    reserved_w: int = 60,
    reserved_h: int = 280,
    col_overhead_w: int = 24,
    row_overhead_h: int = 110,
) -> tuple[int, int]:
    cols, rows = max(1, n_cols), max(1, n_rows)
    ar = max(0.3, min(3.0, float(aspect_ratio)))
    w_by_canvas = (max_canvas_w - reserved_w - cols * col_overhead_w) / cols
    h_by_canvas = (max_canvas_h - reserved_h - rows * row_overhead_h) / rows
    cell_w = min(float(preferred_cell_w), w_by_canvas, h_by_canvas * ar)
    max_px = max_megapixels * 1_000_000.0
    for _ in range(8):
        est_w = reserved_w + cols * (cell_w + col_overhead_w)
        est_h = reserved_h + rows * (cell_w / ar + row_overhead_h)
        if est_w * est_h <= max_px:
            break
        cell_w *= math.sqrt(max_px / max(1.0, est_w * est_h)) * 0.97
    fw = max(220, int(round(cell_w)))
    fh = max(160, int(round(fw / ar)))
    return fw, fh


# ---------------------------------------------------------------------------
# Text Wrapping & Rich Prompt Drawing (Large Mobile-First Sizes)
# ---------------------------------------------------------------------------


def _tokenize(para: str) -> list[str]:
    tokens: list[str] = []
    buf = ""
    for ch in para:
        if ch.isascii() and (ch.isalnum() or ch in "#_./:-'\"=()[]+%"):
            buf += ch
        else:
            if buf:
                tokens.append(buf)
                buf = ""
            tokens.append(ch)
    if buf:
        tokens.append(buf)
    return tokens


def wrap_text_px(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_w: int,
    max_lines: int | None = None,
) -> list[str]:
    if not text:
        return []
    lines: list[str] = []
    for para in str(text).splitlines():
        if not para.strip():
            lines.append("")
            continue
        cur = ""
        for tok in _tokenize(para):
            cand = cur + tok
            bb = draw.textbbox((0, 0), cand, font=font)
            if (bb[2] - bb[0]) <= max_w or not cur:
                if not cur and (bb[2] - bb[0]) > max_w:
                    sub = ""
                    for ch in tok:
                        sc = sub + ch
                        sbb = draw.textbbox((0, 0), sc, font=font)
                        if (sbb[2] - sbb[0]) <= max_w or not sub:
                            sub = sc
                        else:
                            lines.append(sub)
                            sub = ch
                    cur = sub
                else:
                    cur = cand
            else:
                lines.append(cur.rstrip())
                cur = tok.lstrip() if tok == " " else tok
        if cur.strip():
            lines.append(cur.rstrip())
    if max_lines is not None and len(lines) > max_lines:
        lines = lines[:max_lines]
        if lines[-1]:
            lines[-1] = lines[-1][:-1] + "…"
    return lines


def draw_pill(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    fill: tuple[int, int, int],
    ink: tuple[int, int, int],
    pad_x: int = 16,
    pad_y: int = 8,
) -> tuple[int, int]:
    x, y = xy
    bb = draw.textbbox((0, 0), text, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    rw, rh = tw + 2 * pad_x, th + 2 * pad_y
    draw.rounded_rectangle([x, y, x + rw, y + rh], radius=rh // 2, fill=fill)
    draw.text((x + pad_x, y + pad_y - bb[1] // 2), text, font=font, fill=ink)
    return rw, rh


def draw_rich_prompt_block(
    draw: ImageDraw.ImageDraw,
    x0: int,
    y0: int,
    max_w: int,
    text: str,
    font_size: int = 26,
    line_h: int = 38,
    dry_run: bool = False,
) -> int:
    """Render full-length prompt supporting ==highlighted diff== spans with large readable text."""
    if not text.strip():
        return 0
    f_reg = load_font(font_size, bold=False)
    f_hl = load_font(font_size, bold=True)
    cur_y = y0

    for para in text.strip().splitlines():
        if not para.strip():
            cur_y += line_h // 2
            continue
        segments: list[tuple[bool, str]] = []
        parts = para.split("==")
        for idx, part in enumerate(parts):
            if not part:
                continue
            is_hl = (idx % 2 == 1) and (len(parts) > 2)
            for tok in _tokenize(part):
                segments.append((is_hl, tok))

        cur_x = x0
        for is_hl, tok in segments:
            font = f_hl if is_hl else f_reg
            bb = draw.textbbox((0, 0), tok, font=font)
            tw = bb[2] - bb[0]
            if tok == " " and cur_x == x0:
                continue
            if cur_x > x0 and (cur_x + tw > x0 + max_w):
                cur_y += line_h
                cur_x = x0
                if tok == " ":
                    continue
            if not dry_run:
                if is_hl:
                    draw.rounded_rectangle([cur_x - 3, cur_y - 2, cur_x + tw + 3, cur_y + font_size + 8], radius=6, fill=HL_BG)
                    draw.text((cur_x, cur_y), tok, font=font, fill=HL_INK)
                else:
                    draw.text((cur_x, cur_y), tok, font=font, fill=TEXT_MAIN)
            cur_x += tw
        cur_y += line_h
    return cur_y - y0


def measure_and_draw_top_chrome(
    canvas: Image.Image | None,
    draw: ImageDraw.ImageDraw,
    width: int,
    title: str,
    env_pills: Sequence[tuple[str, str, bool]],
    shared_prompt: str,
    ref_images: Sequence[dict[str, Any]],
    base_dir: Path | None,
    dry_run: bool = False,
) -> int:
    pad = 36
    f_title = load_font(56, bold=True)
    f_pill = load_font(30, bold=True)
    f_sec = load_font(30, bold=True)
    f_cap = load_font(26, bold=False)

    cur_y = 32
    if not dry_run:
        draw.text((pad, cur_y), title, font=f_title, fill=TEXT_MAIN)
    cur_y += 78

    # Environment pills (wrapping cleanly)
    px = pad
    row_h = 56
    for k, v, is_primary in env_pills:
        label = f"{k}: {v}"
        bb = draw.textbbox((0, 0), label, font=f_pill)
        pw = (bb[2] - bb[0]) + 40
        if px > pad and px + pw > width - pad:
            cur_y += row_h + 12
            px = pad
        if not dry_run:
            fill = MODEL_PILL_BG if is_primary else ENV_PILL_BG
            ink = MODEL_PILL_INK if is_primary else ENV_PILL_INK
            w_drawn, _ = draw_pill(draw, (px, cur_y), label, f_pill, fill, ink, pad_x=20, pad_y=10)
            px += w_drawn + 14
        else:
            px += pw + 14
    cur_y += row_h + 26

    if not dry_run:
        draw.line([(pad, cur_y), (width - pad, cur_y)], fill=BORDER, width=2)
    cur_y += 24

    # Reference images strip (auto-wrapping rows so >6 refs never clip!)
    if ref_images:
        max_per_row = max(2, min(5, (width - 2 * pad + 16) // 300))
        card_w = min(310, (width - 2 * pad - (max_per_row - 1) * 16) // max_per_row)
        thumb_w = card_w - 24
        thumb_h = int(round(thumb_w * 1.18))
        card_h = 60 + thumb_h + 48
        n_ref_rows = math.ceil(len(ref_images) / max_per_row)
        box_h = 64 + n_ref_rows * (card_h + 16) + 14
        if not dry_run and canvas is not None:
            draw.rounded_rectangle([pad, cur_y, width - pad, cur_y + box_h], radius=14, fill=BG_SURFACE, outline=BORDER, width=1)
            draw.text((pad + 22, cur_y + 16), "REFERENCE INPUTS", font=f_sec, fill=TEXT_MUTED)
            for idx, r in enumerate(ref_images):
                rr, rc = divmod(idx, max_per_row)
                cx = pad + 22 + rc * (card_w + 16)
                cy = cur_y + 60 + rr * (card_h + 16)
                draw.rounded_rectangle([cx, cy, cx + card_w, cy + card_h], radius=10, fill=BG_FRAME, outline=BORDER, width=1)
                tfill, tink = TAG_PALETTE[idx % len(TAG_PALETTE)]
                tag_txt = str(r.get("tag", f"Image {idx + 1}"))
                draw_pill(draw, (cx + 12, cy + 10), tag_txt, f_cap, tfill, tink, pad_x=14, pad_y=5)
                src = r.get("image")
                if isinstance(src, str) and base_dir and not Path(src).is_absolute():
                    src = base_dir / src
                try:
                    im = smart_rescale(load_rgb_image(src), thumb_w, thumb_h) if src is not None else _missing_placeholder(thumb_w, thumb_h)
                except FileNotFoundError:
                    im = _missing_placeholder(thumb_w, thumb_h, "MISSING")
                canvas.paste(im, (cx + 12, cy + 54))
                cap = str(r.get("caption", "")).strip()
                if cap:
                    lines = wrap_text_px(draw, cap, f_cap, thumb_w, max_lines=1)
                    if lines:
                        draw.text((cx + 12, cy + 58 + thumb_h), lines[0], font=f_cap, fill=TEXT_MUTED)
        cur_y += box_h + 22

    # Shared Prompt Box (Full real-length prompt in large crisp font!)
    if shared_prompt.strip():
        inner_w = width - 2 * pad - 48
        p_h = draw_rich_prompt_block(draw, pad + 24, 0, inner_w, shared_prompt, font_size=32, line_h=46, dry_run=True)
        box_h = 66 + p_h + 24
        if not dry_run:
            draw.rounded_rectangle([pad, cur_y, width - pad, cur_y + box_h], radius=14, fill=BG_SURFACE, outline=BORDER, width=1)
            draw.text((pad + 24, cur_y + 16), "SHARED PROMPT TEMPLATE (黃字 ==Diff== 為控制變數)", font=f_sec, fill=TEXT_MUTED)
            draw_rich_prompt_block(draw, pad + 24, cur_y + 64, inner_w, shared_prompt, font_size=32, line_h=46, dry_run=False)
        cur_y += box_h + 26

    return cur_y


# ---------------------------------------------------------------------------
# Cell Coercion & Card Drawing (Minimal Character Baseline Style)
# ---------------------------------------------------------------------------


def _resolve_inline_op(spec: dict[str, Any], base_dir: Path | None) -> Image.Image:
    def _p(val: str) -> Path:
        p = Path(val)
        return p if p.is_absolute() or base_dir is None else (base_dir / p)

    op = spec.get("op")
    if op == "overlay":
        return make_overlay_compare(_p(spec["a"]), _p(spec["b"]), mode=spec.get("mode", "split"), alpha=float(spec.get("alpha", 0.5)))
    if op == "mask_overlay":
        return make_mask_overlay(_p(spec["base"]), _p(spec["mask"]), alpha=float(spec.get("alpha", 0.42)))
    if op == "zoom":
        box = tuple(float(v) for v in spec.get("box_norm", (0.25, 0.05, 0.75, 0.40)))
        return make_zoom_crop(_p(spec["image"]), box_norm=(box[0], box[1], box[2], box[3]))
    if op == "mini_grid":
        imgs = [load_rgb_image(_p(x)) for x in spec.get("images", [])]
        return tile_mini_grid(imgs, int(spec.get("w", 480)), int(spec.get("h", 640)))
    raise ValueError(f"Unsupported inline op: {op}")


def _coerce_cell(raw: Any, base_dir: Path | None = None) -> CellSpec:
    if isinstance(raw, CellSpec):
        return raw
    if isinstance(raw, dict) and "op" not in raw:
        img_val = raw.get("image")
        if isinstance(img_val, dict) and "op" in img_val:
            img_val = _resolve_inline_op(img_val, base_dir)
        elif isinstance(img_val, str) and base_dir is not None and not Path(img_val).is_absolute():
            img_val = base_dir / img_val
        elif isinstance(img_val, list):
            img_val = [
                (_resolve_inline_op(x, base_dir) if isinstance(x, dict) and "op" in x else (base_dir / x if isinstance(x, str) and base_dir and not Path(x).is_absolute() else x))
                for x in img_val
            ]
        return CellSpec(
            image=img_val,
            title=str(raw.get("title") or raw.get("caption") or "").strip(),
            subtitle=str(raw.get("subtitle", "")).strip(),
            badge=str(raw.get("badge", "")).strip(),
            badge_tone=str(raw.get("badge_tone", "info")),
            rescale_mode=str(raw.get("rescale_mode", "contain")),
        )
    if isinstance(raw, dict) and "op" in raw:
        return CellSpec(image=_resolve_inline_op(raw, base_dir))
    if isinstance(raw, str) and base_dir is not None and not Path(raw).is_absolute():
        return CellSpec(image=base_dir / raw)
    return CellSpec(image=raw)


def _measure_row_meta_height(draw: ImageDraw.ImageDraw, cells: Sequence[CellSpec], img_w: int) -> int:
    f_title = load_font(34, bold=True)
    f_sub = load_font(27, bold=False)
    max_h = 0
    for c in cells:
        if not (c.title or c.subtitle or c.badge):
            continue
        h = 20
        if c.badge:
            h += 48
        if c.title:
            t_lines = wrap_text_px(draw, c.title, f_title, img_w - 8, max_lines=2)
            h += len(t_lines) * 44
        if c.subtitle:
            s_lines = wrap_text_px(draw, c.subtitle, f_sub, img_w - 8, max_lines=3)
            h += 8 + len(s_lines) * 36
        h += 18
        max_h = max(max_h, h)
    return max_h


def _draw_minimal_card(
    canvas: Image.Image,
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    cell: CellSpec,
    img_w: int,
    img_h: int,
    pad: int,
) -> None:
    x0, y0, x1, y1 = box
    draw.rounded_rectangle([x0, y0, x1, y1], radius=14, fill=BG_SURFACE, outline=BORDER, width=1)
    if cell.image is None:
        rendered = _missing_placeholder(img_w, img_h)
    elif isinstance(cell.image, (list, tuple)):
        rendered = tile_mini_grid(list(cell.image), img_w, img_h)
    else:
        try:
            rendered = smart_rescale(load_rgb_image(cell.image), img_w, img_h, mode=cell.rescale_mode)
        except FileNotFoundError:
            rendered = _missing_placeholder(img_w, img_h, "MISSING")

    ix, iy = x0 + pad, y0 + pad
    canvas.paste(rendered, (ix, iy))

    ty = iy + img_h + 16
    f_badge = load_font(25, bold=True)
    f_title = load_font(34, bold=True)
    f_sub = load_font(27, bold=False)

    if cell.badge:
        bfill, bink = BADGE_STYLES.get(cell.badge_tone, BADGE_STYLES["info"])
        _, bh = draw_pill(draw, (ix + 2, ty), cell.badge, f_badge, bfill, bink, pad_x=16, pad_y=6)
        ty += bh + 10
    if cell.title:
        if "==" in cell.title:
            ty += draw_rich_prompt_block(draw, ix + 2, ty, img_w - 6, cell.title, font_size=31, line_h=42, dry_run=False)
        else:
            for ln in wrap_text_px(draw, cell.title, f_title, img_w - 6, max_lines=2):
                draw.text((ix + 2, ty), ln, font=f_title, fill=TEXT_MAIN)
                ty += 44
    if cell.subtitle:
        ty += 6
        if "==" in cell.subtitle:
            draw_rich_prompt_block(draw, ix + 2, ty, img_w - 6, cell.subtitle, font_size=27, line_h=36, dry_run=False)
        else:
            for ln in wrap_text_px(draw, cell.subtitle, f_sub, img_w - 6, max_lines=3):
                draw.text((ix + 2, ty), ln, font=f_sub, fill=TEXT_MUTED)
                ty += 36


# ---------------------------------------------------------------------------
# Dual Exporter
# ---------------------------------------------------------------------------


def save_dual_outputs(
    canvas: Image.Image,
    out_base: Path | str,
    full_ext: str = "auto",
    max_full_megapixels: float = 26.0,
    phone_max_w: int = 1800,
    phone_target_kb: int = 1800,
) -> DualOutput:
    base = Path(out_base)
    base.parent.mkdir(parents=True, exist_ok=True)
    stem = base.with_suffix("") if base.suffix else base

    full_im = canvas.convert("RGB")
    total_px = full_im.width * full_im.height
    max_px = max_full_megapixels * 1_000_000.0
    if total_px > max_px:
        scale = math.sqrt(max_px / total_px)
        full_im = full_im.resize((max(640, round(full_im.width * scale)), max(480, round(full_im.height * scale))), Image.Resampling.LANCZOS)

    ext = full_ext.lower().lstrip(".")
    if ext == "auto":
        ext = "png" if (full_im.width * full_im.height) <= 4_500_000 else "jpg"
    full_path = stem.parent / f"{stem.name}_full.{ext}"
    if ext == "png":
        full_im.save(full_path, "PNG", optimize=True)
    else:
        full_im.save(full_path, "JPEG", quality=92, optimize=True, progressive=True)

    phone_path = stem.parent / f"{stem.name}_phone.jpg"
    if full_im.width > phone_max_w:
        ph = max(240, round(full_im.height * (phone_max_w / full_im.width)))
        phone_im = full_im.resize((phone_max_w, ph), Image.Resampling.LANCZOS)
    else:
        phone_im = full_im.copy()

    if phone_im.height > 5200:
        sh = 5200 / phone_im.height
        phone_im = phone_im.resize((max(480, round(phone_im.width * sh)), 5200), Image.Resampling.LANCZOS)

    q = 88
    while True:
        phone_im.save(phone_path, "JPEG", quality=q, optimize=True, progressive=True)
        if (phone_path.stat().st_size / 1024.0) <= phone_target_kb or (q <= 70 and phone_im.width <= 960):
            break
        if q > 74:
            q -= 6
        else:
            phone_im = phone_im.resize((round(phone_im.width * 0.88), round(phone_im.height * 0.88)), Image.Resampling.LANCZOS)

    return DualOutput(
        full_path=full_path,
        phone_path=phone_path,
        full_wh=full_im.size,
        phone_wh=phone_im.size,
        full_kb=round(full_path.stat().st_size / 1024.0, 1),
        phone_kb=round(phone_path.stat().st_size / 1024.0, 1),
    )


# ---------------------------------------------------------------------------
# Three Clean Renderers: Gallery, Matrix, Flow
# ---------------------------------------------------------------------------


def render_gallery_board(
    title: str,
    environment: dict[str, Any],
    cards: Sequence[Any],
    out_base: Path | str,
    shared_prompt: str = "",
    cols: int = 4,
    aspect_ratio: float = 3.0 / 4.0,
    preferred_cell_w: int = 460,
    base_dir: Path | None = None,
    **save_opts: Any,
) -> DualOutput:
    """Minimal Character-Viewer style large card grid."""
    short_title = validate_short_title(title)
    env_pills = validate_environment(environment)
    norm_cards = [_coerce_cell(c, base_dir=base_dir) for c in cards]
    if not norm_cards:
        raise ValueError("Gallery board requires non-empty 'cards'.")

    n_cols = max(1, min(cols, len(norm_cards)))
    n_rows = math.ceil(len(norm_cards) / n_cols)
    outer_pad, gap, card_pad = 32, 22, 12
    img_w, img_h = compute_smart_cell_size(n_cols, n_rows, aspect_ratio=aspect_ratio, preferred_cell_w=preferred_cell_w)
    card_w = img_w + 2 * card_pad
    canvas_w = max(1280, 2 * outer_pad + n_cols * card_w + (n_cols - 1) * gap)

    tmp_draw = ImageDraw.Draw(Image.new("RGB", (16, 16), BG_CANVAS))
    top_h = measure_and_draw_top_chrome(None, tmp_draw, canvas_w, short_title, env_pills, shared_prompt, (), base_dir, dry_run=True)

    row_heights: list[int] = []
    for r in range(n_rows):
        row_slice = norm_cards[r * n_cols : (r + 1) * n_cols]
        meta_h = _measure_row_meta_height(tmp_draw, row_slice, img_w)
        row_heights.append(img_h + 2 * card_pad + meta_h)

    canvas_h = top_h + sum(row_heights) + max(0, n_rows - 1) * gap + outer_pad
    canvas = Image.new("RGB", (canvas_w, canvas_h), BG_CANVAS)
    draw = ImageDraw.Draw(canvas)
    measure_and_draw_top_chrome(canvas, draw, canvas_w, short_title, env_pills, shared_prompt, (), base_dir, dry_run=False)

    cy = top_h
    for r in range(n_rows):
        rh = row_heights[r]
        for c in range(n_cols):
            idx = r * n_cols + c
            if idx >= len(norm_cards):
                break
            cx = outer_pad + c * (card_w + gap)
            _draw_minimal_card(canvas, draw, (cx, cy, cx + card_w, cy + rh), norm_cards[idx], img_w, img_h, card_pad)
        cy += rh + gap

    return save_dual_outputs(canvas, out_base, **save_opts)


def render_matrix_board(
    title: str,
    environment: dict[str, Any],
    x_labels: Sequence[str],
    y_labels: Sequence[str],
    grid: Sequence[Sequence[Any]],
    out_base: Path | str,
    shared_prompt: str = "",
    ref_images: Sequence[dict[str, Any]] = (),
    aspect_ratio: float = 3.0 / 4.0,
    preferred_cell_w: int = 460,
    x_axis_name: str = "X",
    y_axis_name: str = "Y",
    base_dir: Path | None = None,
    **save_opts: Any,
) -> DualOutput:
    short_title = validate_short_title(title)
    env_pills = validate_environment(environment)
    if not shared_prompt.strip() and not any("==" in y or len(y) > 20 for y in y_labels):
        raise ValueError("Matrix board requires 'shared_prompt' (or detailed row prompts in y_labels) so prompt context is never missing.")

    n_cols, n_rows = len(x_labels), len(y_labels)
    outer_pad, gap, card_pad = 36, 18, 12
    y_col_w = 400
    x_hdr_h = 98

    img_w, img_h = compute_smart_cell_size(
        n_cols, n_rows, aspect_ratio=aspect_ratio, preferred_cell_w=preferred_cell_w, reserved_w=2 * outer_pad + y_col_w + gap * n_cols
    )
    card_w = img_w + 2 * card_pad
    canvas_w = max(1440, 2 * outer_pad + y_col_w + gap + n_cols * card_w + (n_cols - 1) * gap)

    tmp_draw = ImageDraw.Draw(Image.new("RGB", (16, 16), BG_CANVAS))
    top_h = measure_and_draw_top_chrome(None, tmp_draw, canvas_w, short_title, env_pills, shared_prompt, ref_images, base_dir, dry_run=True)

    coerced_grid: list[list[CellSpec]] = []
    row_heights: list[int] = []
    for r_idx in range(n_rows):
        raw_row = grid[r_idx] if r_idx < len(grid) else []
        c_row = [_coerce_cell(raw_row[c] if c < len(raw_row) else None, base_dir=base_dir) for c in range(n_cols)]
        coerced_grid.append(c_row)
        meta_h = _measure_row_meta_height(tmp_draw, c_row, img_w)
        yl_h = draw_rich_prompt_block(tmp_draw, 0, 0, y_col_w - 40, y_labels[r_idx], font_size=30, line_h=44, dry_run=True) + 44
        row_heights.append(max(img_h + 2 * card_pad + meta_h, yl_h))

    canvas_h = top_h + x_hdr_h + gap + sum(row_heights) + max(0, n_rows - 1) * gap + outer_pad
    canvas = Image.new("RGB", (canvas_w, canvas_h), BG_CANVAS)
    draw = ImageDraw.Draw(canvas)
    measure_and_draw_top_chrome(canvas, draw, canvas_w, short_title, env_pills, shared_prompt, ref_images, base_dir, dry_run=False)

    f_axis = load_font(32, bold=True)
    gy = top_h
    draw.rounded_rectangle([outer_pad, gy, outer_pad + y_col_w, gy + x_hdr_h], radius=12, fill=BG_AXIS, outline=BORDER, width=1)
    draw.text((outer_pad + 20, gy + 28), f"{y_axis_name} \\ {x_axis_name}", font=f_axis, fill=TEXT_MUTED)

    for c_idx, xl in enumerate(x_labels):
        cx = outer_pad + y_col_w + gap + c_idx * (card_w + gap)
        draw.rounded_rectangle([cx, gy, cx + card_w, gy + x_hdr_h], radius=12, fill=BG_AXIS, outline=BORDER, width=1)
        if "==" in xl:
            xl_h = draw_rich_prompt_block(draw, 0, 0, card_w - 32, xl, font_size=29, line_h=38, dry_run=True)
            draw_rich_prompt_block(draw, cx + 16, gy + max(10, (x_hdr_h - xl_h) // 2), card_w - 32, xl, font_size=29, line_h=38, dry_run=False)
        else:
            lines = wrap_text_px(draw, xl, f_axis, card_w - 32, max_lines=2)
            ty = gy + (12 if len(lines) > 1 else 28)
            for ln in lines:
                draw.text((cx + 16, ty), ln, font=f_axis, fill=TEXT_MAIN)
                ty += 38

    ry = gy + x_hdr_h + gap
    for r_idx, yl in enumerate(y_labels):
        rh = row_heights[r_idx]
        draw.rounded_rectangle([outer_pad, ry, outer_pad + y_col_w, ry + rh], radius=14, fill=BG_SURFACE, outline=BORDER, width=1)
        draw_rich_prompt_block(draw, outer_pad + 20, ry + 22, y_col_w - 40, yl, font_size=30, line_h=44, dry_run=False)
        for c_idx in range(n_cols):
            cx = outer_pad + y_col_w + gap + c_idx * (card_w + gap)
            _draw_minimal_card(canvas, draw, (cx, ry, cx + card_w, ry + rh), coerced_grid[r_idx][c_idx], img_w, img_h, card_pad)
        ry += rh + gap

    return save_dual_outputs(canvas, out_base, **save_opts)


def render_flow_board(
    title: str,
    environment: dict[str, Any],
    stage_labels: Sequence[str],
    rows: Sequence[FlowRow | dict[str, Any]],
    out_base: Path | str,
    shared_prompt: str = "",
    ref_images: Sequence[dict[str, Any]] = (),
    aspect_ratio: float = 3.0 / 4.0,
    preferred_cell_w: int = 460,
    prompt_col_w: int = 540,
    base_dir: Path | None = None,
    **save_opts: Any,
) -> DualOutput:
    del prompt_col_w  # Kept for spec backwards compatibility; row prompts render full-width below cards for crisp mobile legibility.
    short_title = validate_short_title(title)
    env_pills = validate_environment(environment)
    norm_rows: list[FlowRow] = []
    for r in rows:
        if isinstance(r, FlowRow):
            norm_rows.append(r)
        else:
            norm_rows.append(
                FlowRow(
                    row_label=str(r.get("row_label", "")),
                    stages=list(r.get("stages", [])),
                    prompt=str(r.get("prompt") or r.get("note") or ""),
                    badge=str(r.get("badge", "")),
                    badge_tone=str(r.get("badge_tone", "info")),
                )
            )

    if not shared_prompt.strip() and not any(r.prompt.strip() for r in norm_rows):
        raise ValueError("Flow board requires 'shared_prompt' or per-row 'prompt' so prompt provenance is clearly displayed.")

    n_stages, n_rows = len(stage_labels), len(norm_rows)
    outer_pad, gap, arrow_w, card_pad = 36, 18, 48, 12
    label_col_w = 290
    x_hdr_h = 96

    img_w, img_h = compute_smart_cell_size(
        n_stages,
        n_rows,
        aspect_ratio=aspect_ratio,
        preferred_cell_w=preferred_cell_w,
        reserved_w=2 * outer_pad + label_col_w + n_stages * arrow_w,
    )
    card_w = img_w + 2 * card_pad
    canvas_w = max(
        1440,
        2 * outer_pad + label_col_w + gap + n_stages * card_w + max(0, n_stages - 1) * arrow_w,
    )
    full_inner_w = canvas_w - 2 * outer_pad

    tmp_draw = ImageDraw.Draw(Image.new("RGB", (16, 16), BG_CANVAS))
    top_h = measure_and_draw_top_chrome(None, tmp_draw, canvas_w, short_title, env_pills, shared_prompt, ref_images, base_dir, dry_run=True)

    coerced_rows: list[list[CellSpec]] = []
    stage_heights: list[int] = []
    prompt_heights: list[int] = []
    for row in norm_rows:
        c_stages = [_coerce_cell(row.stages[s] if s < len(row.stages) else None, base_dir=base_dir) for s in range(n_stages)]
        coerced_rows.append(c_stages)
        meta_h = _measure_row_meta_height(tmp_draw, c_stages, img_w)
        stage_heights.append(img_h + 2 * card_pad + meta_h)
        if row.prompt.strip():
            p_h = draw_rich_prompt_block(tmp_draw, 0, 0, full_inner_w - 48, row.prompt, font_size=31, line_h=45, dry_run=True)
            prompt_heights.append(58 + p_h + 22)
        else:
            prompt_heights.append(0)

    total_rows_h = sum(sh + (14 + ph if ph else 0) for sh, ph in zip(stage_heights, prompt_heights))
    canvas_h = top_h + x_hdr_h + gap + total_rows_h + max(0, n_rows - 1) * (gap + 10) + outer_pad
    canvas = Image.new("RGB", (canvas_w, canvas_h), BG_CANVAS)
    draw = ImageDraw.Draw(canvas)
    measure_and_draw_top_chrome(canvas, draw, canvas_w, short_title, env_pills, shared_prompt, ref_images, base_dir, dry_run=False)

    f_axis = load_font(32, bold=True)
    f_badge = load_font(26, bold=True)
    f_sec = load_font(27, bold=True)
    f_arrow = load_font(38, bold=True)

    gy = top_h
    draw.rounded_rectangle([outer_pad, gy, outer_pad + label_col_w, gy + x_hdr_h], radius=12, fill=BG_AXIS, outline=BORDER, width=1)
    draw.text((outer_pad + 20, gy + 26), "SHOT / CASE", font=f_axis, fill=TEXT_MUTED)

    for s_idx, sl in enumerate(stage_labels):
        sx = outer_pad + label_col_w + gap + s_idx * (card_w + arrow_w)
        draw.rounded_rectangle([sx, gy, sx + card_w, gy + x_hdr_h], radius=12, fill=BG_AXIS, outline=BORDER, width=1)
        lines = wrap_text_px(draw, sl, f_axis, card_w - 32, max_lines=2)
        ty = gy + (12 if len(lines) > 1 else 26)
        for ln in lines:
            draw.text((sx + 16, ty), ln, font=f_axis, fill=TEXT_MAIN)
            ty += 38
        if s_idx < n_stages - 1:
            draw.text((sx + card_w + 10, gy + 22), "→", font=f_arrow, fill=ARROW_COL)

    ry = gy + x_hdr_h + gap
    for r_idx, row in enumerate(norm_rows):
        sh = stage_heights[r_idx]
        ph = prompt_heights[r_idx]
        draw.rounded_rectangle([outer_pad, ry, outer_pad + label_col_w, ry + sh], radius=14, fill=BG_SURFACE, outline=BORDER, width=1)
        ly = ry + 22
        if row.badge:
            bfill, bink = BADGE_STYLES.get(row.badge_tone, BADGE_STYLES["info"])
            _, bh = draw_pill(draw, (outer_pad + 20, ly), row.badge, f_badge, bfill, bink, pad_x=16, pad_y=6)
            ly += bh + 16
        for ln in wrap_text_px(draw, row.row_label, f_axis, label_col_w - 40, max_lines=5):
            draw.text((outer_pad + 20, ly), ln, font=f_axis, fill=TEXT_MAIN)
            ly += 40

        for s_idx in range(n_stages):
            sx = outer_pad + label_col_w + gap + s_idx * (card_w + arrow_w)
            _draw_minimal_card(canvas, draw, (sx, ry, sx + card_w, ry + sh), coerced_rows[r_idx][s_idx], img_w, img_h, card_pad)
            if s_idx < n_stages - 1:
                draw.text((sx + card_w + 10, ry + img_h // 2), "→", font=f_arrow, fill=ARROW_COL)

        if ph:
            py0 = ry + sh + 14
            clean_row_hdr = " · ".join(s.strip() for s in row.row_label.splitlines() if s.strip())
            draw.rounded_rectangle([outer_pad, py0, outer_pad + full_inner_w, py0 + ph], radius=14, fill=BG_SURFACE, outline=BORDER, width=1)
            draw.text((outer_pad + 24, py0 + 14), f"PROMPT — {clean_row_hdr}", font=f_sec, fill=TEXT_MUTED)
            draw_rich_prompt_block(draw, outer_pad + 24, py0 + 54, full_inner_w - 48, row.prompt, font_size=31, line_h=45, dry_run=False)
            ry = py0 + ph + gap + 10
        else:
            ry += sh + gap + 10

    return save_dual_outputs(canvas, out_base, **save_opts)


def build_from_spec(spec_path: Path) -> DualOutput:
    data = json.loads(spec_path.read_text(encoding="utf-8"))
    base_dir = Path(data["base_dir"]) if data.get("base_dir") else spec_path.parent
    mode = data.get("mode", "matrix")
    out_base = Path(data["out_base"])
    if not out_base.is_absolute():
        out_base = spec_path.parent / out_base
    save_opts = {k: data[k] for k in ("full_ext", "max_full_megapixels", "phone_max_w", "phone_target_kb") if k in data}

    if mode == "gallery":
        return render_gallery_board(
            title=data["title"],
            environment=data["environment"],
            cards=data["cards"],
            out_base=out_base,
            shared_prompt=data.get("shared_prompt", ""),
            cols=int(data.get("cols", 4)),
            aspect_ratio=float(data.get("aspect_ratio", 3.0 / 4.0)),
            preferred_cell_w=int(data.get("preferred_cell_w", 460)),
            base_dir=base_dir,
            **save_opts,
        )
    if mode == "matrix":
        return render_matrix_board(
            title=data["title"],
            environment=data["environment"],
            x_labels=data["x_labels"],
            y_labels=data["y_labels"],
            grid=data["grid"],
            out_base=out_base,
            shared_prompt=data.get("shared_prompt", ""),
            ref_images=data.get("ref_images", ()),
            aspect_ratio=float(data.get("aspect_ratio", 3.0 / 4.0)),
            preferred_cell_w=int(data.get("preferred_cell_w", 460)),
            x_axis_name=data.get("x_axis_name", "X"),
            y_axis_name=data.get("y_axis_name", "Y"),
            base_dir=base_dir,
            **save_opts,
        )
    if mode == "flow":
        return render_flow_board(
            title=data["title"],
            environment=data["environment"],
            stage_labels=data["stage_labels"],
            rows=data["rows"],
            out_base=out_base,
            shared_prompt=data.get("shared_prompt", ""),
            ref_images=data.get("ref_images", ()),
            aspect_ratio=float(data.get("aspect_ratio", 3.0 / 4.0)),
            preferred_cell_w=int(data.get("preferred_cell_w", 440)),
            prompt_col_w=int(data.get("prompt_col_w", 540)),
            base_dir=base_dir,
            **save_opts,
        )
    raise ValueError(f"Unknown board mode: {mode}")


def _run_self_test() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        td = Path(tmp)
        p_a, p_b = td / "a.png", td / "b.png"
        Image.new("RGB", (600, 800), (48, 62, 88)).save(p_a)
        Image.new("RGB", (600, 800), (82, 58, 72)).save(p_b)

        res_g = render_gallery_board(
            title="Baseline Roster Smoke",
            environment={"model": "Nano Banana 2.1", "aspect": "3:4"},
            cards=[CellSpec(p_a, title="Sample A", subtitle="Body B_04 · S04"), CellSpec(p_b, title="Sample B", subtitle="Body C_06 · S06")],
            out_base=td / "gallery_test",
        )
        res_m = render_matrix_board(
            title="Style Control Matrix",
            environment={"model": "Nano Banana 2.1", "aspect": "3:4", "batch": "style_v1"},
            shared_prompt="2D cel-shaded anime portrait, crisp linework, ==[LIGHTING]==",
            x_labels=["Soft Rim", "Hard Noon"],
            y_labels=["Line: ==Thin Crisp==", "Line: ==Bold Ink=="],
            grid=[[p_a, p_b], [p_b, p_a]],
            out_base=td / "matrix_test",
        )
        res_f = render_flow_board(
            title="Seedream CG Chain",
            environment={"model": "Seedream 5.5 Edit", "aspect": "3:4"},
            stage_labels=["1. Char Ref", "2. Pose Layout", "3. Output CG"],
            rows=[FlowRow("Shot #01", [p_a, p_b, CellSpec(p_b, title="Pass", badge="OK", badge_tone="ok")], prompt="Keep character face from Image 1, apply camera layout from Image 2, ==warm indoor tungsten lighting==.")],
            out_base=td / "flow_test",
        )
        assert res_g.phone_path.exists() and res_m.phone_path.exists() and res_f.phone_path.exists()
        print(f"[board --self-test] PASS (gallery={res_g.phone_wh}, matrix={res_m.phone_wh}, flow={res_f.phone_wh})")
    return 0


def main() -> int:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
    import runtime  # type: ignore

    parser = argparse.ArgumentParser(description="Minimal dark large-text 1-image evaluation board generator")
    parser.add_argument("--spec", type=Path, help="Path to JSON board spec")
    parser.add_argument("--push-drive", action="store_true", help="Push _phone.jpg output to Google Drive")
    parser.add_argument("--smoke", action="store_true", help="When used with --push-drive, route to 00_smoke_temp/")
    parser.add_argument("--conv", default="", help="Conversation ID folder name for --smoke")
    parser.add_argument("--self-test", action="store_true", help="Run built-in smoke test")
    args = parser.parse_args()

    if args.self_test:
        return _run_self_test()
    if args.spec:
        res = build_from_spec(args.spec)
        runtime.write_receipt(
            out_dir=res.full_path.parent,
            job_id=f"board-{res.full_path.stem}",
            tool_id="board",
            entry_path=Path(__file__).resolve(),
            inputs=[args.spec.resolve()],
            outputs=[res.full_path.resolve(), res.phone_path.resolve()],
            metrics={"full_wh": list(res.full_wh), "phone_wh": list(res.phone_wh), "phone_kb": res.phone_kb},
        )
        if args.push_drive:
            cfg = runtime.load_workspace_config()
            cmd = ["node", "tools/cli.mjs", "drive", "push-review", "--file", str(res.phone_path.resolve())]
            if args.smoke:
                cmd.append("--smoke")
            if args.conv:
                cmd.extend(["--conv", args.conv])
            subprocess.run(cmd, cwd=cfg["rootDir"], check=True)
        print(json.dumps({"full_path": str(res.full_path), "phone_path": str(res.phone_path), "phone_wh": list(res.phone_wh), "phone_kb": res.phone_kb}, ensure_ascii=False))
        return 0
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
