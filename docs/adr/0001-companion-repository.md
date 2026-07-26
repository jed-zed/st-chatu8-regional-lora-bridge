# ADR-0001: Publish an independent companion repository

## Status

Accepted

## Context

The upstream st-chatu8 repository ships a license file whose applicability to the extension is unclear. The project also needs controlled updates without republishing the upstream bundle.

## Decision

Publish only original bridge modules, Controlled Patch tooling, tests, documentation, and sanitized workflow templates. Do not commit upstream st-chatu8 files to this repository. Apply the MIT License only to original files.

## Consequences

- A private Testbed is required for integration.
- Installation tooling must accept an external st-chatu8 directory.
- Users obtain upstream st-chatu8 separately.
