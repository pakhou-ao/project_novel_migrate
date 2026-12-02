#!/usr/bin/env python3
"""Runnable Furniture v2 Baker, Validator & Anti-Comb Self-Test CLI.

Usage:
  python pipelines/furniture_v2/validate_furniture_v2.py --self-test
  python pipelines/furniture_v2/validate_furniture_v2.py --bake-dir sandbox/furniture_v2_bake
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import tempfile
import time
from typing import Any, Dict, List

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from pipelines.furniture_v2 import FURNITURE_V2_SCHEMA_VERSION
from pipelines.furniture_v2.anti_comb_gate import (
    MAX_PERIMETER_TO_HULL_RATIO,
    MAX_SCANLINE_TRANSITIONS_HARD,
    MIN_OPENING_3PX_RETENTION,
    evaluate_silhouette,
    make_synthetic_comb_railing_mask,
    make_synthetic_needle_burst_mask,
)
from pipelines.furniture_v2.baker import (
    CAM_FWD,
    YAW_ANGLES,
    bake_prop_four_yaws,
    build_manifest_dict,
    save_baked_views_to_dir,
)
from pipelines.furniture_v2.catalog_v2 import (
    DOORWAY_CLEARANCE_M,
    ESSENTIAL_ICON_KINDS,
    FURNITURE_V2_CATALOG,
    VALID_SURFACE_KINDS,
    VALID_VENUE_TIERS,
)
from pipelines.furniture_v2.mesh_primitives import (
    LARGE_TRI_RANGE,
    SMALL_TRI_RANGE,
    XL_ARCH_TRI_RANGE,
    MeshAssembler,
    audit_mesh_topology,
    decimate_shadow_proxy,
    rotate_mesh_yaw,
    rounded_box,
)
from pipelines.furniture_v2.procedural_builders import BUILDER_REGISTRY


ALLOWED_STDLIB_AND_DEPS = frozenset(
    {
        "__future__",
        "argparse",
        "ast",
        "collections",
        "dataclasses",
        "json",
        "math",
        "os",
        "pathlib",
        "sys",
        "tempfile",
        "time",
        "typing",
        "numpy",
        "scipy",
        "PIL",
        "pipelines",
    }
)


def build_enriched_catalog_payload() -> Dict[str, Any]:
    """Builds the machine-readable Furniture v2 catalog JSON with verified mesh & proxy metrics."""
    items: List[Dict[str, Any]] = []
    for raw in FURNITURE_V2_CATALOG:
        cid = raw["catalogId"]
        mesh = BUILDER_REGISTRY[cid]()
        topo = audit_mesh_topology(mesh, raw["tierClass"])
        proxy_cap = 380 if raw["tierClass"] == "xl_architectural" else 340
        _, _, proxy_tris = decimate_shadow_proxy(mesh, target_max_tris=proxy_cap)
        if raw["tierClass"] == "small":
            tri_min, tri_max = SMALL_TRI_RANGE
        elif raw["tierClass"] == "xl_architectural":
            tri_min, tri_max = XL_ARCH_TRI_RANGE
        else:
            tri_min, tri_max = LARGE_TRI_RANGE

        item = {
            "catalogId": cid,
            "labelZh": raw["labelZh"],
            "category": raw["category"],
            "theme": raw["theme"],
            "tierClass": raw["tierClass"],
            "venueTiers": list(raw["venueTiers"]),
            "fw": raw["fw"],
            "fd": raw["fd"],
            "footprintM": {
                "sizeX": round(float(raw["fw"] * 2.0), 3),
                "sizeZ": round(float(raw["fd"] * 2.0), 3),
                "heightY": round(float(topo.max_y), 3),
            },
            "triangleBudget": {
                "minTris": tri_min,
                "maxTris": tri_max,
                "actualTris": topo.tri_count,
                "subpartCount": topo.subpart_count,
                "shadowProxyTris": proxy_tris,
            },
            "isLamp": bool(raw["isLamp"]),
            "lockedEssential": bool(raw["lockedEssential"]),
            "immovable": bool(raw.get("immovable", False)),
            "iconKind": raw["iconKind"],
            "provideSurface": raw["provideSurface"],
            "placeableSurfaces": list(raw["placeableSurfaces"]),
            "interactionSpec": dict(raw["interactionSpec"]),
            "lights": [list(l) for l in raw["lights"]],
        }
        items.append(item)

    return {
        "schemaVersion": FURNITURE_V2_SCHEMA_VERSION,
        "doorwayClearanceM": DOORWAY_CLEARANCE_M,
        "antiCombGateSpec": {
            "maxScanlineTransitionsHard": MAX_SCANLINE_TRANSITIONS_HARD,
            "maxPerimeterToHullRatio": MAX_PERIMETER_TO_HULL_RATIO,
            "minOpening3pxRetention": MIN_OPENING_3PX_RETENTION,
        },
        "triangleFloors": {
            "small": list(SMALL_TRI_RANGE),
            "large": list(LARGE_TRI_RANGE),
            "xl_architectural": list(XL_ARCH_TRI_RANGE),
        },
        "itemCount": len(items),
        "items": items,
    }


def _audit_clean_slate_imports() -> Dict[str, Any]:
    """Ensures zero legacy reuse and pure stdlib + numpy + scipy + PIL imports across pipelines/furniture_v2."""
    import ast

    pkg_dir = REPO_ROOT / "pipelines" / "furniture_v2"
    py_files = sorted(pkg_dir.glob("*.py"))
    forbidden_substrings = (
        "_".join(("project", "novel", "dsh")),
        ":/".join(("d", "project_novel")),
        ":\\".join(("d", "project_novel")),
        "_".join(("scene", "stylization", "handoff")),
    )
    violations: List[str] = []

    for pf in py_files:
        src = pf.read_text(encoding="utf-8")
        lower = src.lower()
        for tok in forbidden_substrings:
            if tok in lower:
                violations.append(f"{pf.name}: contains forbidden legacy token '{tok}'")
        tree = ast.parse(src, filename=str(pf))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root_mod = alias.name.split(".")[0]
                    if root_mod not in ALLOWED_STDLIB_AND_DEPS:
                        violations.append(f"{pf.name}: disallowed import '{alias.name}'")
            elif isinstance(node, ast.ImportFrom):
                if node.level == 0 and node.module:
                    root_mod = node.module.split(".")[0]
                    if root_mod not in ALLOWED_STDLIB_AND_DEPS:
                        violations.append(f"{pf.name}: disallowed from-import '{node.module}'")

    return {
        "passed": len(violations) == 0,
        "scannedFiles": [p.name for p in py_files],
        "violations": violations,
    }


def _audit_catalog_contracts() -> Dict[str, Any]:
    """Verifies venue essential coverage, surface stackability coverage, doorway clearance, and JSON parity."""
    errors: List[str] = []
    seen_ids: set[str] = set()
    covered_icons: set[str] = set()
    provided_surfaces: set[str] = set()
    placeable_surfaces: set[str] = set()
    covered_tiers: set[str] = set()

    for entry in FURNITURE_V2_CATALOG:
        cid = entry["catalogId"]
        if cid in seen_ids:
            errors.append(f"Duplicate catalogId: {cid}")
        seen_ids.add(cid)
        if cid not in BUILDER_REGISTRY:
            errors.append(f"Missing procedural 3D builder for '{cid}'")

        tiers = set(entry["venueTiers"])
        if not tiers or not tiers.issubset(VALID_VENUE_TIERS):
            errors.append(f"{cid}: invalid venueTiers {entry['venueTiers']}")
        covered_tiers.update(tiers)

        icon = entry["iconKind"]
        if icon is not None:
            covered_icons.add(icon)
            if icon in ESSENTIAL_ICON_KINDS and not entry["lockedEssential"]:
                errors.append(f"{cid}: essential iconKind '{icon}' must set lockedEssential=True")

        prov = entry["provideSurface"]
        if prov is not None:
            sk = prov.get("surfaceKind")
            if sk not in VALID_SURFACE_KINDS:
                errors.append(f"{cid}: invalid provideSurface.surfaceKind '{sk}'")
            else:
                provided_surfaces.add(sk)
            if float(prov.get("heightY", 0.0)) <= 0.0:
                errors.append(f"{cid}: provideSurface.heightY must be > 0")

        for psk in entry["placeableSurfaces"]:
            if psk not in VALID_SURFACE_KINDS:
                errors.append(f"{cid}: invalid placeableSurfaces entry '{psk}'")
            else:
                placeable_surfaces.add(psk)

        ispec = entry["interactionSpec"]
        if entry["tierClass"] in ("large", "xl_architectural") and float(ispec.get("doorwayClearanceM", 0.0)) < DOORWAY_CLEARANCE_M:
            errors.append(f"{cid}: large furniture must enforce doorwayClearanceM >= {DOORWAY_CLEARANCE_M}")

    required_icons = {"treatment_bed", "bath", "tea_bar", "shop_shelf", "study_desk", "sleep_bed"}
    missing_icons = sorted(required_icons - covered_icons)
    if missing_icons:
        errors.append(f"Missing required venue FurnitureIconKind items: {missing_icons}")

    missing_prov = sorted(VALID_SURFACE_KINDS - provided_surfaces)
    if missing_prov:
        errors.append(f"Missing host furniture providing surfaces: {missing_prov}")

    missing_place = sorted(VALID_SURFACE_KINDS - placeable_surfaces)
    if missing_place:
        errors.append(f"Missing stackable props for surfaces: {missing_place}")

    if covered_tiers != {"S", "M", "L"}:
        errors.append(f"Incomplete S/M/L venue tier coverage: {sorted(covered_tiers)}")

    # Check JSON files on disk if present
    for rel_json in ("pipelines/furniture_v2/furniture_v2_catalog.json", "registry/furniture-v2.json"):
        jpath = REPO_ROOT / rel_json
        if not jpath.exists():
            errors.append(f"Expected catalog JSON missing: {rel_json}")
        else:
            loaded = json.loads(jpath.read_text(encoding="utf-8"))
            disk_ids = [it["catalogId"] for it in loaded.get("items", [])]
            if disk_ids != [it["catalogId"] for it in FURNITURE_V2_CATALOG]:
                errors.append(f"Catalog ID mismatch in {rel_json}")

    return {
        "passed": len(errors) == 0,
        "itemCount": len(FURNITURE_V2_CATALOG),
        "coveredIcons": sorted(covered_icons),
        "providedSurfaces": sorted(provided_surfaces),
        "placeableSurfaces": sorted(placeable_surfaces),
        "coveredVenueTiers": sorted(covered_tiers),
        "errors": errors,
    }


def write_generated_build_mode_assets_ts(
    manifest_dict: Dict[str, Any],
    assets_root: Path,
    ts_path: Path,
) -> None:
    """Emit typed URL bundle for Vite/TypeScript matching generatedBuildModeAssets.ts."""
    manifest_rel = os.path.relpath(assets_root / "build_mode_manifest.json", ts_path.parent).replace("\\", "/")
    lines: List[str] = [
        "/* AUTO-GENERATED by pipelines/furniture_v2/validate_furniture_v2.py — DO NOT EDIT BY HAND. */",
        f"import buildModeManifestJson from '{manifest_rel}';",
        "import type { BuildSpriteCatalogEntry } from './buildModeCoreTypes.ts';",
        "",
        "export interface BuildPropUrls {",
        "  colorUrl: string;",
        "  nhUrl: string;",
        "  auxUrl: string;",
        "}",
        "",
        "export const BUILD_MODE_MANIFEST = buildModeManifestJson as unknown as Omit<",
        "  typeof buildModeManifestJson,",
        "  'catalog'",
        "> & {",
        "  readonly catalog: ReadonlyArray<BuildSpriteCatalogEntry>;",
        "};",
        "",
        "export const BUILD_PROP_URLS: Readonly<Record<string, BuildPropUrls>> = {",
    ]
    sprites = manifest_dict.get("sprites", {})
    for skey in sorted(sprites.keys()):
        meta = sprites[skey]
        c_rel = os.path.relpath(assets_root / meta["colorFile"], ts_path.parent).replace("\\", "/")
        n_rel = os.path.relpath(assets_root / meta["nhFile"], ts_path.parent).replace("\\", "/")
        a_rel = os.path.relpath(assets_root / meta["auxFile"], ts_path.parent).replace("\\", "/")
        lines.extend(
            [
                f"  '{skey}': {{",
                f"    colorUrl: `${{new URL('{c_rel}', import.meta.url).href}}?v=2`,",
                f"    nhUrl: `${{new URL('{n_rel}', import.meta.url).href}}?v=2`,",
                f"    auxUrl: `${{new URL('{a_rel}', import.meta.url).href}}?v=2`,",
                "  },",
            ]
        )
    lines.append("} as const;")
    ts_path.parent.mkdir(parents=True, exist_ok=True)
    ts_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def run_self_test(
    full_res: bool = False,
    bake_out_dir: Path | None = None,
    emit_ts_path: Path | None = None,
) -> Dict[str, Any]:
    """Executes full clean-slate geometry, topology, adversarial gate, and 4-yaw bakery self-tests."""
    t_start = time.perf_counter()

    # 1. Clean-slate import & zero-legacy audit
    clean_slate_report = _audit_clean_slate_imports()

    # 2. Catalog metadata & surface/hotspot contract audit
    catalog_report = _audit_catalog_contracts()

    # 3. Adversarial negative tests (must deterministically FAIL!)
    comb_neg = evaluate_silhouette(make_synthetic_comb_railing_mask(320))
    needle_neg = evaluate_silhouette(make_synthetic_needle_burst_mask(320))

    float_asm = MeshAssembler()
    float_asm.add_part(rounded_box((0.8, 0.2, 0.8), (0.0, 0.1, 0.0), segs_u=12, segs_v=6))
    float_asm.add_part(rounded_box((0.4, 0.2, 0.4), (0.0, 0.36, 0.0), segs_u=12, segs_v=6))
    float_neg = audit_mesh_topology(float_asm.build(), "small")

    adversarial_passed = (
        (not comb_neg.passed)
        and (not needle_neg.passed)
        and (not float_neg.passed and float_neg.floating_subparts == 1)
    )

    # 4. Build all 17 meshes + bake 68 views (4 yaws x 17 items) + verify WebP roundtrip & Anti-Comb Gate
    mesh_reports: List[Dict[str, Any]] = []
    sprite_summaries: List[Dict[str, Any]] = []
    all_views = []
    manifest_catalog = []
    all_meshes_ok = True
    all_bakes_ok = True

    with tempfile.TemporaryDirectory(prefix="nagi_furn_v2_") as tmp_dir:
        out_root = bake_out_dir if bake_out_dir is not None else Path(tmp_dir)
        out_root.mkdir(parents=True, exist_ok=True)

        for entry in FURNITURE_V2_CATALOG:
            cid = entry["catalogId"]
            mesh = BUILDER_REGISTRY[cid]()
            topo = audit_mesh_topology(mesh, entry["tierClass"])
            if not topo.passed:
                all_meshes_ok = False

            bake_px = None if (full_res or bake_out_dir is not None) else 256
            views = bake_prop_four_yaws(
                catalog_id=cid,
                label_zh=entry["labelZh"],
                theme=entry["theme"],
                base_mesh=mesh,
                fw=entry["fw"],
                fd=entry["fd"],
                is_lamp=entry["isLamp"],
                lights_y0=entry["lights"],
                size_px=bake_px,
                ssaa=2,
                enforce_anti_comb=False,
                tier_class=entry["tierClass"],
            )
            save_baked_views_to_dir(views, out_root)
            all_views.extend(views)

            cat_item: Dict[str, Any] = {
                "catalogId": cid,
                "labelZh": entry["labelZh"],
                "theme": entry["theme"],
                "fw": entry["fw"],
                "fd": entry["fd"],
                "isLamp": entry["isLamp"],
                "lockedEssential": entry["lockedEssential"],
                "immovable": bool(entry.get("immovable", False)),
                "iconKind": entry["iconKind"],
                "venueTiers": entry["venueTiers"],
                "placeableSurfaces": entry["placeableSurfaces"],
                "interactionSpec": entry["interactionSpec"],
            }
            if entry.get("provideSurface") is not None:
                cat_item["provideSurface"] = entry["provideSurface"]
            manifest_catalog.append(cat_item)

            # Verify saved lossless WebP roundtrip & Anti-Comb metrics across all 4 yaws
            yaw_metrics = {}
            for v in views:
                c_disk = np.array(Image.open(out_root / v.manifest_entry["colorFile"]))
                n_disk = np.array(Image.open(out_root / v.manifest_entry["nhFile"]))
                a_disk = np.array(Image.open(out_root / v.manifest_entry["auxFile"]))
                disk_gate = evaluate_silhouette(c_disk[:, :, 3])
                opaque_non_emit = (c_disk[:, :, 3] >= 240) & (n_disk[:, :, 3] < 200)
                normals_ok = True
                if np.any(opaque_non_emit):
                    nh_alpha_ok = bool(np.all(n_disk[opaque_non_emit, 3] == 128))
                    dec_n = (n_disk[opaque_non_emit, :3].astype(np.float64) / 255.0) * 2.0 - 1.0
                    mean_n_len = float(np.linalg.norm(dec_n, axis=1).mean())
                    n_std = float(dec_n.std())
                    normals_ok = nh_alpha_ok and (0.92 <= mean_n_len <= 1.08) and (n_std > 0.01)
                channels_ok = (
                    c_disk.shape == (v.size_px, v.size_px, 4)
                    and n_disk.shape == (v.size_px, v.size_px, 4)
                    and a_disk.shape == (v.size_px, v.size_px, 4)
                    and normals_ok
                    and v.manifest_entry["proxyTriCount"] > 0
                    and len(v.manifest_entry["proxyIndices"]) == v.manifest_entry["proxyTriCount"] * 3
                )
                sfwd_ok = True
                max_abs_sfwd = float(np.max(np.abs(rotate_mesh_yaw(mesh, v.yaw_deg).verts @ CAM_FWD)))
                if entry["tierClass"] == "xl_architectural" and max_abs_sfwd >= 5.95:
                    sfwd_ok = False
                if (not disk_gate.passed) or (not channels_ok) or (not sfwd_ok):
                    all_bakes_ok = False
                yaw_metrics[str(v.yaw_deg)] = {
                    "passed": bool(disk_gate.passed and channels_ok),
                    "perimeterToHullRatio": disk_gate.perimeter_to_hull_ratio,
                    "opening3pxRetention": disk_gate.opening_3px_retention,
                    "maxHTransitions": disk_gate.max_h_transitions,
                    "maxVTransitions": disk_gate.max_v_transitions,
                }

            mesh_reports.append(
                {
                    "catalogId": cid,
                    "tierClass": entry["tierClass"],
                    "passed": topo.passed,
                    "triCount": topo.tri_count,
                    "subpartCount": topo.subpart_count,
                    "floatingSubparts": topo.floating_subparts,
                    "minY": topo.min_y,
                    "maxY": topo.max_y,
                    "reasons": topo.reasons,
                }
            )
            sprite_summaries.append(
                {
                    "catalogId": cid,
                    "sizePx": views[0].size_px,
                    "orthoUnits": views[0].ortho_units,
                    "proxyTriCount": views[0].manifest_entry["proxyTriCount"],
                    "yaws": yaw_metrics,
                }
            )

        manifest_dict = build_manifest_dict(manifest_catalog, all_views)
        (out_root / "build_mode_manifest.json").write_text(
            json.dumps(manifest_dict, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        if emit_ts_path is not None:
            write_generated_build_mode_assets_ts(manifest_dict, out_root, emit_ts_path)

    overall_ok = (
        clean_slate_report["passed"]
        and catalog_report["passed"]
        and adversarial_passed
        and all_meshes_ok
        and all_bakes_ok
    )

    elapsed_s = round(time.perf_counter() - t_start, 3)
    return {
        "status": "PASS" if overall_ok else "FAIL",
        "schemaVersion": FURNITURE_V2_SCHEMA_VERSION,
        "elapsedSec": elapsed_s,
        "summary": {
            "catalogItems": len(FURNITURE_V2_CATALOG),
            "bakedViews": len(FURNITURE_V2_CATALOG) * len(YAW_ANGLES),
            "cleanSlateImportsOk": clean_slate_report["passed"],
            "catalogContractsOk": catalog_report["passed"],
            "adversarialNegativeGatesOk": adversarial_passed,
            "allMeshesTopologyOk": all_meshes_ok,
            "allBakedViewsAntiCombOk": all_bakes_ok,
            "maxObservedPerimeterRatio": round(
                max(v.anti_comb.perimeter_to_hull_ratio for v in all_views), 4
            ),
            "minObservedOpening3pxRetention": round(
                min(v.anti_comb.opening_3px_retention for v in all_views), 4
            ),
        },
        "cleanSlateAudit": clean_slate_report,
        "catalogAudit": catalog_report,
        "adversarialChecks": {
            "syntheticCombRailingRejected": not comb_neg.passed,
            "syntheticNeedleBurstRejected": not needle_neg.passed,
            "syntheticFloatingSubpartRejected": (not float_neg.passed and float_neg.floating_subparts == 1),
        },
        "meshes": mesh_reports,
        "sprites": sprite_summaries,
    }


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Furniture v2 Clean-Slate Baker & Anti-Comb Gate Validator")
    parser.add_argument("--self-test", action="store_true", help="Run full geometry + Anti-Comb Gate self-test")
    parser.add_argument("--full-res", action="store_true", help="Use full 480px/640px resolution during self-test")
    parser.add_argument("--bake-dir", type=str, default="", help="Optional directory to write baked .webp sprites & manifest")
    parser.add_argument("--emit-ts", type=str, default="", help="Optional path to emit typed Build Mode asset URLs TS module")
    parser.add_argument("--sync-catalog-json", action="store_true", help="Write furniture_v2_catalog.json & registry/furniture-v2.json")
    parser.add_argument("--report-out", type=str, default="", help="Optional path to save JSON validation report")
    args = parser.parse_args(argv)

    if args.sync_catalog_json:
        payload = build_enriched_catalog_payload()
        text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
        for rel in ("pipelines/furniture_v2/furniture_v2_catalog.json", "registry/furniture-v2.json"):
            out_p = REPO_ROOT / rel
            out_p.parent.mkdir(parents=True, exist_ok=True)
            out_p.write_text(text, encoding="utf-8")

    bake_target = Path(args.bake_dir).resolve() if args.bake_dir else None
    emit_ts_target = Path(args.emit_ts).resolve() if args.emit_ts else None
    if emit_ts_target is not None and bake_target is None:
        parser.error("--emit-ts requires --bake-dir so Vite import paths resolve to persistent assets")
    if args.self_test or bake_target is not None:
        report = run_self_test(full_res=args.full_res, bake_out_dir=bake_target, emit_ts_path=emit_ts_target)
        out_json = json.dumps(report, ensure_ascii=False, indent=2)
        if args.report_out:
            rp = Path(args.report_out)
            rp.parent.mkdir(parents=True, exist_ok=True)
            rp.write_text(out_json + "\n", encoding="utf-8")
        print(out_json)
        return 0 if report["status"] == "PASS" else 1

    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
