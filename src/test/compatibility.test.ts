import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeCompatibility } from '../core/compatibility';
import { analyzeEnvironment } from '../core/environmentAnalyzer';
import type { InventoryItem } from '../core/model';
import { FIXTURE, memoryScan } from './helpers';

async function setup() {
  const items = await analyzeEnvironment(memoryScan(FIXTURE));
  const compat = analyzeCompatibility(items);
  const find = (path: string, name?: string): InventoryItem => items.find((i) => i.path === path && (name === undefined || i.name === name))!;
  return { items, compat, find };
}

test('every provider reports a status for every item (nothing is hidden)', async () => {
  const { items, compat } = await setup();
  for (const provider of ['copilot', 'claude', 'codex'] as const) {
    assert.equal(Object.keys(compat[provider]).length, items.length);
  }
});

test('format-specific discovery decides availability per provider', async () => {
  const { compat, find } = await setup();
  const copilotInstr = find('.github/copilot-instructions.md');
  assert.equal(compat.copilot[copilotInstr.id].status, 'available');
  assert.equal(compat.claude[copilotInstr.id].status, 'not-available');
  assert.equal(compat.codex[copilotInstr.id].status, 'not-available');

  const claudeMd = find('CLAUDE.md');
  assert.equal(compat.claude[claudeMd.id].status, 'available');
  assert.equal(compat.copilot[claudeMd.id].status, 'not-verified');
  assert.equal(compat.copilot[claudeMd.id].basis, 'none');

  const mcp = find('.codex/config.toml', 'docs');
  assert.equal(compat.codex[mcp.id].status, 'available');
  assert.equal(compat.copilot[mcp.id].status, 'not-available');
});

test('AGENTS.md is partial for Claude only when CLAUDE.md imports it', async () => {
  const { compat, find } = await setup();
  const agentsMd = find('AGENTS.md');
  assert.equal(compat.codex[agentsMd.id].status, 'available');
  assert.equal(compat.claude[agentsMd.id].status, 'partial');

  const items = await analyzeEnvironment(memoryScan({ 'AGENTS.md': 'x', 'CLAUDE.md': 'no import' }));
  const alone = items.find((i) => i.path === 'AGENTS.md')!;
  assert.equal(analyzeCompatibility(items).claude[alone.id].status, 'not-available');
});

test('skills depend on their discovery directory', async () => {
  const { compat, find } = await setup();
  const github = find('.github/skills/release-notes');
  const claude = find('.claude/skills/triage');
  assert.equal(compat.copilot[github.id].status, 'available');
  assert.equal(compat.claude[github.id].status, 'not-available');
  assert.equal(compat.claude[claude.id].status, 'available');
  assert.equal(compat.copilot[claude.id].status, 'available');
  assert.equal(compat.codex[claude.id].status, 'not-available');
});

test('an agent becomes partial when a dependency is not available for the provider', async () => {
  const { compat, find } = await setup();
  const planner = find('.github/agents/planner.agent.md');
  // Copilot: agent, skill (.github/skills), AGENTS.md and the .vscode MCP server are all available.
  assert.equal(compat.copilot[planner.id].status, 'available');

  const items = await analyzeEnvironment(
    memoryScan({
      '.claude/agents/a.md': '---\nname: a\n---\nUses `triage`.\n',
      '.github/skills/triage/SKILL.md': '---\nname: triage\n---\n',
    }),
  );
  const agent = items.find((i) => i.kind === 'agent')!;
  const result = analyzeCompatibility(items);
  assert.equal(result.claude[agent.id].status, 'partial');
  assert.match(result.claude[agent.id].reasons.join(' '), /Depends on skill "triage".*not available for Claude Code/);
});

test('a dependency that is not verified is reported without downgrading the agent', async () => {
  const { compat, find } = await setup();
  const reviewer = find('.github/agents/reviewer.agent.md');
  assert.equal(compat.copilot[reviewer.id].status, 'available');
  assert.match(compat.copilot[reviewer.id].reasons.join(' '), /not verified/);
});

test('no result is ever marked as verified', async () => {
  const { compat } = await setup();
  const bases = Object.values(compat).flatMap((byItem) => Object.values(byItem).map((c) => c.basis));
  assert.equal(bases.includes('verified'), false);
});
