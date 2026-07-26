import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('applies every controlled insertion exactly once and is idempotent by marker', async () => {
  const { applyTextPatch } = await import('../src/controlled-patch.js');
  const source = 'import { x } from "./x.js";\n\nfunction run() {}\n';
  const operations = [
    {
      id: 'bridge-import',
      anchor: 'import { x } from "./x.js";',
      position: 'after',
      content: '\nimport { bridge } from "./bridge.js";',
    },
  ];

  const first = applyTextPatch(source, operations);
  assert.equal(first.changed, true);
  assert.match(first.text, /regional-bridge:bridge-import:begin/);
  assert.equal(first.appliedOperations.length, 1);

  const second = applyTextPatch(first.text, operations);
  assert.equal(second.changed, false);
  assert.equal(second.text, first.text);
  assert.deepEqual(second.appliedOperations, []);
});

test('fails closed when a controlled patch anchor is missing or ambiguous', async () => {
  const { applyTextPatch } = await import('../src/controlled-patch.js');
  const operation = {
    id: 'one',
    anchor: 'const seam = true;',
    position: 'before',
    content: 'hook();\n',
  };

  assert.throws(() => applyTextPatch('const other = true;\n', [operation]), {
    code: 'PATCH_ANCHOR_MISMATCH',
  });
  assert.throws(
    () =>
      applyTextPatch(
        'const seam = true;\nconst seam = true;\n',
        [operation],
      ),
    { code: 'PATCH_ANCHOR_MISMATCH' },
  );
});

test('resolves patch targets only inside the approved root and blocks the active install', async () => {
  const { resolveApprovedTarget } = await import('../src/controlled-patch.js');
  const root = path.resolve('safe-testbed');
  const active = path.resolve('active', 'st-chatu8');

  assert.equal(
    resolveApprovedTarget('st-chatu8/index.js', {
      approvedRoot: root,
      forbiddenRoots: [active],
    }),
    path.join(root, 'st-chatu8', 'index.js'),
  );
  assert.throws(
    () =>
      resolveApprovedTarget('../active/st-chatu8/index.js', {
        approvedRoot: root,
        forbiddenRoots: [active],
      }),
    { code: 'TARGET_OUTSIDE_APPROVED_ROOT' },
  );
  assert.throws(
    () =>
      resolveApprovedTarget(path.join(active, 'index.js'), {
        approvedRoot: active,
        forbiddenRoots: [active],
      }),
    { code: 'ACTIVE_INSTALL_FORBIDDEN' },
  );
});

test('requires an explicit double gate before an active installation can be targeted', async () => {
  const { assertTargetAuthorization } = await import('../src/controlled-patch.js');

  assert.doesNotThrow(() =>
    assertTargetAuthorization({ targetKind: 'testbed' }),
  );
  assert.throws(
    () => assertTargetAuthorization({ targetKind: 'active' }),
    { code: 'ACTIVE_APPROVAL_REQUIRED' },
  );
  assert.throws(
    () =>
      assertTargetAuthorization({
        targetKind: 'active',
        activeApproval: 'yes',
      }),
    { code: 'ACTIVE_APPROVAL_REQUIRED' },
  );
  assert.doesNotThrow(() =>
    assertTargetAuthorization({
      targetKind: 'active',
      activeApproval: 'APPLY_TO_ACTIVE',
    }),
  );
});

