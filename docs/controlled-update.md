# Controlled install, update, and rollback

The bridge never relies on SillyTavern's ordinary extension updater to overwrite a patched st-chatu8 installation. A controlled update patches a separate Testbed candidate, validates it, swaps only after success, and preserves an exact backup with a recorded SHA-256 required for rollback.

Patch anchors must match exactly once. Missing, duplicated, or damaged anchors fail closed. Target and backup paths are canonicalized to reject directory-junction or symlink escapes, and backups must remain under the approved root. Every command requires a separate `--active-root`; Testbed mode automatically treats it as forbidden, so an unrelated extra forbidden path cannot bypass the gate. An active target additionally requires `--target-kind active`, the matching active root, and the exact `--active-approval APPLY_TO_ACTIVE` gate after explicit user approval.

See [controlled-update.zh-CN.md](controlled-update.zh-CN.md) for commands and the full policy.
