"""Decode V2 Google Flow Export JSON from clipboard or file ('flow-pull' Shared Utility).

Strictly V2-only ('nagi_flow_export_v2') — legacy V1 formats are intentionally unsupported.
Features:
  - Decodes 'succeeded[]' lossless PNGs/images directly into 'targetLocalDir' (or '--out-dir').
  - Writes clean provenance metadata into '<targetDir>/_flow_meta/'.
  - Clearly reports 'failures[]' (FAILED & SKIPPED_UPSTREAM) and writes '<targetDir>/_flow_failures_<batchId>.json'.
  - Supports '--watch' clipboard polling for 1-click hands-free saving across single or multi-part exports.
"""

from __future__ import annotations

import argparse
import base64
import ctypes
import hashlib
import json
import subprocess
import sys
import tempfile
import time
from ctypes import wintypes
from pathlib import Path
from typing import Any

CF_UNICODETEXT = 13


def read_windows_clipboard_text() -> str:
    if sys.platform != "win32":
        raise RuntimeError("Windows clipboard access is only available on win32; pass --input <file.json> instead.")

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = wintypes.BOOL
    user32.IsClipboardFormatAvailable.argtypes = [wintypes.UINT]
    user32.IsClipboardFormatAvailable.restype = wintypes.BOOL
    user32.GetClipboardData.argtypes = [wintypes.UINT]
    user32.GetClipboardData.restype = wintypes.HANDLE

    kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalUnlock.restype = wintypes.BOOL

    if not user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
        return ""

    opened = False
    for _ in range(5):
        if user32.OpenClipboard(None):
            opened = True
            break
        time.sleep(0.05)
    if not opened:
        return ""

    try:
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return ""
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            return ""
        try:
            return ctypes.wstring_at(ptr)
        finally:
            kernel32.GlobalUnlock(handle)
    finally:
        user32.CloseClipboard()


def _safe_rel_path(raw: str, label: str) -> Path:
    norm = str(raw).replace("\\", "/").strip()
    while norm.startswith("./"):
        norm = norm[2:]
    if not norm or norm.startswith("/") or ":" in norm or ".." in norm.split("/"):
        raise ValueError(f"Unsafe or invalid relative {label}: '{raw}'")
    return Path(norm)


def _strip_data_url_prefix(b64_or_data_url: str) -> bytes:
    txt = b64_or_data_url.strip()
    if txt.startswith("data:") and "," in txt:
        txt = txt.split(",", 1)[1]
    return base64.b64decode(txt)


def _resolve_target_out_dir(
    payload: dict[str, Any],
    workspace_root: Path,
    override_out_dir: Path | None = None,
) -> Path:
    if override_out_dir is not None:
        return override_out_dir.resolve()
    rel_target = _safe_rel_path(str(payload.get("targetLocalDir", "")), "targetLocalDir")
    out_dir = (workspace_root / rel_target).resolve()
    if workspace_root.resolve() not in (out_dir, *out_dir.parents):
        raise ValueError(f"Resolved targetLocalDir escapes workspace root: {out_dir}")
    return out_dir


def _meta_file_path(out_dir: Path, batch_id: str, part_index: int, total_parts: int) -> Path:
    return out_dir / "_flow_meta" / f"{batch_id}_part{part_index}of{total_parts}.meta.json"


