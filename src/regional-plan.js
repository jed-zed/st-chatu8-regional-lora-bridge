const ROLE_FIELD_RE = /^Character\s+([1-4])\s+(Prompt|UC|Position)\s*:\s*(.*)$/i;
const INTERACTION_RE =
  /^Interaction\s+(\d+)\s*:\s*Character\s+([1-4])\s*->\s*Character\s+([1-4])\s*\|\s*([^|]+?)(?:\s*\|\s*(.*))?$/i;
const LORA_TAG_RE = /<(lora|wlr):([^:>]+)(?::([^:>]+))?(?::([^:>]+))?(?::([^:>]+))?>/gi;

function parsePosition(value) {
  const position = {
    horizontal: null,
    depth: null,
    x: null,
    y: null,
  };

  for (const rawToken of value.split(',')) {
    const token = rawToken.trim().toLowerCase();
    if (['left', 'center', 'right'].includes(token)) {
      position.horizontal = token;
      continue;
    }
    if (['front', 'middle', 'back'].includes(token)) {
      position.depth = token;
      continue;
    }
    const coordinate = token.match(/^([xy])\s*=\s*(\d+(?:\.\d+)?)$/);
    if (coordinate) {
      position[coordinate[1]] = Number(coordinate[2]);
    }
  }

  return position;
}

export function parseStructuredReply(text) {
  const result = {
    scenePrompt: '',
    globalNegative: '',
    slots: [],
    interactions: [],
  };
  const slots = new Map();

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^Scene Composition\s*:/i.test(line)) {
      result.scenePrompt = line.replace(/^Scene Composition\s*:\s*/i, '').trim();
      continue;
    }
    if (/^Global UC\s*:/i.test(line)) {
      result.globalNegative = line.replace(/^Global UC\s*:\s*/i, '').trim();
      continue;
    }

    const roleField = line.match(ROLE_FIELD_RE);
    if (roleField) {
      const id = Number(roleField[1]);
      const field = roleField[2].toLowerCase();
      const value = roleField[3].trim();
      const slot =
        slots.get(id) ??
        {
          id,
          prompt: '',
          negative: '',
          position: {
            horizontal: null,
            depth: null,
            x: null,
            y: null,
          },
        };

      if (field === 'prompt') slot.prompt = value;
      if (field === 'uc') slot.negative = value;
      if (field === 'position') slot.position = parsePosition(value);
      slots.set(id, slot);
      continue;
    }

    const interaction = line.match(INTERACTION_RE);
    if (interaction) {
      result.interactions.push({
        id: Number(interaction[1]),
        source: Number(interaction[2]),
        target: Number(interaction[3]),
        type: interaction[4].trim().toLowerCase(),
        description: (interaction[5] ?? '').trim(),
      });
    }
  }

  result.slots = [...slots.values()].sort((left, right) => left.id - right.id);
  result.interactions.sort((left, right) => left.id - right.id);
  return result;
}

export function validateStructuredReplyText(text, expectedRoleIds) {
  const issues = [];
  const fieldCounts = new Map();
  const seenRoleIds = new Set();
  const invalidRoleIds = new Set();
  let hasSceneComposition = false;

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^Scene Composition\s*:/i.test(line)) {
      hasSceneComposition = true;
    }

    const field = line.match(/^Character\s+(\d+)\s+(Prompt|UC|Position)\s*:/i);
    if (!field) continue;
    if (!/^[1-4]$/.test(field[1])) {
      if (!invalidRoleIds.has(field[1])) {
        issues.push({
          code: 'INVALID_CHARACTER_ID',
          value: field[1],
        });
        invalidRoleIds.add(field[1]);
      }
      continue;
    }
    const roleId = Number(field[1]);
    const fieldName = field[2].toLowerCase();
    seenRoleIds.add(roleId);
    const key = `${roleId}:${fieldName}`;
    const count = (fieldCounts.get(key) ?? 0) + 1;
    fieldCounts.set(key, count);
    if (count === 2) {
      issues.push({
        code: 'DUPLICATE_CHARACTER_FIELD',
        roleId,
        field: fieldName,
      });
    }
  }

  if (!hasSceneComposition) {
    issues.unshift({
      code: 'MISSING_SCENE_COMPOSITION',
    });
  }

  const expected = new Set(expectedRoleIds);
  for (const roleId of expectedRoleIds) {
    if (!fieldCounts.has(`${roleId}:prompt`)) {
      issues.push({
        code: 'MISSING_CHARACTER_PROMPT',
        roleId,
      });
    }
    if (!fieldCounts.has(`${roleId}:uc`)) {
      issues.push({
        code: 'MISSING_CHARACTER_UC',
        roleId,
      });
    }
  }

  for (const roleId of [...seenRoleIds].sort((left, right) => left - right)) {
    if (!expected.has(roleId)) {
      issues.push({
        code: 'UNBOUND_CHARACTER',
        roleId,
      });
    }
  }

  return {
    needsRepair: issues.length > 0,
    issues,
  };
}

