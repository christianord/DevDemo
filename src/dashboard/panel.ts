import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { analyzeRepository } from '../core/analyze';
import { renderDashboard, renderMessage } from './render';

/** Owns the single dashboard webview and re-runs the (read-only) analysis on demand. */
export class DashboardPanel {
  private static current: DashboardPanel | undefined;

  static show(): void {
    if (DashboardPanel.current) {
      DashboardPanel.current.panel.reveal();
      void DashboardPanel.current.refresh();
      return;
    }
    const panel = vscode.window.createWebviewPanel('aiEnvironmentExplorer', 'AI Environment Explorer', vscode.ViewColumn.Active, {
      enableScripts: true,
      localResourceRoots: [],
    });
    DashboardPanel.current = new DashboardPanel(panel);
  }

  private constructor(private readonly panel: vscode.WebviewPanel) {
    panel.onDidDispose(() => {
      DashboardPanel.current = undefined;
    });
    panel.webview.onDidReceiveMessage((message: { type?: string }) => {
      if (message?.type === 'refresh') {
        void this.refresh();
      }
    });
    void this.refresh();
  }

  private options() {
    return { nonce: randomBytes(16).toString('base64'), cspSource: this.panel.webview.cspSource };
  }

  private async refresh(): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      this.panel.webview.html = renderMessage('No workspace open', 'Open a folder in VS Code to analyze its AI environment.', this.options());
      return;
    }
    this.panel.webview.html = renderMessage('Analyzing…', `Scanning ${folder.name}`, this.options());
    try {
      const snapshot = await analyzeRepository(folder.uri.fsPath);
      this.panel.webview.html = renderDashboard(snapshot, this.options());
    } catch (error) {
      this.panel.webview.html = renderMessage('Analysis failed', error instanceof Error ? error.message : String(error), this.options());
    }
  }
}
