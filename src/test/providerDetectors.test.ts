import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectProviders } from '../core/providerDetectors';

test('detects configured and missing providers from known files', () => {
  const providers = detectProviders(['.github/copilot-instructions.md', '.claude/agents/a.md', '.cursor/rules/x.mdc']);
  const get = (id: string) => providers.find((p) => p.id === id)!;
  assert.equal(get('copilot').configured, true);
  assert.deepEqual(get('copilot').evidence, ['.github/copilot-instructions.md']);
  assert.equal(get('claude').configured, true);
  assert.equal(get('codex').configured, false);
  assert.equal(get('cursor').configured, true);
  assert.equal(get('cursor').group, 'other');
});

test('AGENTS.md counts as Codex configuration', () => {
  assert.equal(detectProviders(['AGENTS.md']).find((p) => p.id === 'codex')?.configured, true);
});

test('an empty repository has no configured providers', () => {
  assert.equal(detectProviders([]).some((p) => p.configured), false);
});
