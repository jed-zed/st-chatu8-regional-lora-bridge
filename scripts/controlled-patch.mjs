import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  applyPatchTransaction,
  applyTextPatch,
  assertTargetAuthorization,
  resolveApprovedExistingTarget,
  resolveApprovedTarget,
  rollbackPatchTransaction,
} from '../src/controlled-patch.js';

function parseArguments(argv) {
  const [command, ...rest] = argv;
  const options = { forbiddenRoots: [] };
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    const value = rest[index + 1];
    if (argument === '--forbid-root') {
      if (!value) throw new Error('--forbid-root requires a value');
      options.forbiddenRoots.push(value);
      index += 1;
      continue;
    }
    const optionNames = {
      '--manifest': 'manifestFile',
      '--approved-root': 'approvedRoot',
      '--target-kind': 'targetKind',
      '--active-root': 'activeRoot',
      '--active-approval': 'activeApproval',
      '--backup-dir': 'backupDirectory',
      '--backup-file': 'backupFile',
      '--backup-sha256': 'backupSha256',
    };
    const optionName = optionNames[argument];
    if (!optionName || !value) throw new Error(`Unknown or incomplete option: ${argument}`);
    options[optionName] = value;
    index += 1;
  }
  return { command, options };
}

function requireOption(options, name) {
  if (!options[name]) throw new Error(`Missing required option: ${name}`);
}

async function checkJavaScript(candidateFile) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--check', candidateFile], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Candidate syntax check failed: ${stderr.trim()}`));
      }
    });
  });
}

async function loadManifest(manifestFile) {
  const manifest = JSON.parse(await readFile(path.resolve(manifestFile), 'utf8'));
  if (
    manifest?.patchVersion !== 1 ||
    typeof manifest.targetFile !== 'string' ||
    !Array.isArray(manifest.operations)
  ) {
    throw new Error('Invalid controlled patch manifest');
  }
  return manifest;
}

async function validateDryRun(text) {
  const directory = await mkdtemp(path.join(tmpdir(), 'regional-bridge-dry-run-'));
  const candidateFile = path.join(directory, 'candidate.js');
  try {
    await writeFile(candidateFile, text, 'utf8');
    await checkJavaScript(candidateFile);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const { command, options } = parseArguments(process.argv.slice(2));
requireOption(options, 'manifestFile');
requireOption(options, 'approvedRoot');
requireOption(options, 'targetKind');
requireOption(options, 'activeRoot');
assertTargetAuthorization(options);
const activeRoot = await resolveApprovedExistingTarget('.', {
  approvedRoot: options.activeRoot,
});
const effectiveForbiddenRoots =
  options.targetKind === 'testbed'
    ? [...new Set([...options.forbiddenRoots, activeRoot])]
    : options.forbiddenRoots;

const manifest = await loadManifest(options.manifestFile);
const targetFile = await resolveApprovedExistingTarget(manifest.targetFile, {
  approvedRoot: options.approvedRoot,
  forbiddenRoots: effectiveForbiddenRoots,
});
if (options.targetKind === 'active') {
  await resolveApprovedExistingTarget(targetFile, {
    approvedRoot: activeRoot,
    forbiddenRoots: options.forbiddenRoots,
  });
}

if (command === 'dry-run') {
  const source = await readFile(targetFile, 'utf8');
  const result = applyTextPatch(source, manifest.operations);
  await validateDryRun(result.text);
  process.stdout.write(
    `${JSON.stringify({
      command,
      changed: result.changed,
      targetFile,
      appliedOperations: result.appliedOperations,
    })}\n`,
  );
} else if (command === 'apply') {
  const backupDirectory = resolveApprovedTarget(
    options.backupDirectory ?? '.regional-bridge-backups',
    {
      approvedRoot: options.approvedRoot,
      forbiddenRoots: effectiveForbiddenRoots,
    },
  );
  await mkdir(backupDirectory, { recursive: true });
  await resolveApprovedExistingTarget(backupDirectory, {
    approvedRoot: options.approvedRoot,
    forbiddenRoots: effectiveForbiddenRoots,
  });
  const result = await applyPatchTransaction({
    targetFile,
    backupDirectory,
    operations: manifest.operations,
    validateCandidate: checkJavaScript,
  });
  process.stdout.write(
    `${JSON.stringify({ command, targetFile, ...result })}\n`,
  );
} else if (command === 'rollback') {
  requireOption(options, 'backupFile');
  requireOption(options, 'backupSha256');
  const backupFile = await resolveApprovedExistingTarget(options.backupFile, {
    approvedRoot: options.approvedRoot,
    forbiddenRoots: effectiveForbiddenRoots,
  });
  const result = await rollbackPatchTransaction({
    targetFile,
    backupFile,
    expectedBackupSha256: options.backupSha256,
    validateCandidate: checkJavaScript,
  });
  process.stdout.write(
    `${JSON.stringify({ command, targetFile, ...result })}\n`,
  );
} else {
  throw new Error('Command must be dry-run, apply, or rollback');
}
