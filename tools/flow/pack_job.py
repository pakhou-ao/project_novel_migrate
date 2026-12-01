"""Pack a V2 Google Flow DAG batch folder ('flow-pack' Shared Utility).

Validates a 'nagi_flow_batch_v2' spec (topological DAG order, zero cycles, valid aspectRatio,
all local reference images present) and stages a clean single-upload folder containing ONLY
'batch.json' + required reference images into Google Drive Hub '04_flow_exchange/<batchId>/'
(or an explicit '--out-dir').
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any

VALID_ASPECT_RATIOS = {"1:1", "3:4", "4:3", "2:3", "3:2", "9:16", "16:9"}
JOB_REF_PREFIX = "@job:"


def _norm_rel(p: str) -> str:
    clean = str(p).replace("\\", "/").strip()
    while clean.startswith("./"):
        clean = clean[2:]
    return clean


def _resolve_source_ref(ref_str: str, search_roots: list[Path]) -> Path:
    cand = Path(ref_str)
    if cand.is_absolute():
        if cand.is_file():
            return cand.resolve()
        raise FileNotFoundError(f"Absolute reference image not found: {cand}")
    for root in search_roots:
        probe = (root / ref_str).resolve()
        if probe.is_file():
            return probe
    searched = ", ".join(str(r) for r in search_roots)
    raise FileNotFoundError(f"Reference image '{ref_str}' not found (searched: {searched})")


def validate_and_stage_batch(
    spec_data: dict[str, Any],
    search_roots: list[Path],
    dest_root: Path,
    clean_existing: bool = True,
) -> dict[str, Any]:
    if spec_data.get("format") != "nagi_flow_batch_v2":
        raise ValueError(f"Expected format 'nagi_flow_batch_v2', got '{spec_data.get('format')}'.")

    batch_id = str(spec_data.get("batchId", "")).strip()
    target_local_dir = _norm_rel(str(spec_data.get("targetLocalDir", "")))
    if not batch_id or "/" in batch_id or "\\" in batch_id or ".." in batch_id:
        raise ValueError(f"Invalid batchId '{batch_id}'.")
    if not target_local_dir or target_local_dir.startswith("/") or ".." in target_local_dir.split("/"):
        raise ValueError(f"targetLocalDir '{target_local_dir}' must be a safe workspace-relative path.")

    raw_jobs = spec_data.get("jobs")
    if not isinstance(raw_jobs, list) or not raw_jobs:
        raise ValueError("Spec requires a non-empty 'jobs' list.")

    job_by_id: dict[str, dict[str, Any]] = {}
    seen_out: set[str] = set()

    for raw in raw_jobs:
        jid = str(raw.get("id", "")).strip()
        out_file = _norm_rel(str(raw.get("outFile", "")))
        aspect = str(raw.get("aspectRatio", "")).strip()
        prompt = str(raw.get("prompt", "")).strip()
        if not jid:
            raise ValueError("Every job requires a non-empty 'id'.")
        if jid in job_by_id:
            raise ValueError(f"Duplicate job id '{jid}'.")
        if not out_file or out_file.startswith("/") or ".." in out_file.split("/"):
            raise ValueError(f"Job '{jid}' has invalid relative outFile '{out_file}'.")
        if out_file.lower() in seen_out:
            raise ValueError(f"Duplicate outFile '{out_file}'.")
        seen_out.add(out_file.lower())
        if aspect not in VALID_ASPECT_RATIOS:
            raise ValueError(f"Job '{jid}' has unsupported aspectRatio '{aspect}' (allowed: {sorted(VALID_ASPECT_RATIOS)}).")
        if not prompt:
            raise ValueError(f"Job '{jid}' has an empty prompt.")

        refs = [str(r).strip() for r in (raw.get("refs") or []) if str(r).strip()]
        job_rec: dict[str, Any] = {
            "id": jid,
            "outFile": out_file,
            "aspectRatio": aspect,
            "prompt": prompt,
            "refs": refs,
        }
        if raw.get("meta") is not None:
            job_rec["meta"] = raw["meta"]
        job_by_id[jid] = job_rec

    in_degree = {jid: 0 for jid in job_by_id}
    dependents: dict[str, list[str]] = {jid: [] for jid in job_by_id}
    staged_file_map: dict[str, Path] = {}  # staged_rel_name -> resolved local source path

    for jid, job in job_by_id.items():
        upstream_ids: set[str] = set()
        rewritten_refs: list[str] = []
        for ref in job["refs"]:
            if ref.startswith(JOB_REF_PREFIX):
                up_id = ref[len(JOB_REF_PREFIX) :].strip()
                if up_id not in job_by_id:
                    raise ValueError(f"Job '{jid}' references unknown upstream job '{ref}'.")
                if up_id == jid:
                    raise ValueError(f"Job '{jid}' cannot depend on itself.")
                upstream_ids.add(up_id)
                rewritten_refs.append(f"{JOB_REF_PREFIX}{up_id}")
            else:
                src_path = _resolve_source_ref(ref, search_roots)
                # Flatten into clean staged filename unless collision with different file
                staged_name = src_path.name
                if staged_name in staged_file_map and staged_file_map[staged_name] != src_path:
                    staged_name = f"{len(staged_file_map):02d}_{src_path.name}"
                staged_file_map[staged_name] = src_path
                rewritten_refs.append(staged_name)
        job["refs"] = rewritten_refs
        in_degree[jid] = len(upstream_ids)
        for up_id in upstream_ids:
            dependents[up_id].append(jid)

    order_idx = {jid: idx for idx, jid in enumerate(job_by_id)}
    ready = [jid for jid, deg in in_degree.items() if deg == 0]
    ordered_jobs: list[dict[str, Any]] = []

    while ready:
        ready.sort(key=lambda x: order_idx[x])
        cur = ready.pop(0)
        ordered_jobs.append(job_by_id[cur])
        for dep in dependents[cur]:
            in_degree[dep] -= 1
            if in_degree[dep] == 0:
                ready.append(dep)

    if len(ordered_jobs) != len(job_by_id):
        stuck = [jid for jid, deg in in_degree.items() if deg > 0]
        raise ValueError(f"Dependency cycle detected among jobs: {', '.join(stuck)}")

    out_folder = (dest_root / batch_id).resolve()
    if clean_existing and out_folder.exists():
        shutil.rmtree(out_folder)
    out_folder.mkdir(parents=True, exist_ok=True)

    written_outputs: list[Path] = []
    for staged_name, src_path in sorted(staged_file_map.items()):
        dst = out_folder / staged_name
        shutil.copy2(src_path, dst)
        written_outputs.append(dst)

    packed_doc: dict[str, Any] = {
        "format": "nagi_flow_batch_v2",
        "batchId": batch_id,
        "targetLocalDir": target_local_dir,
        "settings": spec_data.get("settings") or {"delayMs": 1800, "maxRetries": 2},
        "jobs": ordered_jobs,
    }
    batch_json_path = out_folder / "batch.json"
    batch_json_path.write_text(json.dumps(packed_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    written_outputs.append(batch_json_path)

    return {
        "batch_id": batch_id,
        "out_folder": out_folder,
        "batch_json_path": batch_json_path,
        "staged_refs": len(staged_file_map),
        "total_jobs": len(ordered_jobs),
        "inputs": list(staged_file_map.values()),
        "outputs": written_outputs,
    }


def _run_self_test() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        td = Path(tmp)
        ref_img = td / "dummy_B04.png"
        ref_img.write_bytes(b"\x89PNG\r\n\x1a\nMOCK")

        # 1. Cycle must fail
        try:
            validate_and_stage_batch(
                {
                    "format": "nagi_flow_batch_v2",
                    "batchId": "bad_cycle",
                    "targetLocalDir": "sandbox/out",
                    "jobs": [
                        {"id": "a", "outFile": "a.png", "aspectRatio": "3:4", "prompt": "p", "refs": ["@job:b"]},
                        {"id": "b", "outFile": "b.png", "aspectRatio": "3:4", "prompt": "p", "refs": ["@job:a"]},
                    ],
                },
                [td],
                td / "exchange",
            )
            raise AssertionError("Expected cycle error")
        except ValueError as exc:
            assert "cycle" in str(exc).lower()

        # 2. Valid multi-step DAG pack
        res = validate_and_stage_batch(
            {
                "format": "nagi_flow_batch_v2",
                "batchId": "smoke_pack_v2",
                "targetLocalDir": "sandbox/smoke_flow_out",
                "jobs": [
                    {"id": "step2", "outFile": "c01_clothed.png", "aspectRatio": "3:4", "prompt": "Clothed from [Image 1]", "refs": ["@job:step1"]},
                    {"id": "step1", "outFile": "c01_towel.png", "aspectRatio": "3:4", "prompt": "Towel from [Image 1]", "refs": ["dummy_B04.png"]},
                ],
            },
            [td],
            td / "exchange",
        )
        packed = json.loads(res["batch_json_path"].read_text(encoding="utf-8"))
        assert [j["id"] for j in packed["jobs"]] == ["step1", "step2"]
        assert (res["out_folder"] / "dummy_B04.png").is_file()
        print(f"[flow-pack --self-test] PASS (jobs={res['total_jobs']}, refs={res['staged_refs']})")
    return 0


def main() -> int:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
    import runtime  # type: ignore

    parser = argparse.ArgumentParser(description="Validate and pack a V2 Google Flow DAG job folder")
    parser.add_argument("--spec", type=Path, help="Path to nagi_flow_batch_v2 JSON spec")
    parser.add_argument("--ref-root", type=Path, default=None, help="Optional extra root directory for resolving reference images")
    parser.add_argument("--out-dir", type=Path, default=None, help="Destination parent directory (defaults to Drive Hub 04_flow_exchange/)")
    parser.add_argument("--self-test", action="store_true", help="Run built-in DAG pack self-test")
    args = parser.parse_args()

    if args.self_test:
        return _run_self_test()

    if not args.spec:
        parser.print_help()
        return 1

    cfg = runtime.load_workspace_config()
    workspace_root = Path(cfg["rootDir"])
    spec_path = args.spec.resolve()
    spec_data = json.loads(spec_path.read_text(encoding="utf-8"))

    search_roots: list[Path] = [spec_path.parent]
    if args.ref_root:
        search_roots.insert(0, args.ref_root.resolve())
    search_roots.append(workspace_root)

    if args.out_dir:
        dest_root = args.out_dir.resolve()
    else:
        drive_hub = cfg.get("paths", {}).get("driveHub")
        if drive_hub and Path(drive_hub).exists():
            dest_root = Path(drive_hub) / cfg.get("driveFolders", {}).get("flowExchange", "04_flow_exchange")
        else:
            dest_root = workspace_root / "sandbox" / "flow_exchange"

    res = validate_and_stage_batch(spec_data, search_roots, dest_root)
    runtime.write_receipt(
        out_dir=res["out_folder"],
        job_id=f"flow-pack-{res['batch_id']}",
        tool_id="flow-pack",
        entry_path=Path(__file__).resolve(),
        inputs=[spec_path, *res["inputs"]],
        outputs=res["outputs"],
        metrics={"batchId": res["batch_id"], "totalJobs": res["total_jobs"], "stagedRefs": res["staged_refs"]},
    )
    print(
        json.dumps(
            {
                "batchId": res["batch_id"],
                "packedFolder": str(res["out_folder"]),
                "totalJobs": res["total_jobs"],
                "stagedRefs": res["staged_refs"],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
