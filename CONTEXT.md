# st-chatu8 Regional LoRA Bridge

This context defines the shared language for planning and replaying multi-character regional LoRA generations without republishing or replacing upstream st-chatu8.

## Language

**Regional Plan**:
An immutable, validated description of one generation, including scene text, Role Slots, LoRA Ownership, positions, Interaction Graph, seeds, and replay metadata.
_Avoid_: execution plan, character payload, regional data

**Role Slot**:
One numbered character instance in a Regional Plan. Two Role Slots may reference the same character preset while retaining independent prompts, clothing, positions, and interactions.
_Avoid_: character index, role entry, person slot

**LoRA Ownership**:
The rule that assigns each configured LoRA to one Role Slot or to the global scene before any workflow-specific transformation.
_Avoid_: LoRA routing, LoRA grouping, LoRA bucket

**Interaction Graph**:
The directed relationships among Role Slots, expressed as a standard interaction type plus preserved free-text intent.
_Avoid_: action list, relation map, pose graph

**Workflow Contract**:
The versioned, machine-readable field and invariant description shared by a workflow template and its adapter.
_Avoid_: placeholder list, workflow schema, API contract

**Controlled Patch**:
A reproducible change set that adds explicit seams to a compatible st-chatu8 snapshot only after backup, compatibility checks, and tests.
_Avoid_: fork patch, direct edit, monkey patch

**Testbed**:
The private, complete st-chatu8 copy used to apply a Controlled Patch and run integration checks without loading or changing the active installation.
_Avoid_: staging copy, dev extension, sandbox
