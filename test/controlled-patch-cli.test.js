import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cliFile = fileURLToPath(
  new URL('../scripts/controlled-patch.mjs', import.meta.url),
);

async function runCli(argumentsList) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliFile, ...argumentsList], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('CLI dry-runs, applies, and hash-verifies a full Testbed rollback cycle', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'regional-cli-'));
  const activeDirectory = path.join(directory, 'active');
  const targetFile = path.join(directory, 'index.js');
  const manifestFile = path.join(directory, 'patch.json');
  const original = 'const seam = true;\n';
  await mkdir(activeDirectory);
  await writeFile(targetFile, original, 'utf8');
  await writeFile(
    manifestFile,
    JSON.stringify({
      patchVersion: 1,
      targetFile: 'index.js',
      operations: [
        {
          id: 'hook',
          anchor: 'const seam = true;',
          position: 'after',
          content: '\nhook();',
        },
      ],
    }),
    'utf8',
  );

  const commonArguments = [
    '--manifest',
    manifestFile,
    '--approved-root',
    directory,
    '--target-kind',
    'testbed',
    '--active-root',
    activeDirectory,
    '--forbid-root',
    activeDirectory,
  ];

  try {
    const dryRun = await runCli(['dry-run', ...commonArguments]);
    assert.equal(dryRun.code, 0, dryRun.stderr);
    assert.equal(JSON.parse(dryRun.stdout).changed, true);
    assert.equal(await readFile(targetFile, 'utf8'), original);

    const apply = await runCli(['apply', ...commonArguments]);
    assert.equal(apply.code, 0, apply.stderr);
    const applyResult = JSON.parse(apply.stdout);
    assert.match(applyResult.backupSha256, /^sha256:[a-f0-9]{64}$/);
    assert.match(await readFile(targetFile, 'utf8'), /hook\(\)/);

    const rollback = await runCli([
      'rollback',
      ...commonArguments,
      '--backup-file',
      applyResult.backupFile,
      '--backup-sha256',
      applyResult.backupSha256,
    ]);
    assert.equal(rollback.code, 0, rollback.stderr);
    assert.equal(await readFile(targetFile, 'utf8'), original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('CLI refuses to place backups outside the approved Testbed root', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'regional-cli-boundary-'));
  const targetFile = path.join(directory, 'index.js');
  const manifestFile = path.join(directory, 'patch.json');
  const activeDirectory = path.join(directory, 'active');
  await mkdir(activeDirectory);
  await writeFile(targetFile, 'const seam = true;\n', 'utf8');
  await writeFile(
    manifestFile,
    JSON.stringify({
      patchVersion: 1,
      targetFile: 'index.js',
      operations: [
        {
          id: 'hook',
          anchor: 'const seam = true;',
          position: 'after',
          content: '\nhook();',
        },
      ],
    }),
    'utf8',
  );

  try {
    const result = await runCli([
      'apply',
      '--manifest',
      manifestFile,
      '--approved-root',
      directory,
      '--target-kind',
      'testbed',
      '--active-root',
      activeDirectory,
      '--forbid-root',
      activeDirectory,
      '--backup-dir',
      path.join(path.dirname(directory), 'outside-backups'),
    ]);
    assert.notEqual(result.code, 0);
    assert.match(result.stderr, /TARGET_OUTSIDE_APPROVED_ROOT|outside the approved root/);
    assert.equal(await readFile(targetFile, 'utf8'), 'const seam = true;\n');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('CLI cannot label the active root as a Testbed by supplying an unrelated forbidden root', async () => {
  const activeDirectory = await mkdtemp(
    path.join(tmpdir(), 'regional-cli-active-gate-'),
  );
  const unrelatedDirectory = await mkdtemp(
    path.join(tmpdir(), 'regional-cli-unrelated-'),
  );
  const targetFile = path.join(activeDirectory, 'index.js');
  const manifestFile = path.join(activeDirectory, 'patch.json');
  await writeFile(targetFile, 'const seam = true;\n', 'utf8');
  await writeFile(
    manifestFile,
    JSON.stringify({
      patchVersion: 1,
      targetFile: 'index.js',
      operations: [
        {
          id: 'hook',
          anchor: 'const seam = true;',
          position: 'after',
          content: '\nhook();',
        },
      ],
    }),
    'utf8',
  );

  try {
    const result = await runCli([
      'apply',
      '--manifest',
      manifestFile,
      '--approved-root',
      activeDirectory,
      '--target-kind',
      'testbed',
      '--active-root',
      activeDirectory,
      '--forbid-root',
      unrelatedDirectory,
    ]);
    assert.notEqual(result.code, 0);
    assert.match(result.stderr, /ACTIVE_INSTALL_FORBIDDEN/);
    assert.equal(await readFile(targetFile, 'utf8'), 'const seam = true;\n');
  } finally {
    await rm(activeDirectory, { recursive: true, force: true });
    await rm(unrelatedDirectory, { recursive: true, force: true });
  }
});
