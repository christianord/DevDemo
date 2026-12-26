import * as vscode from 'vscode';
import { DashboardPanel } from './dashboard/panel';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand('aiEnvironmentExplorer.openDashboard', () => DashboardPanel.show()));

  const dashboardButton = vscode.window.createStatusBarItem('aiEnvironmentExplorer.dashboard', vscode.StatusBarAlignment.Left);
  dashboardButton.name = 'AI Environment Explorer';
  dashboardButton.text = '$(dashboard) AI Environment Explorer';
  dashboardButton.tooltip = 'Open AI Environment Explorer dashboard';
  dashboardButton.command = 'aiEnvironmentExplorer.openDashboard';
  dashboardButton.show();
  context.subscriptions.push(dashboardButton);
}

export function deactivate(): void {}
