# ADR-0002: Keep development and active installation isolated

## Status

Accepted

## Context

The active extension must continue working while a large multi-character change is developed and verified.

## Decision

Use a private Testbed pinned initially to commit `8e9f436`. Disable pushes from the Testbed. Do not modify the active installation until all automated and end-to-end checks pass and the user explicitly approves the merge.

## Consequences

- Testbed and active installation can be compared by hash.
- Integration failures cannot corrupt the active installation.
- Final installation requires a separate controlled merge step.
