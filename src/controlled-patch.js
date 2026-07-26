import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

function codedError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function countOccurrences(text, needle) {
  if (!needle) return 0;
  let count = 0;
  let offset = 0;
  while ((offset = text.indexOf(needle, offset)) !== -1) {
    count += 1;
    offset += needle.length;
  }
  return count;
}

function markerFor(id, edge) {
  return `// regional-bridge:${id}:${edge}`;
}

async function sha256File(file) {
  const content = await readFile(file);
  return `sha256:${createHash('sha256').update(content).digest('hex')}`;
}

export function applyTextPatch(sourceText, operations) {
  let text = String(sourceText);
  const appliedOperations = [];
  const seenIds = new Set();

  for (const operation of operations ?? []) {
    const id = String(operation?.id ?? '').trim();
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(id) || seenIds.has(id)) {
      throw codedError(`Invalid or duplicate patch operation id: ${id}`, 'INVALID_PATCH');
    }
    seenIds.add(id);

    const beginMarker = markerFor(id, 'begin');
    const endMarker = markerFor(id, 'end');
    const hasBegin = text.includes(beginMarker);
    const hasEnd = text.includes(endMarker);
    if (hasBegin || hasEnd) {
      if (hasBegin && hasEnd) continue;
      throw codedError(`Incomplete patch marker for ${id}`, 'CORRUPT_PATCH_MARKER');
    }

    const anchor = String(operation.anchor ?? '');
    const occurrenceCount = countOccurrences(text, anchor);
    if (!anchor || occurrenceCount !== 1) {
      throw codedError(
        `Patch anchor for ${id} matched ${occurrenceCount} times; expected exactly once`,
        'PATCH_ANCHOR_MISMATCH',
      );
    }
    if (!['before', 'after'].includes(operation.position)) {
      throw codedError(`Unsupported patch position for ${id}`, 'INVALID_PATCH');
    }

    const content = String(operation.content ?? '').replace(/\s+$/, '');
    const block = `${beginMarker}\n${content}\n${endMarker}`;
    const replacement =
      operation.position === 'before'
        ? `${block}\n${anchor}`
        : `${anchor}\n${block}`;
    text = text.replace(anchor, replacement);
    appliedOperations.push(id);
  }

  return {
    changed: appliedOperations.length > 0,
    text,
    appliedOperations,
  };
}

function normalizeForComparison(filePath) {
  const normalized = path.resolve(filePath);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isWithin(candidate, root) {
  const relative = path.relative(root, candidate);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== '..' &&
      !path.isAbsolute(relative))
  );
}

export function resolveApprovedTarget(
  target,
  { approvedRoot, forbiddenRoots = [] },
) {
  const root = path.resolve(approvedRoot);
  const resolved = path.isAbsolute(target)
    ? path.resolve(target)
    : path.resolve(root, target);
  const comparableRoot = normalizeForComparison(root);
  const comparableTarget = normalizeForComparison(resolved);

  if (!isWithin(comparableTarget, comparableRoot)) {
    throw codedError(
      `Target is outside the approved root: ${resolved}`,
      'TARGET_OUTSIDE_APPROVED_ROOT',
    );
  }
  for (const forbiddenRoot of forbiddenRoots) {
    const comparableForbidden = normalizeForComparison(forbiddenRoot);
    if (isWithin(comparableTarget, comparableForbidden)) {
      throw codedError(
        `Target is inside a forbidden active installation: ${resolved}`,
        'ACTIVE_INSTALL_FORBIDDEN',
      );
    }
  }
  return resolved;
}

export async function resolveApprovedExistingTarget(
  target,
  { approvedRoot, forbiddenRoots = [] },
) {
  const lexicalTarget = resolveApprovedTarget(target, {
    approvedRoot,
    forbiddenRoots,
  });
  const [canonicalRoot, canonicalTarget, ...canonicalForbiddenRoots] =
    await Promise.all([
      realpath(approvedRoot),
      realpath(lexicalTarget),
      ...forbiddenRoots.map(async (forbiddenRoot) =>
        realpath(forbiddenRoot).catch(() => path.resolve(forbiddenRoot)),
      ),
    ]);
  return resolveApprovedTarget(canonicalTarget, {
    approvedRoot: canonicalRoot,
    forbiddenRoots: canonicalForbiddenRoots,
  });
}

