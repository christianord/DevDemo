import { Compatibility, EnvironmentSnapshot, InventoryItem, PROVIDER_IDS, PROVIDER_NAMES, ProviderId } from '../core/model';

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export interface RenderOptions {
  nonce: string;
  cspSource: string;
}

/** Unverified items are excluded rather than counted as incompatible. */
export function compatibilityScore(snapshot: EnvironmentSnapshot, provider: ProviderId): number {
  const statuses = snapshot.inventory.map((item) => snapshot.compatibility[provider][item.id]?.status)
    .filter((status) => status === 'available' || status === 'partial' || status === 'not-available');
  if (statuses.length === 0) {
    return 0;
  }
  const points = statuses.reduce((sum, status) => sum + (status === 'available' ? 1 : status === 'partial' ? 0.5 : 0), 0);
  return Math.round((points / statuses.length) * 100);
}

function isCompatible(compat: Compatibility | undefined): boolean {
  return compat?.status === 'available' || compat?.status === 'partial';
}

export function renderDashboard(snapshot: EnvironmentSnapshot, options: RenderOptions): string {
  const byId = new Map(snapshot.inventory.map((item) => [item.id, item]));
  const buttons = PROVIDER_IDS.map((provider) => {
    const score = compatibilityScore(snapshot, provider);
    return `<button type="button" class="provider" data-provider-btn="${provider}" aria-pressed="${provider === 'copilot'}">
      <span>${escapeHtml(PROVIDER_NAMES[provider])}</span><strong>${score}%</strong>
    </button>`;
  }).join('');
  const panels = PROVIDER_IDS.map((provider) => {
    const compatible = snapshot.inventory.filter((item) => isCompatible(snapshot.compatibility[provider][item.id]));
    const agents = compatible.filter((item) => item.kind === 'agent');
    const skills = compatible.filter((item) => item.kind === 'skill');
    const mcpServers = compatible.filter((item) => item.kind === 'tool' && (
      item.format === 'mcp-vscode' || item.format === 'mcp-claude' || item.format === 'mcp-codex'
    ));
    const files = compatible.filter((item) => item.kind !== 'agent' && item.kind !== 'skill');
    return `<div data-provider-panel="${provider}"${provider === 'copilot' ? '' : ' hidden'}>
      ${section('Agents', agents.map((item) => renderItem(item, provider, snapshot, byId)), 'No compatible agents found.')}
      ${section('Skills', skills.map((item) => renderItem(item, provider, snapshot, byId)), 'No compatible skills found.')}
      ${section('MCP servers', mcpServers.map((item) => renderItem(item, provider, snapshot, byId)), 'No compatible MCP servers found.')}
      ${section('Related files', renderFiles(files, provider, snapshot, byId), 'No compatible files found.')}
    </div>`;
  }).join('');

  const about = snapshot.about;
  const body = `<main class="dashboard">
    <header class="topbar"><div><p class="eyebrow">REPOSITORY OVERVIEW</p><h1>About this Repository</h1></div>
      <button id="refresh" class="refresh" type="button" aria-label="Refresh repository analysis" title="Refresh repository analysis">↻</button>
    </header>
    ${renderWarnings(snapshot.warnings)}
    <section class="about" aria-label="Repository details">
      ${field('Name', about.name)}
      ${field('Description', about.description)}
      <details class="about-more"><summary>More details</summary>
        ${field('Main purpose', about.purpose)}
        ${field('AI implementation', about.aiImplementation)}
        ${field('Technologies', about.technologies.join(', ') || null)}
        ${field('Sources', about.sources.join(', ') || null)}
      </details>
    </section>
    <section class="providers" aria-labelledby="providers-heading">
      <h2 id="providers-heading">AI Providers</h2>
      <div class="provider-bar" role="group" aria-label="Select AI provider">${buttons}</div>
      <p class="score-note">Estimated from detected items: available = 1, partial = ½, not available = 0. Unverified items are excluded; 0% is also shown when no items can be evaluated. Static analysis does not verify provider loading.</p>
    </section>
    ${panels}
  </main>`;
  return page(body, options, true);
}

