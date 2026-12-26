import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { analyzeRepository, analyzeScan } from '../core/analyze';
import { createItem } from '../core/model';
import { scanRepository } from '../core/scanner';
import { compatibilityScore, renderDashboard, renderMessage } from '../dashboard/render';
import { FIXTURE, memoryScan } from './helpers';

const options = { nonce: 'abc', cspSource: 'vscode-resource:' };

test('dashboard filters compatible agents, skills and files by provider', async () => {
  const snapshot = await analyzeScan(memoryScan(FIXTURE));
  const html = renderDashboard(snapshot, options);
  const copilot = html.split('<div data-provider-panel="copilot">')[1].split('<div data-provider-panel="claude"')[0];
  const claude = html.split('<div data-provider-panel="claude" hidden>')[1].split('<div data-provider-panel="codex"')[0];
  assert.match(copilot, /planner/);
  assert.match(copilot, /release-notes/);
  assert.match(copilot, /copilot-instructions\.md/);
  assert.doesNotMatch(copilot, /claude\/commands/);
  assert.match(claude, /helper/);
  assert.match(claude, /triage/);
  assert.doesNotMatch(claude, /release-notes/);
  assert.match(claude, /\.mcp\.json/);
  assert.match(copilot, /<details class="item"><summary>/);
  assert.match(copilot, /Plans work/);
  assert.equal((copilot.match(/<summary><span>\.vscode\/mcp\.json<\/span>/g) ?? []).length, 1);
  assert.ok(html.includes('<details class="about-more"><summary>More details</summary>'));
  assert.match(html, /Name<\/span><span>Demo/);
  assert.match(html, /Description<\/span><span>A demo repository/);
});

test('dashboard shows empty states and "Not identified" for an empty repository', async () => {
  const html = renderDashboard(await analyzeScan(memoryScan({ 'src/a.txt': 'x' }, '/')), options);
  assert.ok(html.includes('No compatible agents found.'));
  assert.ok(html.includes('No compatible MCP servers found.'));
  assert.ok(html.includes('No compatible files found.'));
  assert.ok(html.includes('Not identified'));
  assert.equal((html.match(/<strong>0%<\/strong>/g) ?? []).length, 3);
});

test('MCP server list filters by provider and keeps details redacted', async () => {
  const html = renderDashboard(await analyzeScan(memoryScan(FIXTURE)), options);
  const panels = {
    copilot: html.split('<div data-provider-panel="copilot">')[1].split('<div data-provider-panel="claude"')[0],
    claude: html.split('<div data-provider-panel="claude" hidden>')[1].split('<div data-provider-panel="codex"')[0],
    codex: html.split('<div data-provider-panel="codex" hidden>')[1],
  };
  const servers = (panel: string) => panel.split('<h2>MCP servers')[1].split('<h2>Related files')[0];
  assert.match(servers(panels.copilot), /<summary><span>github<\/span>/);
  assert.match(servers(panels.copilot), /<summary><span>local<\/span>/);
  assert.match(servers(panels.copilot), /https:\/\/api\.example\.com\/mcp/);
  assert.match(servers(panels.copilot), /--api-key \*\*\*/);
  assert.doesNotMatch(servers(panels.copilot), /sk-supersecretvalue|user:pw|token=abc/);
  assert.doesNotMatch(servers(panels.copilot), /<summary><span>fs<\/span>/);
  assert.match(servers(panels.claude), /<summary><span>fs<\/span>/);
  assert.doesNotMatch(servers(panels.claude), /<summary><span>github<\/span>/);
  assert.match(servers(panels.codex), /<summary><span>docs<\/span>/);
  assert.doesNotMatch(servers(panels.codex), /<summary><span>local<\/span>/);
});

