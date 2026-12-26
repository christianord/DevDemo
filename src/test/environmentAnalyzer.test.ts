import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeEnvironment, parseWorkflowTriggers } from '../core/environmentAnalyzer';
import type { InventoryItem } from '../core/model';
import { FIXTURE, memoryScan } from './helpers';

async function inventory(): Promise<InventoryItem[]> {
  return analyzeEnvironment(memoryScan(FIXTURE));
}

const find = (items: InventoryItem[], path: string, name?: string): InventoryItem => {
  const item = items.find((i) => i.path === path && (name === undefined || i.name === name));
  assert.ok(item, `item not found: ${path}`);
  return item;
};

test('finds agents with description and declared tools', async () => {
  const items = await inventory();
  const agents = items.filter((i) => i.kind === 'agent');
  assert.deepEqual(agents.map((a) => a.name).sort(), ['helper', 'planner', 'reviewer']);
  const planner = find(items, '.github/agents/planner.agent.md');
  assert.equal(planner.description, 'Plans work');
  assert.deepEqual(planner.declaredTools, ['read', 'search', 'github/*']);
  assert.deepEqual(find(items, '.claude/agents/helper.md').declaredTools, ['Read', 'Grep']);
});

test('finds skills with resources and scripts', async () => {
  const skill = find(await inventory(), '.github/skills/release-notes');
  assert.equal(skill.kind, 'skill');
  assert.equal(skill.format, 'skill-github');
  assert.deepEqual(skill.resources.sort(), ['.github/skills/release-notes/scripts/build.sh', '.github/skills/release-notes/template.md']);
  assert.deepEqual(skill.scripts, ['.github/skills/release-notes/scripts/build.sh']);
});

test('links agents to skills, instructions and MCP servers in both directions', async () => {
  const items = await inventory();
  const planner = find(items, '.github/agents/planner.agent.md');
  const reviewer = find(items, '.github/agents/reviewer.agent.md');
  const skill = find(items, '.github/skills/release-notes');
  const agentsMd = find(items, 'AGENTS.md');
  const github = find(items, '.vscode/mcp.json', 'github');

  assert.ok(planner.references.skills.includes(skill.id));
  assert.ok(planner.references.instructions.includes(agentsMd.id));
  assert.ok(planner.references.tools.includes(github.id));
  assert.ok(reviewer.references.skills.includes(find(items, '.claude/skills/triage').id));
  assert.ok(reviewer.references.instructions.includes(find(items, 'docs/architecture.md').id));
  assert.ok(skill.referencedBy.includes(planner.id));
  assert.ok(agentsMd.referencedBy.includes(planner.id));
});

test('classifies instruction and context files', async () => {
  const items = await inventory();
  const formats = Object.fromEntries(items.filter((i) => i.kind === 'instruction').map((i) => [i.path, i.format]));
  assert.equal(formats['.github/copilot-instructions.md'], 'copilot-instructions');
  assert.equal(formats['.github/instructions/docs.instructions.md'], 'path-instructions');
  assert.equal(formats['AGENTS.md'], 'agents-md');
  assert.equal(formats['CLAUDE.md'], 'claude-md');
  assert.equal(formats['docs/architecture.md'], 'context-doc');
  assert.equal(find(items, '.github/instructions/docs.instructions.md').description, 'Applies to: **/*.md');
  assert.deepEqual(find(items, 'CLAUDE.md').imports, ['AGENTS.md']);
});

test('reads MCP servers from the three config formats without leaking secrets', async () => {
  const items = (await inventory()).filter((i) => i.kind === 'tool' && i.format.startsWith('mcp-'));
  assert.deepEqual(items.map((i) => `${i.format}:${i.name}`).sort(), ['mcp-claude:fs', 'mcp-codex:docs', 'mcp-vscode:github', 'mcp-vscode:local']);
  const github = items.find((i) => i.name === 'github')!;
  assert.equal(github.config, 'url: https://api.example.com/mcp');
  const local = items.find((i) => i.name === 'local')!;
  assert.equal(local.config, 'command: npx -y server --api-key ***');
  assert.doesNotMatch(JSON.stringify(items), /supersecret|xyz|pw@/);
});

test('detects workflows (Actions and prompt files) with triggers and agent references', async () => {
  const items = await inventory();
  const ci = find(items, '.github/workflows/ci.yml');
  assert.equal(ci.name, 'CI');
  assert.deepEqual(ci.triggers, ['push', 'pull_request']);
  const prompt = find(items, '.github/prompts/review.prompt.md');
  assert.equal(prompt.kind, 'workflow');
  assert.ok(prompt.references.agents.includes(find(items, '.github/agents/reviewer.agent.md').id));
});

test('only lists scripts that look AI related', async () => {
  const scripts = (await inventory()).filter((i) => i.format === 'ai-script').map((i) => i.path);
  assert.deepEqual(scripts, ['scripts/run-agent.sh']);
});

test('an empty repository yields an empty inventory', async () => {
  assert.deepEqual(await analyzeEnvironment(memoryScan({ 'src/index.ts': 'x' })), []);
});

test('invalid MCP json is reported as a warning instead of throwing', async () => {
  const scan = memoryScan({ '.mcp.json': '{ not json' });
  assert.deepEqual(await analyzeEnvironment(scan), []);
  assert.match(scan.warnings.join('\n'), /Cannot parse "\.mcp\.json"/);
});

test('parseWorkflowTriggers handles inline forms', () => {
  assert.deepEqual(parseWorkflowTriggers('on: push\n'), ['push']);
  assert.deepEqual(parseWorkflowTriggers('on: [push, pull_request]\n'), ['push', 'pull_request']);
});
