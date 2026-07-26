import assert from 'node:assert/strict';
import test from 'node:test';

test('requests at most one structured repair before accepting a safe fallback', async () => {
  const { decideRepairAction } = await import('../src/repair-policy.js');

  assert.deepEqual(decideRepairAction({ needsRepair: false, attemptsUsed: 0 }), {
    action: 'accept',
    attemptsRemaining: 1,
  });
  assert.deepEqual(decideRepairAction({ needsRepair: true, attemptsUsed: 0 }), {
    action: 'request-repair',
    attemptsRemaining: 1,
  });
  assert.deepEqual(decideRepairAction({ needsRepair: true, attemptsUsed: 1 }), {
    action: 'safe-fallback',
    attemptsRemaining: 0,
    warning: { code: 'REPAIR_EXHAUSTED' },
  });
});

test('builds a repair request that locks role order and limits changes to structure', async () => {
  const { buildRepairRequest } = await import('../src/repair-policy.js');
  const request = buildRepairRequest({
    originalReply: 'Character 1 Prompt: silver hair',
    issues: [
      { code: 'MISSING_CHARACTER_UC', roleId: 1 },
      { code: 'UNKNOWN_INTERACTION_ROLE', interactionId: 2, roleIds: [4] },
    ],
    roster: [
      { id: 1, name: 'Ema', presetId: 'ema' },
      { id: 2, name: 'Meruru', presetId: 'meruru' },
    ],
    repairInstruction:
      'Repair only the structure. Do not change roles, clothing, or core interactions.',
  });

  assert.match(request, /Character 1 = Ema \(preset ema\)/);
  assert.match(request, /Character 2 = Meruru \(preset meruru\)/);
  assert.match(request, /MISSING_CHARACTER_UC/);
  assert.match(request, /UNKNOWN_INTERACTION_ROLE/);
  assert.match(request, /Character 1 Prompt: silver hair/);
  assert.match(request, /Do not change roles, clothing, or core interactions/);
  assert.doesNotMatch(request, /undefined/);
});

test('marks an exhausted plan as a frozen degraded fallback without mutating it', async () => {
  const { markSafeFallback } = await import('../src/repair-policy.js');
  const plan = Object.freeze({
    schemaVersion: 1,
    slots: Object.freeze([{ id: 1 }]),
    warnings: Object.freeze([]),
  });

  const fallback = markSafeFallback(plan);

  assert.notEqual(fallback, plan);
  assert.deepEqual(fallback.warnings, [{ code: 'REPAIR_EXHAUSTED' }]);
  assert.equal(fallback.degraded, true);
  assert.equal(fallback.repairStatus, 'safe-fallback');
  assert.equal(Object.isFrozen(fallback), true);
  assert.equal(Object.isFrozen(fallback.warnings), true);
  assert.equal(plan.degraded, undefined);
});
