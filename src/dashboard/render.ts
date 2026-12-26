import {
  AvailabilityStatus,
  Compatibility,
  EnvironmentSnapshot,
  InventoryItem,
  ItemKind,
  PROVIDER_IDS,
  PROVIDER_NAMES,
  ProviderId,
} from '../core/model';

const STATUS_LABELS: Record<AvailabilityStatus, string> = {
  available: 'Available',
  partial: 'Partial',
  'not-available': 'Not available',
  'not-verified': 'Not verified',
};

const BASIS_LABELS: Record<Compatibility['basis'], string> = {
  inferred: 'inferred',
  verified: 'verified',
  none: 'no evidence',
};

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export interface RenderOptions {
  nonce: string;
  cspSource: string;
}

export function renderDashboard(snapshot: EnvironmentSnapshot, options: RenderOptions): string {
  const byKind = (kind: ItemKind): InventoryItem[] => snapshot.inventory.filter((i) => i.kind === kind);
  const byId = new Map(snapshot.inventory.map((i) => [i.id, i]));

  const body = `
    <header class="topbar">
      <div>
        <h1>AI Environment Explorer</h1>
        <p class="muted">Read-only analysis · ${escapeHtml(snapshot.root)} · ${escapeHtml(new Date(snapshot.generatedAt).toLocaleString())}</p>
      </div>
      <button id="refresh" type="button">Refresh</button>
    </header>
    ${renderWarnings(snapshot.warnings)}
    ${renderAbout(snapshot)}
    ${renderProviders(snapshot)}
    ${section('agents', 'Agents', byKind('agent'), 'No agents were found.', (i) => agentDetails(i, byId), snapshot)}
    ${section('skills', 'Skills', byKind('skill'), 'No skills were found.', (i) => skillDetails(i, byId), snapshot)}
    ${section('instructions', 'Instructions & Context', byKind('instruction'), 'No instruction or context files were found.', (i) => instructionDetails(i, byId), snapshot)}
    ${section('tools', 'Tools & MCP', byKind('tool'), 'No MCP servers, tools or AI-related scripts were found.', toolDetails, snapshot)}
    ${section('workflows', 'Workflows', byKind('workflow'), 'No workflows were identified.', (i) => workflowDetails(i, byId), snapshot)}`;

  return page(body, options, true);
}

export function renderMessage(title: string, message: string, options: RenderOptions): string {
  return page(`<section class="card"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p></section>`, options, false);
}