function normalizePromptAfterTagRemoval(text) {
  return text
    .replace(/\s*,\s*/g, ', ')
    .replace(/(?:,\s*){2,}/g, ', ')
    .replace(/^\s*,\s*|\s*,\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function extractLoraTags(text) {
  const loras = [];
  const warnings = [];

  const cleaned = String(text).replace(
    LORA_TAG_RE,
    (_tag, rawSyntax, rawName, rawModelStrength, rawClipStrength, rawTriggerStrength) => {
      const syntax = rawSyntax.toLowerCase();
      const modelStrength = Number(rawModelStrength ?? 1);
      const clipStrength = Number(rawClipStrength ?? 1);
      const triggerStrength = Number(rawTriggerStrength ?? 1);
      const name = rawName.trim();
      const strengths = {
        modelStrength,
        clipStrength,
        triggerStrength,
      };

      if (Object.values(strengths).some((strength) => !Number.isFinite(strength))) {
        warnings.push({
          code: 'INVALID_LORA_WEIGHT',
          lora: name,
        });
        return '';
      }

      const outsideCommonRange = Object.entries(strengths)
        .filter(([, strength]) => Math.abs(strength) > 2)
        .map(([field]) => field);
      if (outsideCommonRange.length > 0) {
        warnings.push({
          code: 'LORA_WEIGHT_OUTSIDE_COMMON_RANGE',
          lora: name,
          fields: outsideCommonRange,
        });
      }

      loras.push({
        name,
        modelStrength,
        clipStrength,
        triggerStrength,
        syntax,
      });
      return '';
    },
  );

  return {
    text: normalizePromptAfterTagRemoval(cleaned),
    loras,
    warnings,
  };
}

function normalizeLoraName(name) {
  return String(name)
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\.\//, '')
    .replace(/\.(?:safetensors|ckpt|pt|pth)$/i, '')
    .toLowerCase();
}

function isUnsafeLoraName(name) {
  const normalized = String(name).trim().replace(/\\/g, '/');
  return (
    normalized.length === 0 ||
    normalized.includes('\0') ||
    normalized.startsWith('/') ||
    /^[a-z]:\//i.test(normalized) ||
    normalized.split('/').some((segment) => segment === '..')
  );
}

export function resolveInstalledLora(requestedName, installedFilenames) {
  if (isUnsafeLoraName(requestedName)) {
    return {
      status: 'invalid',
      filename: null,
    };
  }

  const normalizedRequested = normalizeLoraName(requestedName);
  const candidates = installedFilenames.filter(
    (filename) =>
      !isUnsafeLoraName(filename) && normalizeLoraName(filename) === normalizedRequested,
  );

  if (candidates.length === 1) {
    return {
      status: 'matched',
      filename: candidates[0],
    };
  }
  if (candidates.length > 1) {
    return {
      status: 'ambiguous',
      filename: null,
      candidates,
    };
  }
  return {
    status: 'missing',
    filename: null,
  };
}

export function assignSafePositions(roleCount, { width, height }) {
  if (!Number.isInteger(roleCount) || roleCount < 1 || roleCount > 4) {
    throw new RangeError('roleCount must be an integer from 1 to 4');
  }

  if (roleCount === 1) {
    return [{ horizontal: 'center', depth: 'middle', x: 0.5, y: 0.5 }];
  }
  if (roleCount === 2) {
    return [
      { horizontal: 'left', depth: 'middle', x: 0.3, y: 0.5 },
      { horizontal: 'right', depth: 'middle', x: 0.7, y: 0.5 },
    ];
  }
  if (roleCount === 3) {
    return [
      { horizontal: 'left', depth: 'middle', x: 0.18, y: 0.5 },
      { horizontal: 'center', depth: 'middle', x: 0.5, y: 0.5 },
      { horizontal: 'right', depth: 'middle', x: 0.82, y: 0.5 },
    ];
  }

  if (width / height >= 1.2) {
    return [
      { horizontal: 'left', depth: 'middle', x: 0.125, y: 0.5 },
      { horizontal: 'left', depth: 'middle', x: 0.375, y: 0.5 },
      { horizontal: 'right', depth: 'middle', x: 0.625, y: 0.5 },
      { horizontal: 'right', depth: 'middle', x: 0.875, y: 0.5 },
    ];
  }

  return [
    { horizontal: 'left', depth: 'back', x: 0.33, y: 0.35 },
    { horizontal: 'right', depth: 'back', x: 0.67, y: 0.35 },
    { horizontal: 'left', depth: 'front', x: 0.33, y: 0.68 },
    { horizontal: 'right', depth: 'front', x: 0.67, y: 0.68 },
  ];
}

function sanitizePosition(position, roleId, warnings) {
  const sanitized = {};
  const invalidFields = [];

  if (['left', 'center', 'right'].includes(position?.horizontal)) {
    sanitized.horizontal = position.horizontal;
  }
  if (['front', 'middle', 'back'].includes(position?.depth)) {
    sanitized.depth = position.depth;
  }
  for (const field of ['x', 'y']) {
    const value = position?.[field];
    if (value === null || value === undefined) continue;
    if (Number.isFinite(value) && value >= 0 && value <= 1) {
      sanitized[field] = value;
    } else {
      invalidFields.push(field);
    }
  }

  if (invalidFields.length > 0) {
    warnings.push({
      code: 'INVALID_POSITION_COORDINATE',
      roleId,
      fields: invalidFields,
    });
  }
  return sanitized;
}

export function resolveSlotPositions(
  slots,
  { canvas, positionOverrides = {} },
) {
  const warnings = [];
  const safePositions = assignSafePositions(slots.length, canvas);
  const resolvedSlots = slots.map((slot, index) => {
    const aiPosition = sanitizePosition(slot.position, slot.id, warnings);
    const userPosition = sanitizePosition(positionOverrides[slot.id], slot.id, warnings);
    return {
      ...slot,
      position: {
        ...safePositions[index],
        ...aiPosition,
        ...userPosition,
      },
    };
  });

  return {
    slots: resolvedSlots,
    warnings,
  };
}

export function decideRegionalRoute({ mode, roleCount, capabilities }) {
  if (mode === 'off') {
    return {
      route: 'legacy',
      reason: 'DISABLED',
    };
  }
  if (!Number.isInteger(roleCount) || roleCount < 1 || roleCount > 4) {
    return {
      route: 'legacy',
      reason: 'UNSUPPORTED_ROLE_COUNT',
    };
  }

  const requiredCapabilities = ['workflowReady', 'contractMatches', 'hookSupport'];
  const missing = requiredCapabilities.filter((capability) => capabilities?.[capability] !== true);
  if (missing.length > 0) {
    return {
      route: 'legacy',
      reason: 'PREFLIGHT_FAILED',
      missing,
    };
  }

  if (mode === 'force') {
    return {
      route: 'regional',
      reason: 'FORCED',
    };
  }
  if (roleCount === 1) {
    return {
      route: 'legacy',
      reason: 'SINGLE_ROLE',
    };
  }
  return {
    route: 'regional',
    reason: 'AUTO_MULTI_ROLE',
  };
}

function splitPromptTags(text) {
  return String(text)
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function formatSubjectCount(count, singular, plural) {
  return `${count}${count === 1 ? singular : plural}`;
}

export function normalizePopulationPrompts({
  scenePrompt,
  globalNegative,
  slotPrompts,
}) {
  let girls = 0;
  let boys = 0;
  let knownSubjects = 0;

  for (const prompt of slotPrompts) {
    const tags = splitPromptTags(prompt).map((tag) => tag.toLowerCase());
    if (tags.includes('1girl')) {
      girls += 1;
      knownSubjects += 1;
    } else if (tags.includes('1boy')) {
      boys += 1;
      knownSubjects += 1;
    }
  }

  const countTag =
    knownSubjects === slotPrompts.length
      ? [
          girls > 0 ? formatSubjectCount(girls, 'girl', 'girls') : '',
          boys > 0 ? formatSubjectCount(boys, 'boy', 'boys') : '',
        ]
          .filter(Boolean)
          .join(', ')
      : `${slotPrompts.length}people`;

  const sceneTags = splitPromptTags(scenePrompt).filter(
    (tag) =>
      !/^(?:solo|solo focus|\d+\s*(?:girls?|boys?|people|persons?))$/i.test(tag),
  );
  const conflictingNegativeTags = new Set([
    'solo',
    'solo focus',
    'multiple girls',
    'multiple boys',
    'extra person',
    'extra people',
  ]);
  const negativeTags = splitPromptTags(globalNegative).filter(
    (tag) => !conflictingNegativeTags.has(tag.toLowerCase()),
  );

  return {
    scenePrompt: joinPromptParts(countTag, sceneTags.join(', ')),
    globalNegative: negativeTags.join(', '),
    countTag,
  };
}

const STANDARD_INTERACTION_TYPES = new Set([
  'hug',
  'kiss',
  'hold_hands',
  'carry',
  'piggyback',
  'riding',
  'embrace_from_behind',
]);
const INTERACTION_TYPE_ALIASES = new Map([
  ['hugging', 'hug'],
  ['holding_hands', 'hold_hands'],
  ['holding hands', 'hold_hands'],
  ['kissing', 'kiss'],
]);

export function validateInteractionGraph(interactions, roleIds) {
  const knownRoleIds = new Set(roleIds);
  const validated = [];
  const warnings = [];

  for (const interaction of interactions) {
    const unknownRoleIds = [...new Set([interaction.source, interaction.target])].filter(
      (roleId) => !knownRoleIds.has(roleId),
    );
    if (unknownRoleIds.length > 0) {
      warnings.push({
        code: 'UNKNOWN_INTERACTION_ROLE',
        interactionId: interaction.id,
        roleIds: unknownRoleIds,
      });
      continue;
    }
    if (interaction.source === interaction.target) {
      warnings.push({
        code: 'SELF_INTERACTION',
        interactionId: interaction.id,
        roleIds: [interaction.source],
      });
      continue;
    }

    const rawType = String(interaction.type).trim().toLowerCase();
    const normalizedType = INTERACTION_TYPE_ALIASES.get(rawType) ?? rawType;
    if (STANDARD_INTERACTION_TYPES.has(normalizedType)) {
      validated.push({
        ...interaction,
        type: normalizedType,
      });
    } else {
      validated.push({
        id: interaction.id,
        source: interaction.source,
        target: interaction.target,
        type: 'custom',
        customType: rawType,
        description: interaction.description,
      });
    }
  }

  return {
    interactions: validated,
    warnings,
    needsRepair: warnings.length > 0,
  };
}

function describeRolePosition(slot, definite = false) {
  const prefix = definite ? 'the person' : 'person';
  if (slot.position.horizontal === 'center') return `${prefix} in the center`;
  if (slot.position.horizontal) return `${prefix} on the ${slot.position.horizontal}`;
  if (slot.position.depth === 'front') return `${prefix} in front`;
  if (slot.position.depth === 'back') return `${prefix} behind`;
  return prefix;
}

function appendInteractionDetail(phrase, description) {
  return description ? `${phrase}, ${description}` : phrase;
}

export function renderInteractionPrompts(interactions, slots) {
  const slotsById = new Map(slots.map((slot) => [slot.id, slot]));
  const globalParts = [];
  const roleParts = new Map();

  const addRolePart = (roleId, phrase) => {
    const parts = roleParts.get(roleId) ?? [];
    parts.push(phrase);
    roleParts.set(roleId, parts);
  };

  for (const interaction of interactions) {
    const source = slotsById.get(interaction.source);
    const target = slotsById.get(interaction.target);
    if (!source || !target) continue;
    const sourceGlobal = describeRolePosition(source);
    const targetGlobal = describeRolePosition(target);
    const sourceRelative = describeRolePosition(source, true);
    const targetRelative = describeRolePosition(target, true);

    const standardPhrases = {
      hug: {
        global: `${sourceGlobal} hugging ${targetGlobal}`,
        source: `hugging ${targetRelative}`,
        target: `being hugged by ${sourceRelative}`,
      },
      kiss: {
        global: `${sourceGlobal} kissing ${targetGlobal}`,
        source: `kissing ${targetRelative}`,
        target: `being kissed by ${sourceRelative}`,
      },
      hold_hands: {
        global: `${sourceGlobal} holding hands with ${targetGlobal}`,
        source: `holding hands with ${targetRelative}`,
        target: `holding hands with ${sourceRelative}`,
      },
      carry: {
        global: `${sourceGlobal} carrying ${targetGlobal}`,
        source: `carrying ${targetRelative}`,
        target: `being carried by ${sourceRelative}`,
      },
      piggyback: {
        global: `${sourceGlobal} carrying ${targetGlobal} on their back`,
        source: `carrying ${targetRelative} on their back`,
        target: `riding on ${sourceRelative}'s back`,
      },
      riding: {
        global: `${sourceGlobal} riding on ${targetGlobal}`,
        source: `riding on ${targetRelative}`,
        target: `being ridden by ${sourceRelative}`,
      },
    };
    const standardPhrase = standardPhrases[interaction.type];
    if (standardPhrase) {
      globalParts.push(
        appendInteractionDetail(standardPhrase.global, interaction.description),
      );
      addRolePart(
        interaction.source,
        appendInteractionDetail(standardPhrase.source, interaction.description),
      );
      addRolePart(
        interaction.target,
        appendInteractionDetail(standardPhrase.target, interaction.description),
      );
      continue;
    }

    if (interaction.type === 'embrace_from_behind') {
      globalParts.push(
        appendInteractionDetail(
          `${sourceGlobal} embracing ${targetGlobal} from behind`,
          interaction.description,
        ),
      );
      addRolePart(
        interaction.source,
        appendInteractionDetail(
          `embracing ${targetRelative} from behind`,
          interaction.description,
        ),
      );
      addRolePart(
        interaction.target,
        appendInteractionDetail(
          `being embraced from behind by ${sourceRelative}`,
          interaction.description,
        ),
      );
      continue;
    }

    const readableType =
      interaction.type === 'custom'
        ? interaction.customType
        : interaction.type.replaceAll('_', ' ');
    globalParts.push(
      appendInteractionDetail(
        `${sourceGlobal} in ${readableType} interaction with ${targetGlobal}`,
        interaction.description,
      ),
    );
    addRolePart(
      interaction.source,
      appendInteractionDetail(
        `${readableType} interaction with ${targetRelative}`,
        interaction.description,
      ),
    );
    addRolePart(
      interaction.target,
      appendInteractionDetail(
        `in ${readableType} interaction with ${sourceRelative}`,
        interaction.description,
      ),
    );
  }

  return {
    global: globalParts.join('; '),
    byRole: Object.fromEntries(
      [...roleParts].map(([roleId, parts]) => [roleId, parts.join('; ')]),
    ),
  };
}

function joinPromptParts(...parts) {
  return normalizePromptAfterTagRemoval(parts.filter(Boolean).join(', '));
}

function loraKey(name) {
  return normalizeLoraName(name);
}

function resolveOwnedLoras(candidates, installedLoras, owner, warnings) {
  const resolved = [];
  for (const candidate of candidates.values()) {
    const match = resolveInstalledLora(candidate.name, installedLoras);
    if (match.status !== 'matched') {
      warnings.push({
        code:
          match.status === 'ambiguous'
            ? 'AMBIGUOUS_LORA_FILE'
            : match.status === 'invalid'
              ? 'INVALID_LORA_NAME'
              : 'MISSING_LORA_FILE',
        lora: candidate.name,
        owner,
      });
      continue;
    }
    resolved.push({
      filename: match.filename,
      modelStrength: candidate.modelStrength,
      clipStrength: candidate.clipStrength,
      triggerStrength: candidate.triggerStrength,
      owner,
      source: candidate.source,
    });
  }
  return resolved;
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export function createRegionalPlan({
  replyText,
  roster = [],
  fixedGlobalPrompt = '',
  installedLoras = [],
  structuredOrigin = 'ai',
  canvas = { width: 1024, height: 1024 },
  positionOverrides = {},
}) {
  if (!Array.isArray(roster) || roster.length < 1 || roster.length > 4) {
    throw new RangeError('roster must contain 1 to 4 role slots');
  }
  if (roster.some((entry, index) => entry?.id !== index + 1)) {
    throw new RangeError('roster IDs must be locked in first-appearance order');
  }
  if (!['ai', 'user'].includes(structuredOrigin)) {
    throw new RangeError('structuredOrigin must be ai or user');
  }

  const parsed = parseStructuredReply(replyText);
  const formatValidation = validateStructuredReplyText(
    replyText,
    roster.map((entry) => entry.id),
  );
  const warnings = [];
  const roleOwnedKeys = new Set();
  const slots = [];

  for (const rosterEntry of roster) {
    const parsedSlot =
      parsed.slots.find((slot) => slot.id === rosterEntry.id) ?? {
        id: rosterEntry.id,
        prompt: '',
        negative: '',
        position: null,
      };

    const character = extractLoraTags(rosterEntry.characterTraits ?? '');
    const outfit = extractLoraTags(rosterEntry.outfitTraits ?? '');
    const prompt = extractLoraTags(parsedSlot.prompt);
    warnings.push(...character.warnings, ...outfit.warnings, ...prompt.warnings);

    const candidates = new Map();
    for (const lora of character.loras) {
      candidates.set(loraKey(lora.name), {
        ...lora,
        source: 'character',
      });
    }
    for (const lora of outfit.loras) {
      candidates.set(loraKey(lora.name), {
        ...lora,
        source: 'outfit',
      });
    }

    if (structuredOrigin === 'ai') {
      for (const lora of prompt.loras) {
        if (!candidates.has(loraKey(lora.name))) {
          warnings.push({
            code: 'UNAUTHORIZED_AI_LORA',
            lora: lora.name,
            owner: rosterEntry.id,
          });
        }
      }
    } else {
      for (const lora of prompt.loras) {
        candidates.set(loraKey(lora.name), {
          ...lora,
          source: 'manual-role',
        });
      }
    }

    for (const key of candidates.keys()) roleOwnedKeys.add(key);

    slots.push({
      id: rosterEntry.id,
      presetId: rosterEntry.presetId ?? null,
      name: rosterEntry.name ?? '',
      prompt: prompt.text,
      negative: parsedSlot.negative,
      position: parsedSlot.position,
      loras: resolveOwnedLoras(candidates, installedLoras, rosterEntry.id, warnings),
    });
  }

  const fixedGlobal = extractLoraTags(fixedGlobalPrompt);
  const scene = extractLoraTags(parsed.scenePrompt);
  warnings.push(...fixedGlobal.warnings, ...scene.warnings);
  const globalCandidates = new Map();
  for (const lora of fixedGlobal.loras) {
    globalCandidates.set(loraKey(lora.name), {
      ...lora,
      source: 'fixed-global',
    });
  }

  if (structuredOrigin === 'ai') {
    for (const lora of scene.loras) {
      const key = loraKey(lora.name);
      if (!roleOwnedKeys.has(key) && !globalCandidates.has(key)) {
        warnings.push({
          code: 'UNAUTHORIZED_AI_LORA',
          lora: lora.name,
          owner: 'global',
        });
      }
    }
  } else {
    for (const lora of scene.loras) {
      globalCandidates.set(loraKey(lora.name), {
        ...lora,
        source: 'manual-global',
      });
    }
  }

  for (const key of roleOwnedKeys) globalCandidates.delete(key);
  const positionResolution = resolveSlotPositions(slots, {
    canvas,
    positionOverrides,
  });
  warnings.push(...positionResolution.warnings);
  const positionedSlots = positionResolution.slots;
  const population = normalizePopulationPrompts({
    scenePrompt: joinPromptParts(fixedGlobal.text, scene.text),
    globalNegative: parsed.globalNegative,
    slotPrompts: positionedSlots.map((slot) => slot.prompt),
  });
  const interactionGraph = validateInteractionGraph(
    parsed.interactions,
    positionedSlots.map((slot) => slot.id),
  );
  warnings.push(...interactionGraph.warnings);
  const interactionPrompts = renderInteractionPrompts(
    interactionGraph.interactions,
    positionedSlots,
  );

  return deepFreeze({
    schemaVersion: 1,
    roleCount: positionedSlots.length,
    needsRepair: formatValidation.needsRepair || interactionGraph.needsRepair,
    formatIssues: formatValidation.issues,
    scene: {
      prompt: population.scenePrompt,
      negative: population.globalNegative,
      countTag: population.countTag,
      loras: resolveOwnedLoras(globalCandidates, installedLoras, 'global', warnings),
    },
    slots: positionedSlots,
    interactions: interactionGraph.interactions,
    interactionPrompts,
    warnings,
  });
}
