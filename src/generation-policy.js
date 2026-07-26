const POST_SUBMIT_PHASES = new Set(['submitted', 'queued', 'running']);

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export function decideGenerationFailure({ phase }) {
  if (phase === 'preflight') {
    return {
      action: 'fallback-legacy',
      warning: { code: 'REGIONAL_PREFLIGHT_FAILED' },
    };
  }
  if (POST_SUBMIT_PHASES.has(phase)) {
    return {
      action: 'stop-with-warning',
      warning: { code: 'REGIONAL_GENERATION_FAILED', phase },
    };
  }
  throw new RangeError(`Unsupported generation failure phase: ${phase}`);
}

export function createStageSchedule({ roleIds, stageSeeds }) {
  if (
    !Array.isArray(roleIds) ||
    roleIds.length < 1 ||
    roleIds.length > 4 ||
    roleIds.some((roleId, index) => roleId !== index + 1)
  ) {
    throw new RangeError('roleIds must be locked in first-appearance order');
  }
  if (!Number.isSafeInteger(stageSeeds?.initial) || stageSeeds.initial < 0) {
    throw new RangeError('initial stage seed must be a non-negative safe integer');
  }

  const stages = [
    {
      id: 'initial',
      kind: 'initial',
      seed: stageSeeds.initial,
      roleId: null,
    },
  ];
  for (const roleId of roleIds) {
    const seed = stageSeeds?.refine?.[roleId];
    if (!Number.isSafeInteger(seed) || seed < 0) {
      throw new RangeError(
        `refine stage seed for role ${roleId} must be a non-negative safe integer`,
      );
    }
    stages.push({
      id: `refine:${roleId}`,
      kind: 'refine',
      seed,
      roleId,
    });
  }
  return deepFreeze(stages);
}

export function decideCancellation(stages) {
  const runningStageIds = [];
  const skipStageIds = [];
  const cleanupArtifactIds = [];

  for (const stage of stages ?? []) {
    if (stage.status === 'running') runningStageIds.push(stage.id);
    if (stage.status === 'pending') skipStageIds.push(stage.id);
    if (stage.status === 'completed' && stage.artifactId) {
      cleanupArtifactIds.push(stage.artifactId);
    }
  }

  return {
    interruptCurrent: runningStageIds.length > 0,
    runningStageIds,
    skipStageIds,
    cleanupArtifactIds,
    insertIntoChat: false,
  };
}
