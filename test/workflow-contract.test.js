import assert from 'node:assert/strict';
import test from 'node:test';

const workflowText = '{"1":{"class_type":"Example"}}\n';
const workflowHash =
  'sha256:e96271cd1e63b1aa75353d33a51f672e7c9e5ef4a9347f5c5100577636993f2b';

function contract(overrides = {}) {
  return {
    contractVersion: '1.0.0',
    workflowSha256: workflowHash,
    capabilities: {
      minRoles: 1,
      maxRoles: 4,
      multipleLorasPerRole: true,
      noLoraRole: true,
      perRoleNegative: true,
      normalizedCoordinates: true,
      directedInteractions: true,
      deterministicStageSeeds: true,
    },
    bindings: {
      scenePrompt: { kind: 'placeholder', key: 'scene' },
      roleSlots: { kind: 'indexed', keyPattern: 'role.{N}' },
    },
    ...overrides,
  };
}

test('accepts a matching versioned workflow contract with required capabilities', async () => {
  const { verifyWorkflowContract } = await import('../src/workflow-contract.js');
  const result = await verifyWorkflowContract({
    contract: contract(),
    workflowText,
    expectedContractVersion: '1.0.0',
    requiredCapabilities: [
      'multipleLorasPerRole',
      'noLoraRole',
      'directedInteractions',
    ],
  });

  assert.deepEqual(result, {
    ok: true,
    issues: [],
    actualWorkflowSha256: workflowHash,
  });
});

test('fails closed on workflow hash, version, or capability drift', async () => {
  const { verifyWorkflowContract } = await import('../src/workflow-contract.js');
  const result = await verifyWorkflowContract({
    contract: contract({
      contractVersion: '2.0.0',
      workflowSha256: `sha256:${'0'.repeat(64)}`,
      capabilities: {
        ...contract().capabilities,
        multipleLorasPerRole: false,
      },
    }),
    workflowText,
    expectedContractVersion: '1.0.0',
    requiredCapabilities: ['multipleLorasPerRole'],
  });

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.issues.map((issue) => issue.code),
    [
      'CONTRACT_VERSION_MISMATCH',
      'WORKFLOW_HASH_MISMATCH',
      'MISSING_WORKFLOW_CAPABILITY',
    ],
  );
});

test('rejects an incomplete contract before hashing or adapting a workflow', async () => {
  const { verifyWorkflowContract } = await import('../src/workflow-contract.js');
  const result = await verifyWorkflowContract({
    contract: {
      contractVersion: '1.0.0',
      capabilities: {},
      bindings: {},
    },
    workflowText,
    expectedContractVersion: '1.0.0',
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.issues, [
    { code: 'INVALID_WORKFLOW_HASH' },
    { code: 'INVALID_ROLE_CAPABILITY_RANGE' },
    { code: 'EMPTY_WORKFLOW_BINDINGS' },
  ]);
  assert.equal(result.actualWorkflowSha256, null);
});

test('rejects missing expected versions and unusable workflow bindings', async () => {
  const { verifyWorkflowContract } = await import('../src/workflow-contract.js');
  const result = await verifyWorkflowContract({
    contract: contract({
      bindings: {
        junk: null,
      },
    }),
    workflowText,
    requiredCapabilities: ['multipleLorasPerRole', 'multipleLorasPerRole', 7],
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.issues, [
    { code: 'INVALID_EXPECTED_CONTRACT_VERSION' },
    { code: 'INVALID_SCENE_PROMPT_BINDING' },
    { code: 'INVALID_ROLE_SLOTS_BINDING' },
    { code: 'INVALID_REQUIRED_CAPABILITIES' },
  ]);
  assert.equal(result.actualWorkflowSha256, null);
});

test('rejects a malformed contract version even when its workflow hash matches', async () => {
  const { verifyWorkflowContract } = await import('../src/workflow-contract.js');
  const result = await verifyWorkflowContract({
    contract: contract({ contractVersion: '' }),
    workflowText,
    expectedContractVersion: '1.0.0',
  });

  assert.deepEqual(result.issues, [{ code: 'INVALID_CONTRACT_VERSION' }]);
  assert.equal(result.actualWorkflowSha256, null);
});
