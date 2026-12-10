# st-chatu8 Regional LoRA Bridge

> Work in progress. This repository is being built in an isolated Testbed and is not yet connected to the active SillyTavern installation.

`st-chatu8-regional-lora-bridge` is an independent companion project for planning and validating up to four character-specific prompts, negative prompts, LoRA assignments, positions, and interactions before a compatible regional ComfyUI workflow is invoked.

## Current scope

- Keep character and clothing LoRAs owned by their Role Slot instead of loading them globally.
- Preserve global style LoRAs separately.
- Support one to four Role Slots, including multiple instances of the same preset.
- Represent directed two-, three-, and four-character interactions.
- Store replayable plans outside st-chatu8 chat image metadata.
- Apply only a small, reviewable Controlled Patch to a compatible Testbed.
- Validate a versioned Workflow Contract before generation.

## Repository boundary

This repository contains only original bridge modules, tests, Controlled Patch tooling, documentation, and sanitized workflow templates. It does **not** redistribute upstream `st-chatu8` source code, local SillyTavern data, API credentials, character presets, LoRA filenames, private prompts, logs, or validation images.

The upstream extension remains a separate dependency governed by its own repository and license. The MIT License in this repository applies only to original files published here.

## Development policy

- The active st-chatu8 installation remains untouched during development.
- Integration runs in a separate private Testbed pinned initially to upstream commit `8e9f436`.
- `main` must remain testable; feature work uses branches and CI.
- There are no GitHub Releases or bundled copies of st-chatu8.
- Merging into an active installation requires a fresh backup, a passing Testbed report, and explicit user approval.

## Status

The non-workflow Regional Plan Module is being implemented first. Workflow-specific adaptation will start only after the optimized workflow publishes a frozen Workflow Contract.

See [CONTEXT.md](CONTEXT.md) for project terminology and [docs/adr](docs/adr) for decisions.
Controlled installation and rollback are documented in [docs/controlled-update.md](docs/controlled-update.md). No GitHub Releases are published.

The [FreeFuse workflows](workflows/README.md) document the archived three-region API template alongside the cache-optimized [dual-role template](workflows/freefuse-dual-cache-optimized-api.template.json) and [three-character template](workflows/freefuse-three-cache-optimized-api.template.json), paired with the [FreeFuse performance and caching guide](docs/freefuse-performance-and-caching.md).