export function renderMessage(title: string, message: string, options: RenderOptions): string {
  return page(`<main class="dashboard"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></main>`, options, false);
}

function page(body: string, { nonce, cspSource }: RenderOptions, interactive: boolean): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}' ${cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI Environment Explorer</title><style nonce="${nonce}">${STYLES}</style></head>
<body>${body}${interactive ? `<script nonce="${nonce}">${SCRIPT}</script>` : ''}</body></html>`;
}

function renderWarnings(warnings: string[]): string {
  return warnings.length ? `<details class="warnings"><summary>Analysis warnings (${warnings.length})</summary><ul>${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul></details>` : '';
}

function field(label: string, value: string | null): string {
  return `<div class="field"><span class="label">${escapeHtml(label)}</span><span>${value ? escapeHtml(value) : 'Not identified'}</span></div>`;
}

function section(title: string, items: string[], empty: string): string {
  return `<section class="inventory"><h2>${escapeHtml(title)} <span class="count">${items.length}</span></h2>
    ${items.length ? `<div class="list">${items.join('')}</div>` : `<p class="empty">${escapeHtml(empty)}</p>`}</section>`;
}

function renderFiles(items: InventoryItem[], provider: ProviderId, snapshot: EnvironmentSnapshot, byId: Map<string, InventoryItem>): string[] {
  const files = new Map<string, InventoryItem[]>();
  for (const item of items) {
    const group = files.get(item.path) ?? [];
    group.push(item);
    files.set(item.path, group);
  }
  return [...files.entries()].map(([path, group]) => `<details class="item"><summary><span>${escapeHtml(path)}</span></summary>
    <div class="item-body">${group.map((item) => itemDetails(item, provider, snapshot, byId, group.length > 1)).join('')}</div></details>`);
}

function renderItem(item: InventoryItem, provider: ProviderId, snapshot: EnvironmentSnapshot, byId: Map<string, InventoryItem>): string {
  return `<details class="item"><summary><span>${escapeHtml(item.name)}</span>${snapshot.compatibility[provider][item.id]?.status === 'partial' ? '<span class="partial">Partial</span>' : ''}</summary>
    <div class="item-body">${itemDetails(item, provider, snapshot, byId, false)}</div></details>`;
}

function itemDetails(item: InventoryItem, provider: ProviderId, snapshot: EnvironmentSnapshot, byId: Map<string, InventoryItem>, showName: boolean): string {
  const refs = (ids: string[]): string[] => ids.map((id) => byId.get(id)?.name ?? id);
  const rows = [
    item.kind === 'agent' ? row('Tools', item.declaredTools) : '',
    item.kind === 'agent' ? row('Skills', refs(item.references.skills)) : '',
    item.kind === 'agent' ? row('Instructions', refs(item.references.instructions)) : '',
    item.kind === 'agent' ? row('MCP servers', refs(item.references.tools)) : '',
    item.kind === 'skill' ? row('Resources', item.resources) : '',
    item.kind === 'skill' ? row('Scripts', item.scripts) : '',
    item.kind === 'instruction' ? row('Imports', item.imports) : '',
    item.kind === 'workflow' ? row('Triggers', item.triggers) : '',
    item.config ? field('Configuration', item.config) : '',
    row('Referenced by', refs(item.referencedBy)),
  ].join('');
  const compat = snapshot.compatibility[provider][item.id];
  return `${showName ? `<h3>${escapeHtml(item.name)}</h3>` : ''}
    <p>${escapeHtml(item.description ?? 'No description available.')}</p>
    ${field('Path', item.path)}${rows}
    <p class="reason">${escapeHtml(compat?.status === 'partial' ? 'Partial compatibility. ' : '')}${escapeHtml(compat?.reasons.join(' ') ?? '')}</p>`;
}

function row(label: string, values: string[]): string {
  return values.length ? field(label, values.join(', ')) : '';
}

const SCRIPT = `
(function () {
  const vscode = acquireVsCodeApi();
  const buttons = document.querySelectorAll('[data-provider-btn]');
  const panels = document.querySelectorAll('[data-provider-panel]');
  function select(id) {
    if (!Array.from(buttons).some(function (button) { return button.dataset.providerBtn === id; })) { return; }
    buttons.forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.providerBtn === id)); });
    panels.forEach(function (panel) { panel.hidden = panel.dataset.providerPanel !== id; });
    vscode.setState({ provider: id });
  }
  buttons.forEach(function (button) { button.addEventListener('click', function () { select(button.dataset.providerBtn); }); });
  const saved = vscode.getState();
  if (saved && saved.provider) { select(saved.provider); }
  document.getElementById('refresh').addEventListener('click', function () { vscode.postMessage({ type: 'refresh' }); });
})();
`;

const STYLES = `
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size) var(--vscode-font-family); line-height: 1.5; }
.dashboard { width: min(100%, 70rem); margin: 0 auto; padding: 2rem clamp(1rem, 4vw, 3rem) 4rem; }
.topbar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
.eyebrow { color: var(--vscode-descriptionForeground); font-size: .75em; font-weight: 700; letter-spacing: .14em; margin: 0 0 .4rem; }
h1 { font-size: 1.8em; margin: 0; line-height: 1.2; }
h2 { font-size: 1.15em; margin: 0 0 .8rem; }
h3 { font-size: 1em; margin: .8rem 0 .3rem; }
button { font: inherit; cursor: pointer; }
button:focus-visible, summary:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 2px; }
.refresh { width: 2.5rem; height: 2.5rem; border: 1px solid var(--vscode-panel-border); background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); font-size: 1.4em; border-radius: .25rem; }
.about { border-left: .2rem solid var(--vscode-focusBorder); background: var(--vscode-sideBar-background); padding: 1rem 1.25rem; }
.field { display: grid; grid-template-columns: minmax(7rem, 10rem) minmax(0, 1fr); gap: .75rem; margin: .35rem 0; overflow-wrap: anywhere; }
.label { color: var(--vscode-descriptionForeground); }
.about-more { margin-top: .8rem; }
summary { cursor: pointer; min-height: 2rem; }
.about-more summary { color: var(--vscode-textLink-foreground); }
.providers, .inventory { margin-top: 2rem; }
.provider-bar { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: .5rem; }
.provider { display: flex; justify-content: space-between; align-items: center; gap: .75rem; min-height: 3rem; padding: .6rem .8rem; text-align: left; border: 1px solid var(--vscode-panel-border); border-radius: .25rem; color: var(--vscode-foreground); background: var(--vscode-sideBar-background); }
.provider[aria-pressed="true"] { border-color: var(--vscode-focusBorder); background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
.provider strong { font-family: var(--vscode-editor-font-family, monospace); white-space: nowrap; }
.score-note, .reason, .empty { color: var(--vscode-descriptionForeground); font-size: .9em; }
.score-note { margin: .7rem 0 0; }
.count { color: var(--vscode-descriptionForeground); font-weight: 400; margin-left: .4rem; }
.list { border-top: 1px solid var(--vscode-panel-border); }
.item { border-bottom: 1px solid var(--vscode-panel-border); }
.item summary { padding: .75rem .4rem; overflow-wrap: anywhere; }
.item summary span:first-child { font-weight: 600; }
.item-body { padding: 0 .4rem 1rem 1.5rem; }
.item-body p { margin: .4rem 0; overflow-wrap: anywhere; }
.partial { margin-left: .7rem; color: var(--vscode-descriptionForeground); font-size: .85em; }
.warnings { border: 1px solid var(--vscode-editorWarning-foreground); padding: .7rem; margin-bottom: 1rem; }
@media (max-width: 32rem) { .field { grid-template-columns: 1fr; gap: 0; } }
`;