function page(body: string, { nonce, cspSource }: RenderOptions, interactive: boolean): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}' ${cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI Environment Explorer</title>
<style nonce="${nonce}">${STYLES}</style>
</head>
<body data-provider="copilot">
${body}
${interactive ? `<script nonce="${nonce}">${SCRIPT}</script>` : ''}
</body>
</html>`;
}

function renderWarnings(warnings: string[]): string {
  if (warnings.length === 0) {
    return '';
  }
  return `<section class="card warn"><h2>Warnings</h2><ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></section>`;
}

function field(label: string, value: string | null): string {
  return `<div class="field"><span class="label">${escapeHtml(label)}</span>${
    value ? `<span>${escapeHtml(value)}</span>` : '<span class="muted">Not identified</span>'
  }</div>`;
}

function renderAbout(snapshot: EnvironmentSnapshot): string {
  const { about } = snapshot;
  const tech = about.technologies.length > 0 ? about.technologies.map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join('') : '<span class="muted">Not identified</span>';
  return `<section class="card" id="about">
    <h2>About this Repository</h2>
    ${field('Name', about.name)}
    ${field('Description', about.description)}
    ${field('Main purpose', about.purpose)}
    ${field('AI implementation', about.aiImplementation)}
    <div class="field"><span class="label">Technologies</span><span>${tech}</span></div>
    ${about.sources.length > 0 ? `<p class="muted small">Sources: ${about.sources.map(escapeHtml).join(', ')}</p>` : ''}
  </section>`;
}

function renderProviders(snapshot: EnvironmentSnapshot): string {
  const selector = PROVIDER_IDS.map(
    (id) => `<button type="button" class="provider-btn" data-provider-btn="${id}" aria-pressed="${id === 'copilot'}">${escapeHtml(PROVIDER_NAMES[id])}</button>`,
  ).join('');
  const cards = snapshot.providers
    .map((p) => {
      const evidence =
        p.evidence.length > 0
          ? `<ul class="paths">${p.evidence.slice(0, 8).map((e) => `<li><code>${escapeHtml(e)}</code></li>`).join('')}${p.evidence.length > 8 ? `<li class="muted">+${p.evidence.length - 8} more</li>` : ''}</ul>`
          : '';
      return `<div class="item">
        <div class="item-head"><strong>${escapeHtml(p.name)}</strong>
          <span class="badge ${p.configured ? 'status-available' : 'status-not-verified'}">${p.configured ? 'Configured' : 'No configuration found'}</span></div>
        ${p.group === 'other' ? '<p class="muted small">Detected only; compatibility is not analyzed for this provider.</p>' : ''}
        ${evidence}
      </div>`;
    })
    .join('');
  return `<section class="card" id="providers">
    <h2>AI Providers</h2>
    <p class="muted">Select a provider to update the availability of every element below. Elements are never hidden.</p>
    <div class="provider-bar" role="group" aria-label="Provider">${selector}</div>
    <p class="muted small legend">
      <strong>Detected</strong> = the file exists · <strong>inferred</strong> = based on the provider's known discovery mechanisms ·
      <strong>verified</strong> = observed loaded by the provider (never produced by this static analysis).
      A file existing does not prove a provider loaded it.
    </p>
    <div class="grid">${cards}</div>
  </section>`;
}

function section(
  id: string,
  title: string,
  items: InventoryItem[],
  emptyText: string,
  details: (item: InventoryItem) => string,
  snapshot: EnvironmentSnapshot,
): string {
  const content = items.length === 0 ? `<p class="empty">${escapeHtml(emptyText)}</p>` : `<div class="list">${items.map((i) => renderItem(i, details(i), snapshot)).join('')}</div>`;
  return `<section class="card" id="${id}"><h2>${escapeHtml(title)} <span class="count">${items.length}</span></h2>${content}</section>`;
}

function renderItem(item: InventoryItem, details: string, snapshot: EnvironmentSnapshot): string {
  const perProvider = PROVIDER_IDS.map((p) => renderCompatibility(p, snapshot.compatibility[p]?.[item.id])).join('');
  return `<article class="item">
    <div class="item-head">
      <strong>${escapeHtml(item.name)}</strong>
      <span class="chip">Detected</span>
      ${perProvider}
    </div>
    <p class="muted"><code>${escapeHtml(item.path)}</code></p>
    <p>${item.description ? escapeHtml(item.description) : '<span class="muted">No description</span>'}</p>
    ${details}
    ${PROVIDER_IDS.map((p) => renderReasons(p, snapshot.compatibility[p]?.[item.id])).join('')}
  </article>`;
}

function renderCompatibility(provider: ProviderId, compat: Compatibility | undefined): string {
  const status = compat?.status ?? 'not-verified';
  const basis = compat?.basis ?? 'none';
  return `<span class="prov prov-${provider}"><span class="badge status-${status}">${STATUS_LABELS[status]}</span><span class="basis">${BASIS_LABELS[basis]}</span></span>`;
}

function renderReasons(provider: ProviderId, compat: Compatibility | undefined): string {
  if (!compat || compat.reasons.length === 0) {
    return '';
  }
  return `<ul class="prov prov-${provider} reasons">${compat.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`;
}

function row(label: string, values: string[], empty = 'None'): string {
  const content = values.length > 0 ? values.join('') : `<span class="muted">${empty}</span>`;
  return `<div class="field"><span class="label">${escapeHtml(label)}</span><span>${content}</span></div>`;
}

const code = (value: string): string => `<code class="tag">${escapeHtml(value)}</code>`;

function refList(ids: string[], byId: Map<string, InventoryItem>): string[] {
  return ids.map((id) => code(byId.get(id)?.name ?? id));
}

function agentDetails(item: InventoryItem, byId: Map<string, InventoryItem>): string {
  return [
    row('Tools', item.declaredTools.map(code), 'None declared'),
    row('Skills', refList(item.references.skills, byId)),
    row('Instructions / context', refList(item.references.instructions, byId)),
    row('MCP servers', refList(item.references.tools, byId)),
  ].join('');
}

function skillDetails(item: InventoryItem, byId: Map<string, InventoryItem>): string {
  return [
    row('Resources', item.resources.map(code)),
    row('Scripts', item.scripts.map(code)),
    row('Referenced by agents', refList(item.referencedBy, byId)),
  ].join('');
}

function instructionDetails(item: InventoryItem, byId: Map<string, InventoryItem>): string {
  return [row('Referenced by', refList(item.referencedBy, byId)), item.imports.length > 0 ? row('Imports', item.imports.map(code)) : ''].join('');
}

function toolDetails(item: InventoryItem): string {
  return item.config ? row('Configuration', [code(item.config)]) : '';
}

function workflowDetails(item: InventoryItem, byId: Map<string, InventoryItem>): string {
  return [
    item.triggers.length > 0 ? row('Triggers', item.triggers.map(code)) : '',
    row('Agents', refList(item.references.agents, byId)),
    row('Skills', refList(item.references.skills, byId)),
    row('Tools', [...item.declaredTools.map(code), ...refList(item.references.tools, byId)]),
  ].join('');
}

const SCRIPT = `
(function () {
  const vscode = acquireVsCodeApi();
  const buttons = document.querySelectorAll('[data-provider-btn]');
  function select(id) {
    document.body.dataset.provider = id;
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.providerBtn === id)); });
    vscode.setState({ provider: id });
  }
  buttons.forEach(function (b) { b.addEventListener('click', function () { select(b.dataset.providerBtn); }); });
  const saved = vscode.getState();
  if (saved && saved.provider) { select(saved.provider); }
  document.getElementById('refresh').addEventListener('click', function () { vscode.postMessage({ type: 'refresh' }); });
})();
`;

const STYLES = `
:root { color-scheme: dark; }
body { font-family: var(--vscode-font-family, system-ui, sans-serif); font-size: var(--vscode-font-size, 13px); color: var(--vscode-foreground, #ccc); background: var(--vscode-editor-background, #1e1e1e); margin: 0; padding: 16px 24px 48px; line-height: 1.5; }
h1 { font-size: 1.6em; margin: 0; font-weight: 600; }
h2 { font-size: 1.15em; margin: 0 0 10px; font-weight: 600; }
code { font-family: var(--vscode-editor-font-family, monospace); font-size: 0.92em; }
.topbar { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 16px; }
.muted { color: var(--vscode-descriptionForeground, #9d9d9d); margin: 2px 0; }
.small { font-size: 0.88em; }
.card { background: var(--vscode-sideBar-background, #252526); border: 1px solid var(--vscode-panel-border, #3c3c3c); border-radius: 6px; padding: 14px 16px; margin-bottom: 14px; }
.card.warn { border-color: var(--vscode-editorWarning-foreground, #cca700); }
.count { font-weight: 400; font-size: 0.85em; color: var(--vscode-descriptionForeground, #9d9d9d); margin-left: 6px; }
.empty { color: var(--vscode-descriptionForeground, #9d9d9d); font-style: italic; margin: 4px 0; }
.field { display: flex; gap: 12px; margin: 3px 0; }
.field .label { flex: 0 0 170px; color: var(--vscode-descriptionForeground, #9d9d9d); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; }
.list { display: flex; flex-direction: column; gap: 10px; }
.item { background: var(--vscode-editor-background, #1e1e1e); border: 1px solid var(--vscode-panel-border, #3c3c3c); border-radius: 5px; padding: 10px 12px; }
.item p { margin: 3px 0; }
.item-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.chip, .tag { display: inline-block; background: var(--vscode-badge-background, #4d4d4d); color: var(--vscode-badge-foreground, #fff); border-radius: 10px; padding: 0 8px; font-size: 0.85em; margin: 0 4px 2px 0; }
.tag { border-radius: 4px; }
.badge { display: inline-block; border-radius: 4px; padding: 1px 8px; font-size: 0.85em; font-weight: 600; color: #fff; }
.status-available { background: #2e7d32; }
.status-partial { background: #b26a00; }
.status-not-available { background: #b3261e; }
.status-not-verified { background: #5f6368; }
.basis { margin-left: 6px; font-size: 0.8em; color: var(--vscode-descriptionForeground, #9d9d9d); }
.reasons { margin: 4px 0 0; padding-left: 18px; color: var(--vscode-descriptionForeground, #9d9d9d); font-size: 0.9em; }
.paths { margin: 6px 0 0; padding-left: 18px; }
.provider-bar { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
button { cursor: pointer; border: 1px solid transparent; border-radius: 3px; padding: 5px 12px; font: inherit; color: var(--vscode-button-secondaryForeground, #fff); background: var(--vscode-button-secondaryBackground, #3a3d41); }
button:hover { background: var(--vscode-button-secondaryHoverBackground, #45494e); }
#refresh, .provider-btn[aria-pressed="true"] { color: var(--vscode-button-foreground, #fff); background: var(--vscode-button-background, #0e639c); }
#refresh:hover { background: var(--vscode-button-hoverBackground, #1177bb); }
.legend { margin: 6px 0 12px; }
body[data-provider="copilot"] .prov:not(.prov-copilot),
body[data-provider="claude"] .prov:not(.prov-claude),
body[data-provider="codex"] .prov:not(.prov-codex) { display: none; }
`;