test('rejects an existing target that escapes through a directory junction', async () => {
  const { resolveApprovedExistingTarget } =
    await import('../src/controlled-patch.js');
  const directory = await mkdtemp(path.join(tmpdir(), 'regional-junction-'));
  const approvedRoot = path.join(directory, 'approved');
  const outsideRoot = path.join(directory, 'outside');
  const junction = path.join(approvedRoot, 'linked');
  await mkdir(approvedRoot);
  await mkdir(outsideRoot);
  await writeFile(path.join(outsideRoot, 'index.js'), 'safe();\n', 'utf8');
  await symlink(outsideRoot, junction, 'junction');

  try {
    await assert.rejects(
      () =>
        resolveApprovedExistingTarget('linked/index.js', {
          approvedRoot,
        }),
      { code: 'TARGET_OUTSIDE_APPROVED_ROOT' },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('validates a temporary candidate before swapping and preserves the original on failure', async () => {
  const { applyPatchTransaction } = await import('../src/controlled-patch.js');
  const directory = await mkdtemp(path.join(tmpdir(), 'regional-patch-fail-'));
  const targetFile = path.join(directory, 'index.js');
  await writeFile(targetFile, 'const seam = true;\n', 'utf8');

  try {
    await assert.rejects(
      () =>
        applyPatchTransaction({
          targetFile,
          backupDirectory: path.join(directory, 'backups'),
          operations: [
            {
              id: 'hook',
              anchor: 'const seam = true;',
              position: 'before',
              content: 'hook();\n',
            },
          ],
          validateCandidate: async () => {
            throw new Error('candidate rejected');
          },
        }),
      /candidate rejected/,
    );
    assert.equal(await readFile(targetFile, 'utf8'), 'const seam = true;\n');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('swaps a validated candidate and can restore its exact backup', async () => {
  const {
    applyPatchTransaction,
    rollbackPatchTransaction,
  } = await import('../src/controlled-patch.js');
  const directory = await mkdtemp(path.join(tmpdir(), 'regional-patch-pass-'));
  const targetFile = path.join(directory, 'index.js');
  const original = 'const seam = true;\n';
  await writeFile(targetFile, original, 'utf8');

  try {
    const result = await applyPatchTransaction({
      targetFile,
      backupDirectory: path.join(directory, 'backups'),
      operations: [
        {
          id: 'hook',
          anchor: 'const seam = true;',
          position: 'after',
          content: '\nhook();',
        },
      ],
      validateCandidate: async (candidateFile) => {
        assert.match(await readFile(candidateFile, 'utf8'), /hook\(\)/);
      },
    });
    assert.equal(result.changed, true);
    assert.match(result.backupSha256, /^sha256:[a-f0-9]{64}$/);
    assert.match(await readFile(targetFile, 'utf8'), /hook\(\)/);
    assert.equal(await readFile(result.backupFile, 'utf8'), original);

    await rollbackPatchTransaction({
      targetFile,
      backupFile: result.backupFile,
      expectedBackupSha256: result.backupSha256,
    });
    assert.equal(await readFile(targetFile, 'utf8'), original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('refuses a rollback when the backup no longer matches its recorded hash', async () => {
  const {
    applyPatchTransaction,
    rollbackPatchTransaction,
  } = await import('../src/controlled-patch.js');
  const directory = await mkdtemp(path.join(tmpdir(), 'regional-patch-tamper-'));
  const targetFile = path.join(directory, 'index.js');
  await writeFile(targetFile, 'const seam = true;\n', 'utf8');

  try {
    const result = await applyPatchTransaction({
      targetFile,
      backupDirectory: path.join(directory, 'backups'),
      operations: [
        {
          id: 'hook',
          anchor: 'const seam = true;',
          position: 'after',
          content: '\nhook();',
        },
      ],
    });
    const patched = await readFile(targetFile, 'utf8');
    await writeFile(result.backupFile, 'tampered();\n', 'utf8');

    await assert.rejects(
      () =>
        rollbackPatchTransaction({
          targetFile,
          backupFile: result.backupFile,
          expectedBackupSha256: result.backupSha256,
        }),
      { code: 'BACKUP_HASH_MISMATCH' },
    );
    assert.equal(await readFile(targetFile, 'utf8'), patched);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('preserves recovery paths when candidate swap and automatic restore both fail', async () => {
  const { swapCandidate } = await import('../src/controlled-patch.js');
  const renameCalls = [];
  const renameFile = async (source, destination) => {
    renameCalls.push([source, destination]);
    if (renameCalls.length >= 2) {
      throw new Error(`simulated rename failure ${renameCalls.length}`);
    }
  };

  await assert.rejects(
    () =>
      swapCandidate('target.js', 'candidate.js', {
        renameFile,
        removeFile: async () => {},
      }),
    (error) => {
      assert.equal(error.code, 'RECOVERY_REQUIRED');
      assert.equal(error.recovery.targetFile, 'target.js');
      assert.equal(error.recovery.candidateFile, 'candidate.js');
      assert.match(error.recovery.displacedFile, /displaced-.+\.js$/);
      return true;
    },
  );
  assert.equal(renameCalls.length, 3);
});
