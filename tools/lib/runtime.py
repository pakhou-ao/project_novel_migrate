"""Shared Python helper for workspace paths and receipt.json emission."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKSPACE_ROOT = Path(__file__).resolve().parents[2]


def load_workspace_config(root_dir: Path = WORKSPACE_ROOT) -> dict[str, Any]:
    cfg = json.loads((root_dir / "workspace.config.json").read_text(encoding="utf-8"))
    resolved = {
        k: (str((root_dir / v).resolve()) if v else None)
        for k, v in cfg.get("paths", {}).items()
    }
    cfg["rootDir"] = str(root_dir)
    cfg["resolvedPaths"] = resolved
    return cfg


def load_characters_registry(root_dir: Path = WORKSPACE_ROOT) -> dict[str, Any]:
    cfg = load_workspace_config(root_dir)
    chars_path = Path(cfg["resolvedPaths"]["registry"]) / "characters.json"
    return json.loads(chars_path.read_text(encoding="utf-8"))


def load_venues_registry(root_dir: Path = WORKSPACE_ROOT) -> dict[str, Any]:
    cfg = load_workspace_config(root_dir)
    venues_path = Path(cfg["resolvedPaths"]["registry"]) / "venues.json"
    return json.loads(venues_path.read_text(encoding="utf-8"))


def load_gameplay_config(root_dir: Path = WORKSPACE_ROOT) -> dict[str, Any]:
    cfg = load_workspace_config(root_dir)
    gp_path = Path(cfg["resolvedPaths"]["registry"]) / "gameplay-config.json"
    return json.loads(gp_path.read_text(encoding="utf-8"))


def sha256_file(file_path: Path) -> str:
    h = hashlib.sha256()
    with file_path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def write_receipt(
    *,
    out_dir: Path,
    job_id: str,
    tool_id: str,
    entry_path: Path,
    inputs: list[Path] | None = None,
    outputs: list[Path] | None = None,
    metrics: dict[str, Any] | None = None,
    status: str = "ok",
) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    receipt = {
        "schemaVersion": 1,
        "jobId": job_id,
        "toolId": tool_id,
        "toolSha256": sha256_file(entry_path),
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "status": status,
        "inputs": [
            {"path": p.name, "sha256": sha256_file(p) if p.exists() else None}
            for p in (inputs or [])
        ],
        "outputs": [
            {
                "path": p.resolve().relative_to(out_dir.resolve()).as_posix(),
                "sha256": sha256_file(p) if p.exists() else None,
            }
            for p in (outputs or [])
        ],
        "metrics": metrics or {},
    }
    receipt_path = out_dir / "receipt.json"
    receipt_path.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return receipt_path
