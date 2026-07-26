import assert from 'node:assert/strict';
import test from 'node:test';

async function loadSettingsModule() {
  try {
    return await import('../src/settings.js');
  } catch {
    assert.fail('Bridge settings migration is not implemented yet');
  }
}

test('creates independent per-profile defaults without touching st-chatu8 settings', async () => {
  const { migrateBridgeSettings } = await loadSettingsModule();

  assert.equal(
    typeof migrateBridgeSettings,
    'function',
    'Bridge settings migration is not implemented yet',
  );

  assert.deepEqual(migrateBridgeSettings(undefined), {
    schemaVersion: 1,
    currentProfile: 'default',
    profiles: {
      default: {
        regionalMode: 'auto',
        contextOverride: {
          enabled: false,
          entries: [],
        },
        regionalWorker: null,
        workflowContract: null,
      },
    },
  });
});

test('preserves user overrides and unknown companion fields while filling new defaults', async () => {
  const { migrateBridgeSettings } = await loadSettingsModule();
  const input = {
    schemaVersion: 0,
    currentProfile: 'custom',
    customTopLevel: 'keep',
    profiles: {
      custom: {
        regionalMode: 'off',
        contextOverride: {
          enabled: true,
          entries: [{ role: 'system', content: 'custom instruction' }],
        },
        customProfileField: 42,
      },
    },
  };

  assert.deepEqual(migrateBridgeSettings(input), {
    schemaVersion: 1,
    currentProfile: 'custom',
    customTopLevel: 'keep',
    profiles: {
      custom: {
        regionalMode: 'off',
        contextOverride: {
          enabled: true,
          entries: [{ role: 'system', content: 'custom instruction' }],
        },
        customProfileField: 42,
        regionalWorker: null,
        workflowContract: null,
      },
    },
  });
  assert.equal(input.schemaVersion, 0, 'migration must not mutate the caller value');
});

test('merges context overrides by stable entry id and can restore upgraded defaults', async () => {
  let resolveContextTemplate;
  try {
    ({ resolveContextTemplate } = await import('../src/settings.js'));
  } catch {
    assert.fail('Context template layering is not implemented yet');
  }

  assert.equal(
    typeof resolveContextTemplate,
    'function',
    'Context template layering is not implemented yet',
  );

  const builtIn = {
    templateVersion: '1.1.0',
    entries: [
      { id: 'format', role: 'system', content: 'new default format', enabled: true },
      { id: 'rules', role: 'system', content: 'new default rules', enabled: true },
    ],
  };
  const override = {
    enabled: true,
    entries: [
      { id: 'format', content: 'my custom format' },
      { id: 'custom-note', role: 'system', content: 'my note', enabled: true },
    ],
    disabledEntryIds: ['rules'],
  };

  assert.deepEqual(resolveContextTemplate(builtIn, override), {
    templateVersion: '1.1.0',
    entries: [
      { id: 'format', role: 'system', content: 'my custom format', enabled: true },
      { id: 'rules', role: 'system', content: 'new default rules', enabled: false },
      { id: 'custom-note', role: 'system', content: 'my note', enabled: true },
    ],
  });
  assert.deepEqual(resolveContextTemplate(builtIn, { ...override, enabled: false }), builtIn);
});
