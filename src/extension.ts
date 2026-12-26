import * as vscode from 'vscode';
import { DashboardPanel } from './dashboard/panel';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand('aiEnvironmentExplorer.openDashboard', () => DashboardPanel.show()));

  const dashboardItem = new vscode.TreeItem('Open Dashboard', vscode.TreeItemCollapsibleState.None);
  dashboardItem.iconPath = new vscode.ThemeIcon('dashboard');
  dashboardItem.command = { command: 'aiEnvironmentExplorer.openDashboard', title: 'Open Dashboard' };
  context.subscriptions.push(vscode.window.registerTreeDataProvider('aiEnvironmentExplorer.navigation', {
    getTreeItem: (item: vscode.TreeItem) => item,
    getChildren: () => [dashboardItem],
  }));

  const dashboardButton = vscode.window.createStatusBarItem('aiEnvironmentExplorer.dashboard', vscode.StatusBarAlignment.Left, 1000);
  dashboardButton.name = 'AI Environment Explorer';
  dashboardButton.text = '$(dashboard)';
  dashboardButton.tooltip = 'Open AI Environment Explorer dashboard';
  dashboardButton.command = 'aiEnvironmentExplorer.openDashboard';
  dashboardButton.show();
  context.subscriptions.push(dashboardButton);
}

export function deactivate(): void {}
