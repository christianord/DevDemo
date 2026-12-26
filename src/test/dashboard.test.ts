import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { analyzeRepository, analyzeScan } from '../core/analyze';
import { scanRepository } from '../core/scanner';
import { renderDashboard, renderMessage } from '../dashboard/render';
import { FIXTURE, memoryScan } from './helpers';

const options = { nonce: 'abc', cspSource: 'vscode-resource:' };

test('dashboard lists every item and all three providers in the selector', async () => {
  const snapshot = await analyzeScan(memoryScan(FIXTURE));
  const html = renderDashboard(snapshot, options);
  for (const item of snapshot.inventory) {
    assert.ok(html.includes(`<code>${item.path}</code>`), `missing ${item.path}`);
  }
  for (const name of ['GitHub Copilot', 'Claude Code', 'OpenAI Codex']) {
    assert.ok(html.includes(`>${name}</button>`));
  }
  for (const section of ['About this Repository', 'AI Providers', 'Agents', 'Skills', 'Instructions &amp; Context', 'Tools &amp; MCP', 'Workflows']) {
    assert.ok(html.includes(section), `missing section ${section}`);
  }
});

test('dashboard shows empty states and "Not identified" for an empty repository', async () => {
  const html = renderDashboard(await analyzeScan(memoryScan({ 'src/a.txt': 'x' }, '/')), options);
  assert.ok(html.includes('No agents were found.'));
  assert.ok(html.includes('No workflows were identified.'));
  assert.ok(html.includes('Not identified'));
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
