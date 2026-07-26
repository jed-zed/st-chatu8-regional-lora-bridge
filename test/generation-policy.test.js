import assert from 'node:assert/strict';
import test from 'node:test';

test('falls back to legacy only before a regional prompt is submitted', async () => {
  const { decideGenerationFailure } = await import('../src/generation-policy.js');

  assert.deepEqual(decideGenerationFailure({ phase: 'preflight' }), {
    action: 'fallback-legacy',
    warning: { code: 'REGIONAL_PREFLIGHT_FAILED' },
  });
  for (const phase of ['submitted', 'queued', 'running']) {
    assert.deepEqual(decideGenerationFailure({ phase }), {
      action: 'stop-with-warning',
      warning: { code: 'REGIONAL_GENERATION_FAILED', phase },
    });
  }
});

test('creates a deterministic hidden stage schedule from locked role IDs and seeds', async () => {
  const { createStageSchedule } = await import('../src/generation-policy.js');
  const schedule = createStageSchedule({
    roleIds: [1, 2, 3, 4],
    stageSeeds: {
      initial: 100,
      refine: { 1: 101, 2: 102, 3: 103, 4: 104 },
    },
  });

  assert.deepEqual(schedule, [
    { id: 'initial', kind: 'initial', seed: 100, roleId: null },
    { id: 'refine:1', kind: 'refine', seed: 101, roleId: 1 },
    { id: 'refine:2', kind: 'refine', seed: 102, roleId: 2 },
    { id: 'refine:3', kind: 'refine', seed: 103, roleId: 3 },
    { id: 'refine:4', kind: 'refine', seed: 104, roleId: 4 },
  ]);
  assert.equal(Object.isFrozen(schedule), true);
  assert.equal(Object.isFrozen(schedule[0]), true);
});

test('cancellation interrupts current work, skips remaining stages, and cleans intermediates', async () => {
  const { decideCancellation } = await import('../src/generation-policy.js');
  const result = decideCancellation([
    { id: 'initial', status: 'completed', artifactId: 'tmp-initial' },
    { id: 'refine:1', status: 'completed', artifactId: 'tmp-role-1' },
    { id: 'refine:2', status: 'running', artifactId: null },
    { id: 'refine:3', status: 'pending', artifactId: null },
  ]);

  assert.deepEqual(result, {
    interruptCurrent: true,
    runningStageIds: ['refine:2'],
    skipStageIds: ['refine:3'],
    cleanupArtifactIds: ['tmp-initial', 'tmp-role-1'],
    insertIntoChat: false,
  });
});
