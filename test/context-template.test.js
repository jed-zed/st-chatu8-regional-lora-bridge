import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

async function loadTemplate() {
  try {
    return JSON.parse(
      await readFile(
        new URL('../context/multi-character-regional-v1.json', import.meta.url),
        'utf8',
      ),
    );
  } catch {
    assert.fail('Built-in multi-character context template is not implemented yet');
  }
}

test('ships a versioned English regional planning template with stable entries', async () => {
  const template = await loadTemplate();

  assert.equal(template.templateId, 'st-chatu8-regional-multi-character');
  assert.equal(template.templateVersion, '1.0.0');
  assert.deepEqual(
    template.entries.map((entry) => entry.id),
    ['role-lock', 'planning-rules', 'output-format'],
  );

  const content = template.entries.map((entry) => entry.content).join('\n');
  for (const required of [
    '{role_count}',
    '{role_roster}',
    '{user_instruction}',
    'Scene Composition:',
    'Global UC:',
    'Character {N} Prompt:',
    'Character {N} UC:',
    'Character {N} Position:',
    'Interaction {I}: Character {A} -> Character {B}',
  ]) {
    assert.match(content, new RegExp(required.replace(/[{}]/g, '\\$&')));
  }
  assert.match(content, /Never output <lora:/);
  assert.match(content, /English drawing tags/);
});

test('ships a separate one-attempt format repair instruction', async () => {
  const template = await loadTemplate();

  assert.equal(template.repair.maxAttempts, 1);
  assert.match(template.repair.content, /Do not change roles, clothing, or core interactions/);
  assert.match(template.repair.content, /Return only the corrected key-value block/);
});