def _is_already_unpacked(
    payload: dict[str, Any],
    workspace_root: Path,
    override_out_dir: Path | None = None,
) -> bool:
    """Return True if this exact export (matching batchId, part, and exportedAt) is already unpacked."""
    if payload.get("format") != "nagi_flow_export_v2":
        return False
    batch_id = str(payload.get("batchId", "")).strip()
    exported_at = payload.get("exportedAt")
    if not batch_id or not exported_at:
        return False
    out_dir = _resolve_target_out_dir(payload, workspace_root, override_out_dir)
    part_index = int(payload.get("partIndex", 1))
    total_parts = int(payload.get("totalParts", 1))
    meta_path = _meta_file_path(out_dir, batch_id, part_index, total_parts)
    if not meta_path.is_file():
        return False
    try:
        existing = json.loads(meta_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return False
    return existing.get("exportedAt") == exported_at


def _all_parts_present(out_dir: Path, batch_id: str, total_parts: int) -> bool:
    """Return True once every part 1..total_parts has its unpacked meta file."""
    if total_parts < 1:
        return False
    return all(_meta_file_path(out_dir, batch_id, p, total_parts).is_file() for p in range(1, total_parts + 1))


def unpack_v2_payload(
    payload: dict[str, Any],
    workspace_root: Path,
    override_out_dir: Path | None = None,
) -> dict[str, Any]:
    fmt = payload.get("format")
    if fmt != "nagi_flow_export_v2":
        raise ValueError(f"Unsupported export format '{fmt}'. Only 'nagi_flow_export_v2' is supported.")

    batch_id = str(payload.get("batchId", "")).strip()
    if not batch_id:
        raise ValueError("Export JSON missing 'batchId'.")

    out_dir = _resolve_target_out_dir(payload, workspace_root, override_out_dir)

    out_dir.mkdir(parents=True, exist_ok=True)
    part_index = int(payload.get("partIndex", 1))
    total_parts = int(payload.get("totalParts", 1))

    succeeded = payload.get("succeeded")
    failures = payload.get("failures")
    if not isinstance(succeeded, list) or not isinstance(failures, list):
        raise ValueError("Export JSON requires 'succeeded' and 'failures' arrays.")

    saved_files: list[Path] = []
    meta_records: list[dict[str, Any]] = []

    for item in succeeded:
        rel_out = _safe_rel_path(str(item.get("outFile", "")), "outFile")
        dst_file = (out_dir / rel_out).resolve()
        if out_dir not in (dst_file, *dst_file.parents):
            raise ValueError(f"outFile escapes target directory: {rel_out}")
        dst_file.parent.mkdir(parents=True, exist_ok=True)
        img_bytes = _strip_data_url_prefix(str(item["base64"]))
        dst_file.write_bytes(img_bytes)
        saved_files.append(dst_file)
        meta_records.append(
            {
                "id": item.get("id"),
                "outFile": rel_out.as_posix(),
                "aspectRatio": item.get("aspectRatio"),
                "prompt": item.get("prompt"),
                "refs": item.get("refs", []),
                "mimeType": item.get("mimeType", "image/png"),
                "bytes": len(img_bytes),
                "sha256": hashlib.sha256(img_bytes).hexdigest(),
                "meta": item.get("meta"),
            }
        )

    meta_file = _meta_file_path(out_dir, batch_id, part_index, total_parts)
    meta_file.parent.mkdir(parents=True, exist_ok=True)
    meta_file.write_text(
        json.dumps(
            {
                "format": "nagi_flow_export_v2",
                "batchId": batch_id,
                "partIndex": part_index,
                "totalParts": total_parts,
                "exportedAt": payload.get("exportedAt"),
                "summary": payload.get("summary"),
                "items": meta_records,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )
    saved_files.append(meta_file)

    failure_file: Path | None = None
    if failures:
        failure_file = out_dir / f"_flow_failures_{batch_id}.json"
        failure_file.write_text(
            json.dumps(
                {
                    "batchId": batch_id,
                    "exportedAt": payload.get("exportedAt"),
                    "failureCount": len(failures),
                    "failures": failures,
                },
                indent=2,
                ensure_ascii=False,
            )
            + "\n",
            encoding="utf-8",
        )
        saved_files.append(failure_file)

    return {
        "batch_id": batch_id,
        "out_dir": out_dir,
        "part_index": part_index,
        "total_parts": total_parts,
        "saved_images": len(meta_records),
        "failures": failures,
        "failure_file": failure_file,
        "outputs": saved_files,
    }


def _drive_flags(smoke: bool, conv: str) -> list[str]:
    flags: list[str] = []
    if smoke:
        flags.append("--smoke")
    if conv:
        flags.extend(["--conv", conv])
    return flags


def _push_phone_board_to_drive(phone_path: Path, workspace_root: Path, smoke: bool, conv: str) -> None:
    cmd = ["node", "tools/cli.mjs", "drive", "push-review", "--file", str(phone_path.resolve()), *_drive_flags(smoke, conv)]
    subprocess.run(cmd, cwd=workspace_root, check=True)


def _resolve_phone_path_from_spec(spec_path: Path, search_dir: Path) -> Path | None:
    if spec_path.is_file():
        try:
            spec_data = json.loads(spec_path.read_text(encoding="utf-8"))
            raw_base = str(spec_data.get("out_base", "")).strip()
            if raw_base:
                base_path = Path(raw_base)
                if not base_path.is_absolute():
                    base_path = (spec_path.parent / base_path).resolve()
                cand = Path(f"{base_path}_phone.jpg")
                if cand.is_file():
                    return cand
        except (OSError, json.JSONDecodeError):
            pass
    phones = sorted(search_dir.glob("*_phone.jpg"), key=lambda p: p.stat().st_mtime, reverse=True)
    return phones[0] if phones else None


def _build_auto_gallery_spec(out_dir: Path, batch_id: str, total_parts: int) -> Path:
    cards: list[dict[str, Any]] = []
    for p in range(1, total_parts + 1):
        meta_path = _meta_file_path(out_dir, batch_id, p, total_parts)
        if not meta_path.is_file():
            continue
        meta_doc = json.loads(meta_path.read_text(encoding="utf-8"))
        for item in meta_doc.get("items", []):
            rel_file = str(item.get("outFile", "")).strip()
            if not rel_file:
                continue
            img_path = (out_dir / rel_file).resolve()
            cards.append(
                {
                    "image": str(img_path) if img_path.is_file() else None,
                    "title": str(item.get("id") or Path(rel_file).stem)[:40],
                    "subtitle": str(item.get("aspectRatio") or ""),
                    "badge": "OK" if img_path.is_file() else "MISSING",
                    "badge_tone": "ok" if img_path.is_file() else "fail",
                }
            )
    title = f"Flow Batch: {batch_id}"[:40]
    spec_doc = {
        "mode": "gallery",
        "title": title,
        "environment": {"model": "Nano Banana 2.1", "batch": batch_id},
        "cards": cards,
        "out_base": str((out_dir.parent / f"board_{batch_id}").resolve()),
    }
    auto_spec = out_dir.parent / "auto_board_spec.json"
    auto_spec.write_text(json.dumps(spec_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return auto_spec


def _run_board_cli(spec_path: Path, workspace_root: Path, push_drive: bool, smoke: bool, conv: str) -> None:
    cmd = ["node", "tools/cli.mjs", "board", "--spec", str(spec_path.resolve())]
    if push_drive:
        cmd.extend(["--push-drive", *_drive_flags(smoke, conv)])
    subprocess.run(cmd, cwd=workspace_root, check=True)


def _run_auto_board_and_push(
    out_dir: Path,
    batch_id: str,
    total_parts: int,
    workspace_root: Path,
    push_drive: bool,
    smoke: bool,
    conv: str,
) -> None:
    """Render evaluation board for a completed batch and optionally sync _phone.jpg to Drive."""
    parent_dir = out_dir.parent
    setup_script = parent_dir / "setup_and_render.py"
    if setup_script.is_file():
        print(f"[flow-pull] Rendering board via {setup_script.name}...", flush=True)
        subprocess.run([sys.executable, str(setup_script), "--render-board"], cwd=workspace_root, check=True)
        if push_drive:
            phone_path = _resolve_phone_path_from_spec(parent_dir / "board_spec.json", parent_dir)
            if phone_path is None:
                raise FileNotFoundError(f"Rendered _phone.jpg not found in {parent_dir}")
            _push_phone_board_to_drive(phone_path, workspace_root, smoke, conv)
        return

    for cand_spec in (parent_dir / "board_spec.json", out_dir / "board_spec.json"):
        if cand_spec.is_file():
            print(f"[flow-pull] Rendering board via {cand_spec.name}...", flush=True)
            _run_board_cli(cand_spec, workspace_root, push_drive, smoke, conv)
            return

    print(f"[flow-pull] Generating fallback gallery board for '{batch_id}'...", flush=True)
    auto_spec = _build_auto_gallery_spec(out_dir, batch_id, total_parts)
    _run_board_cli(auto_spec, workspace_root, push_drive, smoke, conv)


def _run_self_test() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        ws = Path(tmp)
        mock_png = base64.b64encode(b"\x89PNG\r\n\x1a\nTEST_V2").decode("ascii")

        # 1. Reject legacy/wrong format
        try:
            unpack_v2_payload({"format": "legacy_v1", "items": []}, ws)
            raise AssertionError("Legacy format should have been rejected")
        except ValueError as exc:
            assert "nagi_flow_export_v2" in str(exc)

        # 2. Unpack V2 succeeded + failures report
        payload = {
            "format": "nagi_flow_export_v2",
            "batchId": "smoke_v2_pull",
            "targetLocalDir": "sandbox/pulled_v2",
            "partIndex": 1,
            "totalParts": 1,
            "exportedAt": "2026-11-29T09:00:00Z",
            "summary": {"totalJobs": 3, "succeededCount": 1, "failedCount": 1, "skippedCount": 1},
            "succeeded": [
                {
                    "id": "ok_1",
                    "outFile": "sub/char02_clothed.png",
                    "aspectRatio": "3:4",
                    "prompt": "Clean portrait",
                    "refs": ["dummy.png"],
                    "mimeType": "image/png",
                    "base64": mock_png,
                }
            ],
            "failures": [
                {"id": "bad_1", "outFile": "char01_towel.png", "status": "FAILED", "reason": "Policy block", "attempts": 3},
                {"id": "skip_1", "outFile": "char01_repose.png", "status": "SKIPPED_UPSTREAM", "reason": "Blocked", "attempts": 0, "blockedBy": "bad_1"},
            ],
        }
        res = unpack_v2_payload(payload, ws)
        assert (ws / "sandbox/pulled_v2/sub/char02_clothed.png").is_file()
        assert res["failure_file"] is not None and res["failure_file"].is_file()
        assert _is_already_unpacked(payload, ws) is True
        assert _is_already_unpacked({**payload, "exportedAt": "2026-11-29T09:05:00Z"}, ws) is False

        # 3. Multi-part completion check (1/2 -> False, 2/2 -> True)
        p1 = {
            "format": "nagi_flow_export_v2",
            "batchId": "smoke_multipart",
            "targetLocalDir": "sandbox/pulled_mp",
            "partIndex": 1,
            "totalParts": 2,
            "exportedAt": "2026-11-29T09:10:00Z",
            "succeeded": [{"id": "a", "outFile": "a.png", "aspectRatio": "3:4", "prompt": "p", "refs": [], "base64": mock_png}],
            "failures": [],
        }
        p2 = {**p1, "partIndex": 2, "succeeded": [{"id": "b", "outFile": "b.png", "aspectRatio": "3:4", "prompt": "p", "refs": [], "base64": mock_png}]}
        r1 = unpack_v2_payload(p1, ws)
        assert _all_parts_present(r1["out_dir"], "smoke_multipart", 2) is False
        r2 = unpack_v2_payload(p2, ws)
        assert _all_parts_present(r2["out_dir"], "smoke_multipart", 2) is True

        print(f"[flow-pull --self-test] PASS (saved={res['saved_images']}, failures_logged={len(res['failures'])}, multipart=ok)")
    return 0


def main() -> int:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
    import runtime  # type: ignore

    parser = argparse.ArgumentParser(description="Unpack V2 Google Flow Export JSON from clipboard or file")
    parser.add_argument("--input", type=Path, default=None, help="Optional path to exported V2 JSON file (otherwise reads clipboard)")
    parser.add_argument("--out-dir", type=Path, default=None, help="Optional override directory (defaults to batch targetLocalDir)")
    parser.add_argument("--watch", action="store_true", help="Continuously watch clipboard for new nagi_flow_export_v2 payloads")
    parser.add_argument("--auto-board", action="store_true", help="Automatically render evaluation board once all batch parts arrive")
    parser.add_argument("--push-drive", action="store_true", help="With --auto-board, sync _phone.jpg to Google Drive")
    parser.add_argument("--smoke", action="store_true", help="With --push-drive, route to 00_smoke_temp/")
    parser.add_argument("--conv", default="", help="Conversation ID folder name for --smoke")
    parser.add_argument("--interval", type=float, default=1.2, help="Clipboard poll interval in seconds for --watch")
    parser.add_argument("--self-test", action="store_true", help="Run V2-only self-test")
    args = parser.parse_args()

    if args.self_test:
        return _run_self_test()

    cfg = runtime.load_workspace_config()
    workspace_root = Path(cfg["rootDir"])

    def _process_raw_json(raw_text: str, inputs_list: list[Path]) -> dict[str, Any]:
        payload = json.loads(raw_text)
        res = unpack_v2_payload(payload, workspace_root, override_out_dir=args.out_dir)
        runtime.write_receipt(
            out_dir=res["out_dir"],
            job_id=f"flow-pull-{res['batch_id']}-p{res['part_index']}",
            tool_id="flow-pull",
            entry_path=Path(__file__).resolve(),
            inputs=inputs_list,
            outputs=res["outputs"],
            metrics={
                "batchId": res["batch_id"],
                "partIndex": res["part_index"],
                "totalParts": res["total_parts"],
                "savedImages": res["saved_images"],
                "failureCount": len(res["failures"]),
            },
            status="partial_failures" if res["failures"] else "ok",
        )
        print(
            json.dumps(
                {
                    "batchId": res["batch_id"],
                    "part": f"{res['part_index']}/{res['total_parts']}",
                    "outDir": str(res["out_dir"]),
                    "savedImages": res["saved_images"],
                    "failures": res["failures"],
                    "failureReport": str(res["failure_file"]) if res["failure_file"] else None,
                },
                ensure_ascii=False,
            ),
            flush=True,
        )
        if args.auto_board:
            if _all_parts_present(res["out_dir"], res["batch_id"], res["total_parts"]):
                _run_auto_board_and_push(
                    out_dir=res["out_dir"],
                    batch_id=res["batch_id"],
                    total_parts=res["total_parts"],
                    workspace_root=workspace_root,
                    push_drive=args.push_drive,
                    smoke=args.smoke,
                    conv=args.conv,
                )
            else:
                print(
                    f"[flow-pull] Saved part {res['part_index']}/{res['total_parts']}, waiting for remaining parts...",
                    flush=True,
                )
        return res

    if args.watch:
        seen_hashes: set[str] = set()
        first_poll = True
        print(
            f"[flow-pull --watch] Listening for 'nagi_flow_export_v2' on clipboard "
            f"(auto_board={args.auto_board}, push_drive={args.push_drive}, Ctrl+C to stop)...",
            flush=True,
        )
        try:
            while True:
                clip = read_windows_clipboard_text().strip()
                if clip.startswith("{") and '"nagi_flow_export_v2"' in clip[:256]:
                    digest = hashlib.sha256(clip.encode("utf-8")).hexdigest()
                    if digest not in seen_hashes:
                        seen_hashes.add(digest)
                        try:
                            if first_poll and _is_already_unpacked(json.loads(clip), workspace_root, args.out_dir):
                                parsed = json.loads(clip)
                                print(
                                    f"[flow-pull --watch] Skipped already-unpacked clipboard payload "
                                    f"({parsed.get('batchId')} part {parsed.get('partIndex', 1)}/{parsed.get('totalParts', 1)}).",
                                    flush=True,
                                )
                            else:
                                _process_raw_json(clip, [])
                        except Exception as exc:  # noqa: BLE001
                            print(f"[flow-pull --watch] Error processing payload: {exc}", file=sys.stderr, flush=True)
                first_poll = False
                time.sleep(max(0.4, args.interval))
        except KeyboardInterrupt:
            print("\n[flow-pull --watch] Stopped.", flush=True)
            return 0

    if args.input:
        in_path = args.input.resolve()
        raw_text = in_path.read_text(encoding="utf-8")
        _process_raw_json(raw_text, [in_path])
        return 0

    clip_text = read_windows_clipboard_text().strip()
    if not clip_text:
        print("Error: Clipboard is empty or does not contain text.", file=sys.stderr)
        return 1
    _process_raw_json(clip_text, [])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
