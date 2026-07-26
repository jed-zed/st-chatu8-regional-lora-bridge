const MAX_SAFE_SEED = 9_007_199_254_740_881n;
const FNV_OFFSET = 14_695_981_039_346_656_037n;
const FNV_PRIME = 1_099_511_628_211n;
const UINT64_MASK = (1n << 64n) - 1n;

function deriveSeed(masterSeed, label) {
  let hash = (FNV_OFFSET ^ BigInt(masterSeed)) & UINT64_MASK;
  for (const character of label) {
    hash ^= BigInt(character.codePointAt(0));
    hash = (hash * FNV_PRIME) & UINT64_MASK;
  }
  return Number(hash % MAX_SAFE_SEED);
}

export function deriveStageSeeds(masterSeed, roleIds) {
  if (!Number.isSafeInteger(masterSeed) || masterSeed < 0) {
    throw new RangeError('masterSeed must be a non-negative safe integer');
  }

  return {
    initial: masterSeed,
    refine: Object.fromEntries(
      roleIds.map((roleId) => [roleId, deriveSeed(masterSeed, `refine:${roleId}`)]),
    ),
  };
}

export function createPlanRecord(
  plan,
  {
    planId,
    sourceMesId,
    swipeId,
    masterSeed,
    configFingerprint,
    createdAt,
  },
) {
  const planSnapshot = structuredClone(plan);
  return {
    recordVersion: 1,
    planId,
    sourceMesId,
    swipeId,
    masterSeed,
    stageSeeds: deriveStageSeeds(
      masterSeed,
      planSnapshot.slots.map((slot) => slot.id),
    ),
    configFingerprint,
    createdAt,
    plan: planSnapshot,
  };
}

export function decideReplay(
  record,
  { configFingerprint, forceReparse = false, nextMasterSeed },
) {
  if (forceReparse) {
    return {
      action: 'rebuild',
      reason: 'REPARSE_REQUESTED',
      auditRecord: record,
    };
  }
  if (record.configFingerprint !== configFingerprint) {
    return {
      action: 'rebuild',
      reason: 'CONFIG_CHANGED',
      auditRecord: record,
    };
  }
  if (
    !Number.isSafeInteger(nextMasterSeed) ||
    nextMasterSeed < 0 ||
    nextMasterSeed === record.masterSeed
  ) {
    throw new RangeError(
      'nextMasterSeed must be a new non-negative safe integer',
    );
  }
  return {
    action: 'reuse-plan',
    plan: record.plan,
    previousMasterSeed: record.masterSeed,
    masterSeed: nextMasterSeed,
    stageSeeds: deriveStageSeeds(
      nextMasterSeed,
      record.plan.slots.map((slot) => slot.id),
    ),
  };
}

function canonicalize(value, ancestors = new WeakSet()) {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item, ancestors));
  }
  if (value && typeof value === 'object') {
    if (ancestors.has(value)) throw new TypeError('Configuration must not contain cycles');
    ancestors.add(value);
    const result = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) {
        result[key] = canonicalize(value[key], ancestors);
      }
    }
    ancestors.delete(value);
    return result;
  }
  return value;
}

export async function fingerprintConfiguration(configuration) {
  const canonicalJson = JSON.stringify(canonicalize(configuration));
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonicalJson),
  );
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `sha256:${hex}`;
}
