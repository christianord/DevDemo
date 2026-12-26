import assert from 'node:assert/strict';
import Module from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';

// Minimal stand-in for the VS Code API: checks wiring (command registration, panel HTML), not the real host.
test('activate registers the command and the command renders the dashboard', async () => {
  const commands = new Map<string, () => void>();
  const panels: Array<{ webview: { html: string } }> = [];
  const root = path.resolve(__dirname, '..', '..');
  const fakeVscode = {
    commands: { registerCommand: (id: string, fn: () => void) => (commands.set(id, fn), { dispose() {} }) },
    workspace: { workspaceFolders: [{ name: 'repo', uri: { fsPath: root } }] },
    ViewColumn: { Active: -1 },
    window: {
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
    assert.equal(subscriptions.length, 1);

    commands.get('aiEnvironmentExplorer.openDashboard')!();
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.match(panels[0].webview.html, /About this Repository/);
    assert.match(panels[0].webview.html, /ai-environment-explorer/);
  } finally {
    internals._load = originalLoad;
  }
});