export function assertTargetAuthorization({
  targetKind,
  activeApproval,
}) {
  if (targetKind === 'testbed') return;
  if (targetKind === 'active' && activeApproval === 'APPLY_TO_ACTIVE') return;
  if (targetKind === 'active') {
    throw codedError(
      'An active installation requires the exact APPLY_TO_ACTIVE approval gate',
      'ACTIVE_APPROVAL_REQUIRED',
    );
  }
  throw codedError(`Unsupported target kind: ${targetKind}`, 'INVALID_TARGET_KIND');
}

export async function swapCandidate(
  targetFile,
  candidateFile,
  { renameFile = rename, removeFile = rm } = {},
) {
  const displacedFile = createSiblingPath(targetFile, 'displaced');
  await renameFile(targetFile, displacedFile);
  try {
    await renameFile(candidateFile, targetFile);
  } catch (swapError) {
    try {
      await renameFile(displacedFile, targetFile);
    } catch (recoveryError) {
      const error = codedError(
        'Candidate swap failed and automatic restoration also failed',
        'RECOVERY_REQUIRED',
      );
      error.recovery = {
        targetFile,
        candidateFile,
        displacedFile,
      };
      error.swapError = swapError;
      error.recoveryError = recoveryError;
      throw error;
    }
    throw swapError;
  }
  await removeFile(displacedFile, { force: true }).catch(() => {});
}

function createSiblingPath(targetFile, purpose) {
  const parsed = path.parse(targetFile);
  return path.join(
    parsed.dir,
    `${parsed.name}.regional-bridge-${purpose}-${randomUUID()}${parsed.ext}`,
  );
}

export async function applyPatchTransaction({
  targetFile,
  backupDirectory,
  operations,
  validateCandidate = async () => {},
}) {
  const original = await readFile(targetFile, 'utf8');
  const patch = applyTextPatch(original, operations);
  if (!patch.changed) {
    return {
      changed: false,
      backupFile: null,
      appliedOperations: [],
    };
  }

  const targetStats = await stat(targetFile);
  const candidateFile = createSiblingPath(targetFile, 'candidate');
  await writeFile(candidateFile, patch.text, { encoding: 'utf8', flag: 'wx' });
  await chmod(candidateFile, targetStats.mode);

  try {
    await validateCandidate(candidateFile);
    await mkdir(backupDirectory, { recursive: true });
    const backupFile = path.join(
      backupDirectory,
      `${path.basename(targetFile)}.${Date.now()}.${randomUUID()}.bak`,
    );
    await copyFile(targetFile, backupFile);
    const backupSha256 = await sha256File(backupFile);
    await swapCandidate(targetFile, candidateFile);
    return {
      changed: true,
      backupFile,
      backupSha256,
      appliedOperations: patch.appliedOperations,
    };
  } catch (error) {
    if (error?.code !== 'RECOVERY_REQUIRED') {
      await rm(candidateFile, { force: true });
    }
    throw error;
  }
}

export async function rollbackPatchTransaction({
  targetFile,
  backupFile,
  expectedBackupSha256,
  validateCandidate = async () => {},
}) {
  if (!/^sha256:[a-f0-9]{64}$/.test(expectedBackupSha256 ?? '')) {
    throw codedError('A valid recorded backup hash is required', 'INVALID_BACKUP_HASH');
  }
  const actualBackupSha256 = await sha256File(backupFile);
  if (actualBackupSha256 !== expectedBackupSha256) {
    throw codedError(
      `Backup hash mismatch: expected ${expectedBackupSha256}, got ${actualBackupSha256}`,
      'BACKUP_HASH_MISMATCH',
    );
  }
  const candidateFile = createSiblingPath(targetFile, 'rollback');
  await copyFile(backupFile, candidateFile);
  try {
    await validateCandidate(candidateFile);
    await swapCandidate(targetFile, candidateFile);
  } catch (error) {
    if (error?.code !== 'RECOVERY_REQUIRED') {
      await rm(candidateFile, { force: true });
    }
    throw error;
  }
  return { restored: true, backupFile };
}
