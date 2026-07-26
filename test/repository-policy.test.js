import assert from 'node:assert/strict';
import test from 'node:test';

test('detects private paths, local endpoints, token-like secrets, and media artifacts', async () => {
  const { inspectRepositoryEntry } = await import('../src/repository-policy.js');
  const windowsPath = ['C:', 'Users', 'Example', 'private.json'].join('\\');
  const loopbackUrl = ['http:/', '127.0.0.1:8188', 'prompt'].join('/');
  const token = ['ghp', 'abcdefghijklmnopqrstuvwxyz1234567890'].join('_');

  assert.deepEqual(
    inspectRepositoryEntry('docs/note.md', `${windowsPath}\n${loopbackUrl}\n${token}`),
    [
      { code: 'ABSOLUTE_LOCAL_PATH', file: 'docs/note.md' },
      { code: 'LOCAL_ENDPOINT', file: 'docs/note.md' },
      { code: 'TOKEN_LIKE_SECRET', file: 'docs/note.md' },
    ],
  );
  assert.deepEqual(inspectRepositoryEntry('validation/output.webp', ''), [
    { code: 'PRIVATE_MEDIA_FILE', file: 'validation/output.webp' },
  ]);
  assert.deepEqual(inspectRepositoryEntry('config/profile.local.json', '{}'), [
    { code: 'PRIVATE_CONFIGURATION_FILE', file: 'config/profile.local.json' },
  ]);
});

test('allows sanitized source, documentation, and workflow JSON', async () => {
  const { inspectRepositoryEntry } = await import('../src/repository-policy.js');
  assert.deepEqual(
    inspectRepositoryEntry(
      'workflows/template.api.json',
      '{"endpoint":"{COMFYUI_ENDPOINT}","lora":"{ROLE_1_LORA}"}',
    ),
    [],
  );
  assert.deepEqual(
    inspectRepositoryEntry(
      'README.md',
      'Configure the endpoint and LoRA names locally. No values are bundled.',
    ),
    [],
  );
});
