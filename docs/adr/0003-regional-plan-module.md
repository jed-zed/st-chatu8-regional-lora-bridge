# ADR-0003: Concentrate behavior in a Regional Plan Module

## Status

Accepted

## Context

Role parsing, LoRA Ownership, prompt cleanup, interaction validation, replay identity, and workflow transformation would otherwise leak across a large generated `index.js`.

## Decision

Create one deep Regional Plan Module whose Interface returns an immutable validated plan. Keep the legacy behavior and the frozen workflow integration as separate adapters at explicit seams introduced by a small Controlled Patch.

## Consequences

- The Interface becomes the primary test surface.
- Workflow-specific fields remain outside the core Module.
- The Controlled Patch needs only a few stable call sites.
