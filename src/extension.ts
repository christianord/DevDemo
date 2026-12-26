import * as vscode from 'vscode';
import { DashboardPanel } from './dashboard/panel';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand('aiEnvironmentExplorer.openDashboard', () => DashboardPanel.show()));
}

export function deactivate(): void {}
