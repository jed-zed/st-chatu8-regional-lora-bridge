import assert from 'node:assert/strict';
import test from 'node:test';

test('parses scene, role slots, positions, negatives, and directed interactions', async () => {
  let parseStructuredReply;
  try {
    ({ parseStructuredReply } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Regional Plan Module is not implemented yet');
  }

  const parsed = parseStructuredReply(`
Scene Composition: moonlit courtyard, coherent group composition
Global UC: low quality, duplicate face
Character 1 Prompt: 1girl, silver hair, black dress
Character 1 UC: blonde hair
Character 1 Position: left, front, x=0.25, y=0.55
Character 2 Prompt: 1girl, pink hair, white dress
Character 2 UC: black dress
Character 2 Position: right, middle
Interaction 1: Character 1 -> Character 2 | embrace_from_behind | wrapping both arms around the waist
  `);

  assert.deepEqual(parsed, {
    scenePrompt: 'moonlit courtyard, coherent group composition',
    globalNegative: 'low quality, duplicate face',
    slots: [
      {
        id: 1,
        prompt: '1girl, silver hair, black dress',
        negative: 'blonde hair',
        position: {
          horizontal: 'left',
          depth: 'front',
          x: 0.25,
          y: 0.55,
        },
      },
      {
        id: 2,
        prompt: '1girl, pink hair, white dress',
        negative: 'black dress',
        position: {
          horizontal: 'right',
          depth: 'middle',
          x: null,
          y: null,
        },
      },
    ],
    interactions: [
      {
        id: 1,
        source: 1,
        target: 2,
        type: 'embrace_from_behind',
        description: 'wrapping both arms around the waist',
      },
    ],
  });
});

test('extracts LoRA tags while preserving trigger text and current weight semantics', async () => {
  let extractLoraTags;
  try {
    ({ extractLoraTags } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('LoRA extraction is not implemented yet');
  }

  assert.equal(typeof extractLoraTags, 'function', 'LoRA extraction is not implemented yet');

  const extracted = extractLoraTags(
    'sakuraba ema, <lora:characters/ema.safetensors:0.8>, black dress, <wlr:detail:0.5:0.4:0.7>',
  );

  assert.deepEqual(extracted, {
    text: 'sakuraba ema, black dress',
    loras: [
      {
        name: 'characters/ema.safetensors',
        modelStrength: 0.8,
        clipStrength: 1,
        triggerStrength: 1,
        syntax: 'lora',
      },
      {
        name: 'detail',
        modelStrength: 0.5,
        clipStrength: 0.4,
        triggerStrength: 0.7,
        syntax: 'wlr',
      },
    ],
    warnings: [],
  });
});

test('keeps finite LoRA weights, warns outside the common range, and skips invalid weights', async () => {
  const { extractLoraTags } = await import('../src/regional-plan.js');

  const extracted = extractLoraTags(
    'alpha, <lora:strong:3>, beta, <lora:not-a-number:NaN>, gamma, <wlr:infinite:0.5:Infinity>',
  );

  assert.deepEqual(extracted.loras, [
    {
      name: 'strong',
      modelStrength: 3,
      clipStrength: 1,
      triggerStrength: 1,
      syntax: 'lora',
    },
  ]);
  assert.deepEqual(extracted.warnings, [
    {
      code: 'LORA_WEIGHT_OUTSIDE_COMMON_RANGE',
      lora: 'strong',
      fields: ['modelStrength'],
    },
    {
      code: 'INVALID_LORA_WEIGHT',
      lora: 'not-a-number',
    },
    {
      code: 'INVALID_LORA_WEIGHT',
      lora: 'infinite',
    },
  ]);
  assert.equal(extracted.text, 'alpha, beta, gamma');
});

test('matches installed LoRAs by a unique normalized exact name and never guesses', async () => {
  let resolveInstalledLora;
  try {
    ({ resolveInstalledLora } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Installed LoRA matching is not implemented yet');
  }

  assert.equal(typeof resolveInstalledLora, 'function', 'Installed LoRA matching is not implemented yet');

  const installed = [
    'Characters\\EMA.safetensors',
    'style/detail.safetensors',
    'duplicate/A.safetensors',
    'duplicate/a.pt',
  ];

  assert.deepEqual(resolveInstalledLora('characters/ema', installed), {
    status: 'matched',
    filename: 'Characters\\EMA.safetensors',
  });
  assert.deepEqual(resolveInstalledLora('missing', installed), {
    status: 'missing',
    filename: null,
  });
  assert.deepEqual(resolveInstalledLora('duplicate/a', installed), {
    status: 'ambiguous',
    filename: null,
    candidates: ['duplicate/A.safetensors', 'duplicate/a.pt'],
  });
});

test('rejects unsafe LoRA paths instead of resolving outside the model list', async () => {
  const { resolveInstalledLora } = await import('../src/regional-plan.js');
  const installed = ['safe/model.safetensors'];

  assert.deepEqual(resolveInstalledLora('../safe/model', installed), {
    status: 'invalid',
    filename: null,
  });
  const absoluteModelPath = ['C:', 'safe', 'model'].join('\\');
  assert.deepEqual(resolveInstalledLora(absoluteModelPath, installed), {
    status: 'invalid',
    filename: null,
  });
});

test('builds role-owned LoRA stacks without global leakage or AI-invented files', async () => {
  let createRegionalPlan;
  try {
    ({ createRegionalPlan } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Regional Plan construction is not implemented yet');
  }

  assert.equal(typeof createRegionalPlan, 'function', 'Regional Plan construction is not implemented yet');

  const plan = createRegionalPlan({
    structuredOrigin: 'ai',
    replyText: `
Scene Composition: moonlit courtyard, <lora:invented-by-ai:1>
Global UC: low quality
Character 1 Prompt: 1girl, sakuraba ema, black dress, <lora:characters/ema:0.2>
Character 1 UC: blonde hair
Character 1 Position: left, front
Character 2 Prompt: 1girl, meruru, white dress
Character 2 UC: black hair
Character 2 Position: right, middle
Interaction 1: Character 1 -> Character 2 | hug | arms around waist
    `,
    roster: [
      {
        id: 1,
        presetId: 'ema',
        name: 'Ema',
        characterTraits: 'sakuraba ema, <lora:characters/ema:0.8>',
        outfitTraits:
          'black dress, <lora:outfits/gothic:1>, <lora:characters/ema:0.6>',
      },
      {
        id: 2,
        presetId: 'meruru',
        name: 'Meruru',
        characterTraits: 'meruru',
        outfitTraits: 'white dress',
      },
    ],
    fixedGlobalPrompt:
      'masterpiece, <lora:global/style:0.5>, <lora:characters/ema:0.9>',
    installedLoras: [
      'characters/EMA.safetensors',
      'outfits/gothic.safetensors',
      'global/style.safetensors',
    ],
  });

  assert.equal(plan.schemaVersion, 1);
  assert.equal(plan.roleCount, 2);
  assert.equal(plan.scene.prompt, '2girls, masterpiece, moonlit courtyard');
  assert.equal(plan.scene.negative, 'low quality');
  assert.deepEqual(plan.scene.loras, [
    {
      filename: 'global/style.safetensors',
      modelStrength: 0.5,
      clipStrength: 1,
      triggerStrength: 1,
      owner: 'global',
      source: 'fixed-global',
    },
  ]);
  assert.deepEqual(plan.slots[0].loras, [
    {
      filename: 'characters/EMA.safetensors',
      modelStrength: 0.6,
      clipStrength: 1,
      triggerStrength: 1,
      owner: 1,
      source: 'outfit',
    },
    {
      filename: 'outfits/gothic.safetensors',
      modelStrength: 1,
      clipStrength: 1,
      triggerStrength: 1,
      owner: 1,
      source: 'outfit',
    },
  ]);
  assert.equal(plan.slots[0].prompt, '1girl, sakuraba ema, black dress');
  assert.deepEqual(plan.slots[1].loras, []);
  assert.equal(plan.slots[1].prompt, '1girl, meruru, white dress');
  assert.deepEqual(plan.warnings, [
    {
      code: 'UNAUTHORIZED_AI_LORA',
      lora: 'invented-by-ai',
      owner: 'global',
    },
  ]);
});

test('keeps manual role LoRAs separate even when two role instances share one file', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');

  const plan = createRegionalPlan({
    structuredOrigin: 'user',
    replyText: `
Scene Composition: studio, <lora:global/style:0.7>
Character 1 Prompt: clone on the left, <lora:characters/shared:0.3>
Character 1 Position: left, front
Character 2 Prompt: clone on the right, <lora:characters/shared:0.9:0.6>
Character 2 Position: right, front
    `,
    roster: [
      { id: 1, presetId: 'clone', name: 'Clone A' },
      { id: 2, presetId: 'clone', name: 'Clone B' },
    ],
    installedLoras: ['characters/shared.safetensors', 'global/style.safetensors'],
  });

  assert.equal(plan.slots[0].prompt, 'clone on the left');
  assert.equal(plan.slots[1].prompt, 'clone on the right');
  assert.deepEqual(
    plan.slots.map((slot) => slot.loras),
    [
      [
        {
          filename: 'characters/shared.safetensors',
          modelStrength: 0.3,
          clipStrength: 1,
          triggerStrength: 1,
          owner: 1,
          source: 'manual-role',
        },
      ],
      [
        {
          filename: 'characters/shared.safetensors',
          modelStrength: 0.9,
          clipStrength: 0.6,
          triggerStrength: 1,
          owner: 2,
          source: 'manual-role',
        },
      ],
    ],
  );
  assert.deepEqual(plan.scene.loras, [
    {
      filename: 'global/style.safetensors',
      modelStrength: 0.7,
      clipStrength: 1,
      triggerStrength: 1,
      owner: 'global',
      source: 'manual-global',
    },
  ]);
  assert.deepEqual(plan.warnings, []);
});

test('assigns deterministic safe positions for one to four roles by aspect ratio', async () => {
  let assignSafePositions;
  try {
    ({ assignSafePositions } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Safe position assignment is not implemented yet');
  }

  assert.equal(typeof assignSafePositions, 'function', 'Safe position assignment is not implemented yet');

  assert.deepEqual(assignSafePositions(2, { width: 1216, height: 832 }), [
    { horizontal: 'left', depth: 'middle', x: 0.3, y: 0.5 },
    { horizontal: 'right', depth: 'middle', x: 0.7, y: 0.5 },
  ]);
  assert.deepEqual(assignSafePositions(4, { width: 1536, height: 896 }), [
    { horizontal: 'left', depth: 'middle', x: 0.125, y: 0.5 },
    { horizontal: 'left', depth: 'middle', x: 0.375, y: 0.5 },
    { horizontal: 'right', depth: 'middle', x: 0.625, y: 0.5 },
    { horizontal: 'right', depth: 'middle', x: 0.875, y: 0.5 },
  ]);
  assert.deepEqual(assignSafePositions(4, { width: 832, height: 1216 }), [
    { horizontal: 'left', depth: 'back', x: 0.33, y: 0.35 },
    { horizontal: 'right', depth: 'back', x: 0.67, y: 0.35 },
    { horizontal: 'left', depth: 'front', x: 0.33, y: 0.68 },
    { horizontal: 'right', depth: 'front', x: 0.67, y: 0.68 },
  ]);
});

test('normalizes global person counts and removes only conflicting negative tags', async () => {
  let normalizePopulationPrompts;
  try {
    ({ normalizePopulationPrompts } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Population prompt normalization is not implemented yet');
  }

  assert.equal(
    typeof normalizePopulationPrompts,
    'function',
    'Population prompt normalization is not implemented yet',
  );

  assert.deepEqual(
    normalizePopulationPrompts({
      scenePrompt: 'solo, courtyard, 1girl',
      globalNegative:
        'low quality, multiple girls, multiple boys, extra person, extra limbs, duplicate face',
      slotPrompts: ['1girl, silver hair', '1girl, pink hair', '1boy, black hair'],
    }),
    {
      scenePrompt: '2girls, 1boy, courtyard',
      globalNegative: 'low quality, extra limbs, duplicate face',
      countTag: '2girls, 1boy',
    },
  );

  assert.deepEqual(
    normalizePopulationPrompts({
      scenePrompt: 'forest',
      globalNegative: 'solo focus, bad anatomy',
      slotPrompts: ['masked knight', 'small dragon', 'hooded figure'],
    }),
    {
      scenePrompt: '3people, forest',
      globalNegative: 'bad anatomy',
      countTag: '3people',
    },
  );
});

test('normalizes interaction types and requests repair for invalid role references', async () => {
  let validateInteractionGraph;
  try {
    ({ validateInteractionGraph } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Interaction Graph validation is not implemented yet');
  }

  assert.equal(
    typeof validateInteractionGraph,
    'function',
    'Interaction Graph validation is not implemented yet',
  );

  assert.deepEqual(
    validateInteractionGraph(
      [
        {
          id: 1,
          source: 1,
          target: 2,
          type: 'hugging',
          description: 'arms around waist',
        },
        {
          id: 2,
          source: 2,
          target: 3,
          type: 'arm-linked spiral',
          description: 'synchronized turn',
        },
        {
          id: 3,
          source: 4,
          target: 1,
          type: 'kiss',
          description: '',
        },
        {
          id: 4,
          source: 2,
          target: 2,
          type: 'hold_hands',
          description: '',
        },
      ],
      [1, 2, 3],
    ),
    {
      interactions: [
        {
          id: 1,
          source: 1,
          target: 2,
          type: 'hug',
          description: 'arms around waist',
        },
        {
          id: 2,
          source: 2,
          target: 3,
          type: 'custom',
          customType: 'arm-linked spiral',
          description: 'synchronized turn',
        },
      ],
      warnings: [
        {
          code: 'UNKNOWN_INTERACTION_ROLE',
          interactionId: 3,
          roleIds: [4],
        },
        {
          code: 'SELF_INTERACTION',
          interactionId: 4,
          roleIds: [2],
        },
      ],
      needsRepair: true,
    },
  );
});

test('marks a Regional Plan for one repair request when its Interaction Graph is invalid', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');

  const plan = createRegionalPlan({
    replyText: `
Scene Composition: room
Character 1 Prompt: 1girl, silver hair
Character 1 Position: center, front
Interaction 1: Character 1 -> Character 3 | hug | impossible missing target
    `,
    roster: [{ id: 1, presetId: 'one', name: 'One' }],
    installedLoras: [],
  });

  assert.equal(plan.needsRepair, true);
  assert.deepEqual(plan.formatIssues, [
    {
      code: 'MISSING_CHARACTER_UC',
      roleId: 1,
    },
  ]);
  assert.deepEqual(plan.interactions, []);
  assert.deepEqual(plan.warnings, [
    {
      code: 'UNKNOWN_INTERACTION_ROLE',
      interactionId: 1,
      roleIds: [3],
    },
  ]);
});

test('detects missing, duplicate, and unbound character fields before plan construction', async () => {
  let validateStructuredReplyText;
  try {
    ({ validateStructuredReplyText } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Structured reply validation is not implemented yet');
  }

  assert.equal(
    typeof validateStructuredReplyText,
    'function',
    'Structured reply validation is not implemented yet',
  );

  assert.deepEqual(
    validateStructuredReplyText(
      `
Scene Composition: group portrait
Character 1 Prompt: silver hair
Character 1 Prompt: duplicate line
Character 2 UC: black hair
Character 3 Prompt: unbound extra role
Character 3 UC: none
      `,
      [1, 2],
    ),
    {
      needsRepair: true,
      issues: [
        {
          code: 'DUPLICATE_CHARACTER_FIELD',
          roleId: 1,
          field: 'prompt',
        },
        {
          code: 'MISSING_CHARACTER_UC',
          roleId: 1,
        },
        {
          code: 'MISSING_CHARACTER_PROMPT',
          roleId: 2,
        },
        {
          code: 'UNBOUND_CHARACTER',
          roleId: 3,
        },
      ],
    },
  );
});

test('resolves positions with user overrides before AI suggestions and safe layout fallback', async () => {
  let resolveSlotPositions;
  try {
    ({ resolveSlotPositions } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Role position resolution is not implemented yet');
  }

  assert.equal(typeof resolveSlotPositions, 'function', 'Role position resolution is not implemented yet');

  const result = resolveSlotPositions(
    [
      {
        id: 1,
        position: { horizontal: 'right', depth: 'front', x: 0.8, y: 0.6 },
      },
      {
        id: 2,
        position: { horizontal: null, depth: null, x: null, y: null },
      },
      {
        id: 3,
        position: { horizontal: null, depth: null, x: 1.5, y: -0.1 },
      },
    ],
    {
      canvas: { width: 1216, height: 832 },
      positionOverrides: {
        1: { horizontal: 'left', x: 0.2 },
      },
    },
  );

  assert.deepEqual(
    result.slots.map((slot) => slot.position),
    [
      { horizontal: 'left', depth: 'front', x: 0.2, y: 0.6 },
      { horizontal: 'center', depth: 'middle', x: 0.5, y: 0.5 },
      { horizontal: 'right', depth: 'middle', x: 0.82, y: 0.5 },
    ],
  );
  assert.deepEqual(result.warnings, [
    {
      code: 'INVALID_POSITION_COORDINATE',
      roleId: 3,
      fields: ['x', 'y'],
    },
  ]);
});

test('applies safe positions inside a Regional Plan when AI omits coordinates', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');

  const plan = createRegionalPlan({
    replyText: `
Scene Composition: two people
Character 1 Prompt: 1girl, silver hair
Character 1 UC:
Character 2 Prompt: 1girl, pink hair
Character 2 UC:
    `,
    roster: [
      { id: 1, presetId: 'one', name: 'One' },
      { id: 2, presetId: 'two', name: 'Two' },
    ],
    canvas: { width: 1216, height: 832 },
  });

  assert.deepEqual(
    plan.slots.map((slot) => slot.position),
    [
      { horizontal: 'left', depth: 'middle', x: 0.3, y: 0.5 },
      { horizontal: 'right', depth: 'middle', x: 0.7, y: 0.5 },
    ],
  );
  assert.equal(plan.needsRepair, false);
});

test('routes generation by regional mode, role count, and preflight capabilities', async () => {
  let decideRegionalRoute;
  try {
    ({ decideRegionalRoute } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Regional route selection is not implemented yet');
  }

  assert.equal(typeof decideRegionalRoute, 'function', 'Regional route selection is not implemented yet');

  const ready = {
    workflowReady: true,
    contractMatches: true,
    hookSupport: true,
  };

  assert.deepEqual(decideRegionalRoute({ mode: 'auto', roleCount: 1, capabilities: ready }), {
    route: 'legacy',
    reason: 'SINGLE_ROLE',
  });
  assert.deepEqual(decideRegionalRoute({ mode: 'auto', roleCount: 2, capabilities: ready }), {
    route: 'regional',
    reason: 'AUTO_MULTI_ROLE',
  });
  assert.deepEqual(decideRegionalRoute({ mode: 'off', roleCount: 4, capabilities: ready }), {
    route: 'legacy',
    reason: 'DISABLED',
  });
  assert.deepEqual(decideRegionalRoute({ mode: 'force', roleCount: 1, capabilities: ready }), {
    route: 'regional',
    reason: 'FORCED',
  });
  assert.deepEqual(decideRegionalRoute({ mode: 'force', roleCount: 5, capabilities: ready }), {
    route: 'legacy',
    reason: 'UNSUPPORTED_ROLE_COUNT',
  });
  assert.deepEqual(
    decideRegionalRoute({
      mode: 'auto',
      roleCount: 3,
      capabilities: { ...ready, contractMatches: false },
    }),
    {
      route: 'legacy',
      reason: 'PREFLIGHT_FAILED',
      missing: ['contractMatches'],
    },
  );
});

test('freezes a completed Regional Plan so role numbering cannot change mid-generation', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');
  const plan = createRegionalPlan({
    replyText: `
Scene Composition: room
Character 1 Prompt: 1girl, silver hair
Character 1 UC:
Character 2 Prompt: 1girl, pink hair
Character 2 UC:
    `,
    roster: [
      { id: 1, presetId: 'one', name: 'One' },
      { id: 2, presetId: 'two', name: 'Two' },
    ],
  });

  assert.equal(Object.isFrozen(plan), true);
  assert.equal(Object.isFrozen(plan.slots), true);
  assert.equal(Object.isFrozen(plan.slots[0]), true);
  assert.equal(Object.isFrozen(plan.slots[0].loras), true);
  assert.throws(() => {
    plan.slots[0].id = 2;
  }, TypeError);
});

test('renders directed interactions from both role perspectives without Character labels', async () => {
  let renderInteractionPrompts;
  try {
    ({ renderInteractionPrompts } = await import('../src/regional-plan.js'));
  } catch {
    assert.fail('Interaction perspective rendering is not implemented yet');
  }

  assert.equal(
    typeof renderInteractionPrompts,
    'function',
    'Interaction perspective rendering is not implemented yet',
  );

  const rendered = renderInteractionPrompts(
    [
      {
        id: 1,
        source: 1,
        target: 2,
        type: 'embrace_from_behind',
        description: 'arms around waist',
      },
    ],
    [
      {
        id: 1,
        position: { horizontal: 'left', depth: 'front', x: 0.3, y: 0.5 },
      },
      {
        id: 2,
        position: { horizontal: 'right', depth: 'middle', x: 0.7, y: 0.5 },
      },
    ],
  );

  assert.deepEqual(rendered, {
    global:
      'person on the left embracing person on the right from behind, arms around waist',
    byRole: {
      1: 'embracing the person on the right from behind, arms around waist',
      2: 'being embraced from behind by the person on the left, arms around waist',
    },
  });
  assert.doesNotMatch(JSON.stringify(rendered), /Character\s+[1-4]/);
});

test('renders active and passive perspectives for every standard interaction type', async () => {
  const { renderInteractionPrompts } = await import('../src/regional-plan.js');
  const slots = [
    {
      id: 1,
      position: { horizontal: 'left', depth: 'front', x: 0.3, y: 0.5 },
    },
    {
      id: 2,
      position: { horizontal: 'right', depth: 'middle', x: 0.7, y: 0.5 },
    },
  ];
  const cases = [
    ['hug', 'hugging the person on the right', 'being hugged by the person on the left'],
    ['kiss', 'kissing the person on the right', 'being kissed by the person on the left'],
    [
      'hold_hands',
      'holding hands with the person on the right',
      'holding hands with the person on the left',
    ],
    ['carry', 'carrying the person on the right', 'being carried by the person on the left'],
    [
      'piggyback',
      'carrying the person on the right on their back',
      "riding on the person on the left's back",
    ],
    ['riding', 'riding on the person on the right', 'being ridden by the person on the left'],
  ];

  for (const [type, active, passive] of cases) {
    const rendered = renderInteractionPrompts(
      [{ id: 1, source: 1, target: 2, type, description: '' }],
      slots,
    );
    assert.equal(rendered.byRole[1], active, `active phrase for ${type}`);
    assert.equal(rendered.byRole[2], passive, `passive phrase for ${type}`);
  }
});

test('stores spatial interaction prompts in the immutable Regional Plan', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');
  const plan = createRegionalPlan({
    replyText: `
Scene Composition: moonlit courtyard
Global UC: low quality
Character 1 Prompt: 1girl, silver hair
Character 1 UC:
Character 1 Position: left, front
Character 2 Prompt: 1girl, pink hair
Character 2 UC:
Character 2 Position: right, middle
Interaction 1: Character 1 -> Character 2 | piggyback | playful pose
    `,
    roster: [
      { id: 1, presetId: 'one', name: 'One' },
      { id: 2, presetId: 'two', name: 'Two' },
    ],
  });

  assert.deepEqual(plan.interactionPrompts, {
    global:
      'person on the left carrying person on the right on their back, playful pose',
    byRole: {
      1: 'carrying the person on the right on their back, playful pose',
      2: "riding on the person on the left's back, playful pose",
    },
  });
  assert.equal(Object.isFrozen(plan.interactionPrompts), true);
  assert.equal(Object.isFrozen(plan.interactionPrompts.byRole), true);
});

test('rejects invalid rosters before constructing a Regional Plan', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');
  const base = {
    replyText: `
Scene Composition: room
Character 1 Prompt: 1girl
Character 1 UC:
    `,
  };

  assert.throws(
    () => createRegionalPlan({ ...base, roster: [] }),
    /roster must contain 1 to 4 role slots/,
  );
  assert.throws(
    () =>
      createRegionalPlan({
        ...base,
        roster: Array.from({ length: 5 }, (_, index) => ({ id: index + 1 })),
      }),
    /roster must contain 1 to 4 role slots/,
  );
  assert.throws(
    () =>
      createRegionalPlan({
        ...base,
        roster: [{ id: 2 }, { id: 1 }],
      }),
    /roster IDs must be locked in first-appearance order/,
  );
});

test('rejects non-canonical Character IDs and preserves every locked roster slot', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');
  const plan = createRegionalPlan({
    replyText: `
Scene Composition: room
Global UC:
Character 01 Prompt: 1girl, silver hair
Character 01 UC:
    `,
    roster: [{ id: 1, presetId: 'one', name: 'One' }],
  });

  assert.equal(plan.needsRepair, true);
  assert.equal(plan.roleCount, 1);
  assert.deepEqual(plan.slots.map((slot) => slot.id), [1]);
  assert.deepEqual(plan.slots[0].position, {
    horizontal: 'center',
    depth: 'middle',
    x: 0.5,
    y: 0.5,
  });
  assert.deepEqual(
    plan.formatIssues.map((issue) => issue.code),
    [
      'INVALID_CHARACTER_ID',
      'MISSING_CHARACTER_PROMPT',
      'MISSING_CHARACTER_UC',
    ],
  );
});

test('keeps a missing parsed role as an empty locked slot for safe fallback', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');
  const plan = createRegionalPlan({
    replyText: `
Scene Composition: room
Global UC:
Character 1 Prompt: 1girl, silver hair
Character 1 UC:
    `,
    roster: [
      { id: 1, presetId: 'one', name: 'One' },
      { id: 2, presetId: 'two', name: 'Two' },
    ],
  });

  assert.equal(plan.needsRepair, true);
  assert.equal(plan.roleCount, 2);
  assert.deepEqual(plan.slots.map((slot) => slot.id), [1, 2]);
  assert.equal(plan.slots[1].prompt, '');
});

test('fails closed for an unknown structured prompt origin', async () => {
  const { createRegionalPlan } = await import('../src/regional-plan.js');
  assert.throws(
    () =>
      createRegionalPlan({
        structuredOrigin: 'AI',
        replyText: `
Scene Composition: room
Global UC:
Character 1 Prompt: 1girl, <lora:untrusted:1>
Character 1 UC:
        `,
        roster: [{ id: 1, presetId: 'one', name: 'One' }],
        installedLoras: ['untrusted.safetensors'],
      }),
    /structuredOrigin must be ai or user/,
  );
});
