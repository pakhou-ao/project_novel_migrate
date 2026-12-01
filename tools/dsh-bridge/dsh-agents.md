# DSH Isolated Worker Guide

You are running inside the isolated NSFW / Seedream execution workspace (`D:/project_novel_dsh`).

## Operating Contract
1. **Use Designated Shared Utilities Only**:
   - Inspect `./tools/manifest.json` for registered utilities synced from the main repository.
   - Always execute the utility specified in `./inbox/<jobId>/job.json` (`requiredToolId`).
   - Do **not** modify any file inside `./tools/` or `./registry/`.
2. **File Locations**:
   - Read job specs and staged reference inputs from `./inbox/<jobId>/`.
   - Write intermediate scratch files only inside `./work/<jobId>/`.
   - Write final deliverables and ensure `receipt.json` is emitted inside `./outbox/<jobId>/`.
3. **Verification Readiness**:
   - Main workspace verification checks `./tools/` SHA-256 integrity, `--json` command execution traces, and `./outbox/<jobId>/receipt.json` before promoting outputs.
