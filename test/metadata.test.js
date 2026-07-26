import assert from 'node:assert/strict';
import test from 'node:test';

async function loadMetadataModule() {
  try {
    return await import('../src/metadata.js');
  } catch {
    assert.fail('Hidden plan metadata is not implemented yet');
  }
}

test('derives stable per-stage seeds from one safe integer master seed', async () => {
  const { deriveStageSeeds } = await loadMetadataModule();

  const first = deriveStageSeeds(123456789, [1, 2, 3, 4]);
  const second = deriveStageSeeds(123456789, [1, 2, 3, 4]);

  assert.deepEqual(first, second);
  assert.equal(first.initial, 123456789);
  assert.deepEqual(Object.keys(first.refine), ['1', '2', '3', '4']);
  assert.equal(new Set(Object.values(first.refine)).size, 4);
  for (const seed of Object.values(first.refine)) {
    assert.equal(Number.isSafeInteger(seed), true);
    assert.equal(seed >= 0, true);
  }
});

test('stores a replayable hidden record and rebuilds when current configuration changed', async () => {
  const { createPlanRecord, decideReplay, deriveStageSeeds } =
    await loadMetadataModule();
  const plan = {
    schemaVersion: 1,
    roleCount: 2,
    slots: [{ id: 1 }, { id: 2 }],
  };
  const record = createPlanRecord(plan, {
    planId: 'plan-123',
    sourceMesId: 42,
    swipeId: 3,
    masterSeed: 987654321,
    configFingerprint: 'sha256:old',
    createdAt: '2026-07-26T00:00:00.000Z',
  });

  assert.deepEqual(record, {
    recordVersion: 1,
    planId: 'plan-123',
    sourceMesId: 42,
    swipeId: 3,
    masterSeed: 987654321,
    stageSeeds: deriveExpectedSeeds(record),
    configFingerprint: 'sha256:old',
    createdAt: '2026-07-26T00:00:00.000Z',
    plan,
  });
  assert.deepEqual(
    decideReplay(record, {
      configFingerprint: 'sha256:old',
      nextMasterSeed: 123456789,
    }),
    {
      action: 'reuse-plan',
      plan,
      previousMasterSeed: 987654321,
      masterSeed: 123456789,
      stageSeeds: deriveStageSeeds(123456789, [1, 2]),
    },
  );
  assert.deepEqual(decideReplay(record, { configFingerprint: 'sha256:new' }), {
    action: 'rebuild',
    reason: 'CONFIG_CHANGED',
    auditRecord: record,
  });
  assert.deepEqual(
    decideReplay(record, {
      configFingerprint: 'sha256:old',
      forceReparse: true,
      nextMasterSeed: 123456789,
    }),
    {
      action: 'rebuild',
      reason: 'REPARSE_REQUESTED',
      auditRecord: record,
    },
  );
});

test('refuses a regenerate request without a new valid master seed', async () => {
  const { createPlanRecord, decideReplay } = await loadMetadataModule();
  const record = createPlanRecord(
    { slots: [{ id: 1 }] },
    {
      planId: 'plan-1',
      sourceMesId: 1,
      swipeId: 0,
      masterSeed: 123,
      configFingerprint: 'sha256:same',
      createdAt: '2026-07-26T00:00:00.000Z',
    },
  );

  assert.throws(
    () => decideReplay(record, { configFingerprint: 'sha256:same' }),
    /nextMasterSeed must be a new non-negative safe integer/,
  );
  assert.throws(
    () =>
      decideReplay(record, {
        configFingerprint: 'sha256:same',
        nextMasterSeed: 123,
      }),
    /nextMasterSeed must be a new non-negative safe integer/,
  );
});

test('fingerprints role configuration canonically regardless of object key order', async () => {
  let fingerprintConfiguration;
  try {
    ({ fingerprintConfiguration } = await import('../src/metadata.js'));
  } catch {
    assert.fail('Configuration fingerprinting is not implemented yet');
  }

  assert.equal(
    typeof fingerprintConfiguration,
    'function',
    'Configuration fingerprinting is not implemented yet',
  );

  const first = await fingerprintConfiguration({
    roles: [{ id: 1, loras: [{ name: 'ema', weight: 0.8 }] }],
    templateVersion: '1.0.0',
  });
  const reordered = await fingerprintConfiguration({
    templateVersion: '1.0.0',
    roles: [{ loras: [{ weight: 0.8, name: 'ema' }], id: 1 }],
  });
  const changed = await fingerprintConfiguration({
    roles: [{ id: 1, loras: [{ name: 'ema', weight: 0.9 }] }],
    templateVersion: '1.0.0',
  });

  assert.match(first, /^sha256:[a-f0-9]{64}$/);
  assert.equal(first, reordered);
  assert.notEqual(first, changed);
});

function deriveExpectedSeeds(record) {
  const refineIds = Object.keys(record.stageSeeds.refine);
  assert.deepEqual(refineIds, ['1', '2']);
  return record.stageSeeds;
}