test('only the three supported providers are shown even when others are detected', async () => {
  const snapshot = await analyzeScan(memoryScan({ '.cursorrules': 'Rules', 'GEMINI.md': 'Gemini rules' }));
  assert.ok(snapshot.providers.some((provider) => provider.id === 'cursor' && provider.configured));
  const html = renderDashboard(snapshot, options);
  assert.deepEqual([...html.matchAll(/data-provider-btn="([^"]+)"/g)].map((match) => match[1]), ['copilot', 'claude', 'codex']);
});

test('compatibility percentage weights partial and excludes unverified items', async () => {
  const snapshot = await analyzeScan(memoryScan({}));
  snapshot.inventory = ['available', 'partial', 'not-available', 'not-verified'].map((name) =>
    createItem({ id: name, name, kind: 'agent', format: 'copilot-agent', path: name }));
  for (const item of snapshot.inventory) {
    const status = item.name as 'available' | 'partial' | 'not-available' | 'not-verified';
    snapshot.compatibility.copilot[item.id] = { status, basis: 'inferred', reasons: [] };
  }
  assert.equal(compatibilityScore(snapshot, 'copilot'), 50);
  snapshot.inventory = snapshot.inventory.filter((item) => item.name === 'not-verified');
  assert.equal(compatibilityScore(snapshot, 'copilot'), 0);
  snapshot.inventory = [];
  assert.equal(compatibilityScore(snapshot, 'copilot'), 0);
});

test('provider selection switches visible panel and restores saved selection', async () => {
  const html = renderDashboard(await analyzeScan(memoryScan(FIXTURE)), options);
  const script = /<script nonce="abc">([\s\S]*?)<\/script>/.exec(html)?.[1];
  assert.ok(script);
  const buttons = ['copilot', 'claude', 'codex'].map((id) => ({
    dataset: { providerBtn: id },
    pressed: '',
    click: () => {},
    setAttribute(_name: string, value: string) { this.pressed = value; },
    addEventListener(_name: string, fn: () => void) { this.click = fn; },
  }));
  const panels = ['copilot', 'claude', 'codex'].map((id) => ({ dataset: { providerPanel: id }, hidden: id !== 'copilot' }));
  let saved: { provider: string } = { provider: 'claude' };
  let refresh: (() => void) | undefined;
  const messages: unknown[] = [];
  runInNewContext(script, {
    acquireVsCodeApi: () => ({ getState: () => saved, setState: (state: typeof saved) => { saved = state; }, postMessage: (message: unknown) => messages.push(message) }),
    document: {
      querySelectorAll: (selector: string) => selector === '[data-provider-btn]' ? buttons : panels,
      getElementById: () => ({ addEventListener: (_name: string, fn: () => void) => { refresh = fn; } }),
    },
  });
  assert.deepEqual(panels.map((panel) => panel.hidden), [true, false, true]);
  buttons[2].click();
  assert.deepEqual(panels.map((panel) => panel.hidden), [true, true, false]);
  assert.deepEqual(buttons.map((button) => button.pressed), ['false', 'false', 'true']);
  assert.equal(saved.provider, 'codex');
  refresh?.();
  assert.equal((messages[0] as { type: string }).type, 'refresh');
});

test('dashboard escapes repository content', async () => {
  const html = renderDashboard(
    await analyzeScan(memoryScan({ '.github/agents/x.agent.md': '---\nname: <script>alert(1)</script>\n---\nbody' })),
    options,
  );
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('about information comes from README without inventing missing values', async () => {
  const { about } = await analyzeScan(memoryScan(FIXTURE));
  assert.equal(about.name, 'Demo');
  assert.equal(about.description, 'A demo repository.');
  assert.equal(about.purpose, 'Show how agents are wired.');
  const empty = (await analyzeScan(memoryScan({}, '/'))).about;
  assert.equal(empty.description, null);
  assert.equal(empty.purpose, null);
  assert.equal(empty.aiImplementation, null);
});

test('messages are rendered without the interactive script', () => {
  const html = renderMessage('Title', 'Text', options);
  assert.ok(html.includes('Title'));
  assert.ok(!html.includes('acquireVsCodeApi'));
});

test('scanRepository reads a real folder, skips ignored dirs and never writes', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'aiee-'));
  try {
    await mkdir(path.join(root, '.github/agents'), { recursive: true });
    await mkdir(path.join(root, 'node_modules/pkg'), { recursive: true });
    await writeFile(path.join(root, '.github/agents/a.agent.md'), '---\nname: a\n---\nhi');
    await writeFile(path.join(root, 'node_modules/pkg/index.js'), '');
    const scan = await scanRepository(root);
    assert.deepEqual(scan.files, ['.github/agents/a.agent.md']);
    assert.equal(await scan.readText('missing.md'), undefined);
    assert.equal(await scan.readText('../outside'), undefined);
    assert.ok(scan.warnings.length >= 1);
    const snapshot = await analyzeRepository(root);
    assert.equal(snapshot.inventory.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('scanRepository records a warning for a missing root instead of throwing', async () => {
  const scan = await scanRepository(path.join(tmpdir(), 'aiee-does-not-exist'));
  assert.deepEqual(scan.files, []);
  assert.equal(scan.warnings.length, 1);
});
