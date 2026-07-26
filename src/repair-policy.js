const MAX_REPAIR_ATTEMPTS = 1;

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export function decideRepairAction({
  needsRepair,
  attemptsUsed,
  maxAttempts = MAX_REPAIR_ATTEMPTS,
}) {
  const used = Number.isInteger(attemptsUsed) && attemptsUsed > 0 ? attemptsUsed : 0;
  const remaining = Math.max(0, maxAttempts - used);
  if (!needsRepair) {
    return { action: 'accept', attemptsRemaining: remaining };
  }
  if (remaining > 0) {
    return { action: 'request-repair', attemptsRemaining: remaining };
  }
  return {
    action: 'safe-fallback',
    attemptsRemaining: 0,
    warning: { code: 'REPAIR_EXHAUSTED' },
  };
}

function formatRosterEntry(entry, index) {
  const id = entry?.id ?? index + 1;
  const name = String(entry?.name ?? '').trim() || `Role ${id}`;
  const preset = String(entry?.presetId ?? '').trim();
  return `Character ${id} = ${name}${preset ? ` (preset ${preset})` : ''}`;
}

export function buildRepairRequest({
  originalReply,
  issues = [],
  roster = [],
  repairInstruction,
}) {
  const issueLines = issues.map((issue) => JSON.stringify(issue));
  return [
    String(repairInstruction ?? '').trim(),
    '',
    'Locked role roster:',
    ...roster.map(formatRosterEntry),
    '',
    'Validation issues:',
    ...(issueLines.length > 0 ? issueLines : ['{"code":"UNKNOWN_STRUCTURE_ERROR"}']),
    '',
    'Original regional planning block:',
    String(originalReply ?? ''),
  ].join('\n');
}

export function markSafeFallback(plan) {
  const warnings = [...(plan?.warnings ?? []), { code: 'REPAIR_EXHAUSTED' }];
  return deepFreeze({
    ...plan,
    degraded: true,
    repairStatus: 'safe-fallback',
    warnings,
  });
}
