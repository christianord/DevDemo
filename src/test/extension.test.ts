import assert from 'node:assert/strict';
import Module from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';

test('extension activates on startup so the dashboard button is available', () => {
  const manifest = require('../../package.json') as { activationEvents?: string[] };
  assert.ok(manifest.activationEvents?.includes('onStartupFinished'));
});

// Minimal stand-in for the VS Code API: checks wiring (command registration, panel HTML), not the real host.
test('activate shows a dashboard button wired to the registered command', async () => {
  const commands = new Map<string, () => void>();
  const panels: Array<{ webview: { html: string } }> = [];
  const statusBarItem = {
    name: '',
    text: '',
    tooltip: '',
    command: '',
    visible: false,
    show() { this.visible = true; },
    dispose() {},
  };
  const root = path.resolve(__dirname, '..', '..');
  const fakeVscode = {
    commands: { registerCommand: (id: string, fn: () => void) => (commands.set(id, fn), { dispose() {} }) },
    workspace: { workspaceFolders: [{ name: 'repo', uri: { fsPath: root } }] },
    ViewColumn: { Active: -1 },
    StatusBarAlignment: { Left: 1 },
    window: {
      createStatusBarItem: () => statusBarItem,
      createWebviewPanel: () => {
        const panel = {
          webview: { html: '', cspSource: 'vscode-resource:', onDidReceiveMessage() {} },
          onDidDispose() {},
          reveal() {},
        };
        panels.push(panel);
        return panel;
      },
    },
  };

  const internals = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const originalLoad = internals._load;
  internals._load = function (request: string, ...rest: unknown[]) {
    return request === 'vscode' ? fakeVscode : originalLoad.call(this, request, ...rest);
  };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const extension = require('../extension') as typeof import('../extension');
    const subscriptions: unknown[] = [];
    extension.activate({ subscriptions } as never);
    assert.ok(commands.has('aiEnvironmentExplorer.openDashboard'));
    assert.ok(statusBarItem.visible);
    assert.equal(statusBarItem.command, 'aiEnvironmentExplorer.openDashboard');
    assert.ok(subscriptions.includes(statusBarItem));

    commands.get(statusBarItem.command)!();
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.match(panels[0].webview.html, /About this Repository/);
    assert.match(panels[0].webview.html, /ai-environment-explorer/);
  } finally {
    internals._load = originalLoad;
  }
});
