import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import Module from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';

test('extension activates on startup so the dashboard button is available', () => {
  const manifest = require('../../package.json') as { activationEvents?: string[] };
  assert.ok(manifest.activationEvents?.includes('onStartupFinished'));
});

test('activity bar contributes a navigation view with an existing icon', () => {
  const manifest = require('../../package.json') as {
    contributes: {
      viewsContainers: { activitybar: Array<{ id: string; icon: string }> };
      views: Record<string, Array<{ id: string }>>;
    };
  };
  const container = manifest.contributes.viewsContainers.activitybar.find((item) => item.id === 'aiEnvironmentExplorer');
  assert.ok(container);
  assert.ok(fs.existsSync(path.resolve(__dirname, '..', '..', container.icon)));
  assert.ok(manifest.contributes.views[container.id]?.some((item) => item.id === 'aiEnvironmentExplorer.navigation'));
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
  let statusBarAlignment: number | undefined;
  let statusBarPriority: number | undefined;
  let navigation: { getChildren(): Array<{ command?: { command: string } }> } | undefined;
  const root = path.resolve(__dirname, '..', '..');
  const fakeVscode = {
    commands: { registerCommand: (id: string, fn: () => void) => (commands.set(id, fn), { dispose() {} }) },
    workspace: { workspaceFolders: [{ name: 'repo', uri: { fsPath: root } }] },
    ViewColumn: { Active: -1 },
    StatusBarAlignment: { Left: 1 },
    TreeItem: class {
      iconPath: unknown;
      command: { command: string; title: string } | undefined;
      constructor(public label: string, public collapsibleState: number) {}
    },
    TreeItemCollapsibleState: { None: 0 },
    ThemeIcon: class { constructor(public id: string) {} },
    window: {
      registerTreeDataProvider: (id: string, provider: typeof navigation) => {
        assert.equal(id, 'aiEnvironmentExplorer.navigation');
        navigation = provider;
        return { dispose() {} };
      },
      createStatusBarItem: (_id: string, alignment: number, priority?: number) => {
        statusBarAlignment = alignment;
        statusBarPriority = priority;
        return statusBarItem;
      },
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
    assert.ok(navigation);
    const navigationItems = navigation.getChildren();
    assert.equal(navigationItems.length, 1);
    assert.equal(navigationItems[0].command?.command, 'aiEnvironmentExplorer.openDashboard');
    assert.ok(statusBarItem.visible);
    assert.equal(statusBarItem.text, '$(dashboard)');
    assert.equal(statusBarItem.tooltip, 'Open AI Environment Explorer dashboard');
    assert.equal(statusBarItem.command, 'aiEnvironmentExplorer.openDashboard');
    assert.equal(statusBarAlignment, fakeVscode.StatusBarAlignment.Left);
    assert.equal(statusBarPriority, 1000);
    assert.ok(subscriptions.includes(statusBarItem));

    commands.get(navigationItems[0].command!.command)!();
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.match(panels[0].webview.html, /About this Repository/);
    assert.match(panels[0].webview.html, /ai-environment-explorer/);
  } finally {
    internals._load = originalLoad;
  }
});
