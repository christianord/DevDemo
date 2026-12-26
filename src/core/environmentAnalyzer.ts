import * as path from 'node:path';
import { createItem, InventoryItem, ItemFormat, ItemKind } from './model';
import { asList, asString, firstParagraph, parseFrontmatter, parseJsonc, parseToml, FrontmatterValue } from './parsers';
import type { RepositoryScan } from './scanner';

interface FileClass {
  kind: ItemKind;
  format: ItemFormat;
}

const SCRIPT_EXT = /\.(sh|bash|zsh|py|js|mjs|cjs|ts|ps1|bat|cmd|rb)$/i;
const AI_SCRIPT_HINT = /(agent|skill|mcp|copilot|claude|codex|llm|prompt|(^|[^a-z])ai([^a-z]|$))/i;

const SKILL_LOCATIONS: Array<{ regex: RegExp; format: ItemFormat }> = [
  { regex: /^\.github\/skills\/([^/]+)\/SKILL\.md$/, format: 'skill-github' },
  { regex: /^\.claude\/skills\/([^/]+)\/SKILL\.md$/, format: 'skill-claude' },
  { regex: /^\.agents\/skills\/([^/]+)\/SKILL\.md$/, format: 'skill-agents' },
];

const MCP_FILES: Record<string, ItemFormat> = {
  '.vscode/mcp.json': 'mcp-vscode',
  '.mcp.json': 'mcp-claude',
  '.codex/config.toml': 'mcp-codex',
};

export function classifyFile(file: string): FileClass | undefined {
  const rules: Array<[RegExp, FileClass]> = [
    [/^\.github\/copilot-instructions\.md$/, { kind: 'instruction', format: 'copilot-instructions' }],
    [/^\.github\/instructions\/.+\.instructions\.md$/, { kind: 'instruction', format: 'path-instructions' }],
    [/(^|\/)AGENTS\.md$/, { kind: 'instruction', format: 'agents-md' }],
    [/(^|\/)CLAUDE\.md$/, { kind: 'instruction', format: 'claude-md' }],
    [/^\.claude\/rules\/.+\.md$/, { kind: 'instruction', format: 'claude-rule' }],
    [/^\.github\/agents\/.+\.md$/, { kind: 'agent', format: 'copilot-agent' }],
    [/^\.claude\/agents\/.+\.md$/, { kind: 'agent', format: 'claude-agent' }],
    [/^\.codex\/agents\/.+\.toml$/, { kind: 'agent', format: 'codex-agent' }],
    [/^\.github\/prompts\/.+\.prompt\.md$/, { kind: 'workflow', format: 'copilot-prompt' }],
    [/^\.claude\/commands\/.+\.md$/, { kind: 'workflow', format: 'claude-command' }],
    [/^\.github\/workflows\/[^/]+\.ya?ml$/, { kind: 'workflow', format: 'github-workflow' }],
    [/(^|\/)ARCHITECTURE\.md$/i, { kind: 'instruction', format: 'context-doc' }],
    [/^docs\/.+\.md$/, { kind: 'instruction', format: 'context-doc' }],
  ];
  return rules.find(([regex]) => regex.test(file))?.[1];
}

interface AnalysisContext {
  items: InventoryItem[];
  /** Raw text per item id, used to resolve references. */
  texts: Map<string, string>;
  /** Skill names declared in frontmatter, per item id. */
  declaredSkills: Map<string, string[]>;
}

export async function analyzeEnvironment(scan: RepositoryScan): Promise<InventoryItem[]> {
  const ctx: AnalysisContext = { items: [], texts: new Map(), declaredSkills: new Map() };
  const consumed = new Set<string>();

  for (const file of scan.files) {
    const skill = SKILL_LOCATIONS.map((loc) => ({ loc, match: loc.regex.exec(file) })).find((r) => r.match);
    if (skill?.match) {
      await addSkill(scan, ctx, file, skill.match[1], skill.loc.format);
      consumed.add(file);
      continue;
    }
    const mcpFormat = MCP_FILES[file];
    if (mcpFormat) {
      await addMcpServers(scan, ctx, file, mcpFormat);
      continue;
    }
    const fileClass = classifyFile(file);
    if (fileClass) {
      await addFileItem(scan, ctx, file, fileClass);
    }
  }

  for (const file of scan.files) {
    if (!consumed.has(file) && isAiScript(file)) {
      ctx.items.push(createItem({ id: `tool:${file}`, kind: 'tool', format: 'ai-script', name: path.posix.basename(file), path: file, scripts: [file] }));
    }
  }

  linkReferences(ctx);
  return ctx.items;
}

function isAiScript(file: string): boolean {
  if (!SCRIPT_EXT.test(file)) {
    return false;
  }
  if (/^\.claude\/hooks\//.test(file)) {
    return true;
  }
  return /^(\.github\/)?scripts\//.test(file) && AI_SCRIPT_HINT.test(file);
}

async function addSkill(scan: RepositoryScan, ctx: AnalysisContext, file: string, dirName: string, format: ItemFormat): Promise<void> {
  const text = await scan.readText(file);
  const dir = path.posix.dirname(file);
  const parsed = parseFrontmatter(text ?? '');
  const resources = scan.files.filter((f) => f.startsWith(`${dir}/`) && f !== file);
  const item = createItem({
    id: `skill:${file}`,
    kind: 'skill',
    format,
    name: asString(parsed.data.name) ?? dirName,
    description: asString(parsed.data.description) ?? firstParagraph(parsed.body),
    path: dir,
    resources,
    scripts: resources.filter((r) => SCRIPT_EXT.test(r)),
  });
  ctx.items.push(item);
  ctx.texts.set(item.id, parsed.body);
}

async function addFileItem(scan: RepositoryScan, ctx: AnalysisContext, file: string, fileClass: FileClass): Promise<void> {
  const text = await scan.readText(file);
  if (text === undefined) {
    return;
  }
  const base = path.posix.basename(file);
  const id = `${fileClass.kind}:${file}`;

  if (fileClass.format === 'codex-agent') {
    const top = parseToml(text)[''] ?? {};
    ctx.items.push(
      createItem({
        id,
        kind: 'agent',
        format: fileClass.format,
        name: typeof top.name === 'string' ? top.name : base.replace(/\.toml$/, ''),
        description: typeof top.description === 'string' ? top.description : undefined,
        path: file,
      }),
    );
    ctx.texts.set(id, typeof top.developer_instructions === 'string' ? top.developer_instructions : '');
    return;
  }

  if (fileClass.format === 'github-workflow') {
    ctx.items.push(
      createItem({
        id,
        kind: 'workflow',
        format: fileClass.format,
        name: /^name:\s*(.+)$/m.exec(text)?.[1].trim().replace(/^["']|["']$/g, '') ?? base,
        path: file,
        triggers: parseWorkflowTriggers(text),
      }),
    );
    ctx.texts.set(id, text);
    return;
  }

  const parsed = parseFrontmatter(text);
  const data = parsed.data;
  const fallbackName = base.replace(/\.(agent|prompt|instructions)\.md$/, '').replace(/\.md$/, '');
  const description =
    asString(data.description) ?? (data.applyTo !== undefined ? `Applies to: ${asList(data.applyTo).join(', ')}` : undefined) ?? firstParagraph(parsed.body);

  const item = createItem({
    id,
    kind: fileClass.kind,
    format: fileClass.format,
    name: asString(data.name) ?? fallbackName,
    description,
    path: file,
    declaredTools: asList(data.tools),
    imports: fileClass.format === 'claude-md' ? parseImports(parsed.body, file, scan.files) : [],
  });
  ctx.items.push(item);
  ctx.texts.set(id, parsed.body);
  const skills = asList(data.skills as FrontmatterValue | undefined);
  if (skills.length > 0) {
    ctx.declaredSkills.set(id, skills);
  }
}

function parseImports(body: string, file: string, files: readonly string[]): string[] {
  const dir = path.posix.dirname(file);
  const imports = new Set<string>();
  for (const match of body.matchAll(/(?:^|\s)@([\w./-]+\.\w+)/g)) {
    const resolved = path.posix.normalize(dir === '.' ? match[1] : `${dir}/${match[1]}`);
    if (files.includes(resolved)) {
      imports.add(resolved);
    }
  }
  return [...imports];
}

export function parseWorkflowTriggers(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const index = lines.findIndex((l) => /^["']?on["']?:/.test(l));
  if (index === -1) {
    return [];
  }
  const inline = lines[index].replace(/^["']?on["']?:\s*/, '').trim();
  if (inline !== '') {
    return inline
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t !== '' && !t.startsWith('{') && !t.startsWith('#'));
  }
  const triggers: string[] = [];
  let indent: number | undefined;
  for (const line of lines.slice(index + 1)) {
    if (line.trim() === '' || line.trim().startsWith('#')) {
      continue;
    }
    const lead = line.length - line.trimStart().length;
    if (lead === 0) {
      break;
    }
    indent ??= lead;
    const key = /^([\w-]+):/.exec(line.trim());
    if (lead === indent && key) {
      triggers.push(key[1]);
    } else if (lead === indent && line.trim().startsWith('- ')) {
      triggers.push(line.trim().slice(2).trim());
    }
  }
  return triggers;
}

async function addMcpServers(scan: RepositoryScan, ctx: AnalysisContext, file: string, format: ItemFormat): Promise<void> {
  const text = await scan.readText(file);
  if (text === undefined) {
    return;
  }
  let servers: Record<string, unknown> = {};
  try {
    if (format === 'mcp-codex') {
      const tables = parseToml(text);
      for (const [table, values] of Object.entries(tables)) {
        const match = /^mcp_servers\.([^.]+)$/.exec(table);
        if (match) {
          servers[match[1]] = values;
        }
      }
    } else {
      const json = parseJsonc(text) as Record<string, unknown>;
      const key = format === 'mcp-vscode' ? 'servers' : 'mcpServers';
      const value = json?.[key];
      servers = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    }
  } catch (error) {
    scan.warnings.push(`Cannot parse "${file}": ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  for (const [name, definition] of Object.entries(servers)) {
    const def = (definition && typeof definition === 'object' ? definition : {}) as Record<string, unknown>;
    ctx.items.push(
      createItem({
        id: `tool:${file}#${name}`,
        kind: 'tool',
        format,
        name,
        description: typeof def.url === 'string' ? 'MCP server (remote)' : 'MCP server (local process)',
        path: file,
        config: summarizeServer(def),
      }),
    );
  }
}

const SECRET_WORD = /(token|secret|password|passwd|api[-_]?key|apikey|auth|bearer|credential)/i;
const SECRET_VALUE = /^(sk-|ghp_|gho_|ghs_|github_pat_|xox[abp]-)[\w-]{8,}/;

/** Builds a display summary of an MCP server without leaking env values, headers or token-like arguments. */
export function summarizeServer(def: Record<string, unknown>): string {
  if (typeof def.url === 'string') {
    return `url: ${safeUrl(def.url)}`;
  }
  if (typeof def.command === 'string') {
    const args = Array.isArray(def.args) ? redactArgs(def.args) : [];
    return `command: ${[def.command, ...args].join(' ')}`;
  }
  return 'No command or url configured';
}

function safeUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}${url.pathname}`;
  } catch {
    return '(invalid url)';
  }
}

function redactArgs(args: unknown[]): string[] {
  const out: string[] = [];
  let redactNext = false;
  for (const arg of args) {
    const text = String(arg);
    if (redactNext) {
      out.push('***');
      redactNext = false;
    } else if (SECRET_VALUE.test(text) || /^Bearer\s/i.test(text)) {
      out.push('***');
    } else if (text.includes('=') && SECRET_WORD.test(text.split('=')[0])) {
      out.push(`${text.split('=')[0]}=***`);
    } else if (text.startsWith('-') && SECRET_WORD.test(text)) {
      out.push(text);
      redactNext = true;
    } else {
      out.push(text);
    }
  }
  return out;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentionsPath(text: string, target: string): boolean {
  return text.includes(target);
}

function mentionsStandalone(text: string, name: string): boolean {
  return new RegExp(`(?<![\\w./-])${escapeRegExp(name)}(?![\\w-])`).test(text);
}

function mentionsBackticked(text: string, name: string): boolean {
  return text.includes(`\`${name}\``);
}

function toolMatches(declared: string, server: string): boolean {
  return declared === server || declared.startsWith(`${server}/`) || declared.startsWith(`${server}.`) || declared === `mcp__${server}` || declared.startsWith(`mcp__${server}__`);
}

/** Agents and workflow-like items are the "sources" that can reference skills, instructions and tools. */
function linkReferences(ctx: AnalysisContext): void {
  const byId = new Map(ctx.items.map((i) => [i.id, i]));
  const sources = ctx.items.filter((i) => i.kind === 'agent' || i.kind === 'workflow');

  for (const source of sources) {
    const text = ctx.texts.get(source.id) ?? '';
    const declaredSkills = ctx.declaredSkills.get(source.id) ?? [];
    for (const target of ctx.items) {
      if (target.id === source.id) {
        continue;
      }
      if (target.kind === 'skill' && (declaredSkills.includes(target.name) || mentionsPath(text, target.path) || mentionsBackticked(text, target.name))) {
        source.references.skills.push(target.id);
      } else if (target.kind === 'instruction' && (mentionsPath(text, target.path) || mentionsStandalone(text, path.posix.basename(target.path)))) {
        source.references.instructions.push(target.id);
      } else if (target.kind === 'tool' && target.format !== 'ai-script') {
        if (source.declaredTools.some((t) => toolMatches(t, target.name)) || mentionsBackticked(text, target.name)) {
          source.references.tools.push(target.id);
        }
      } else if (target.kind === 'agent' && source.kind === 'workflow' && (mentionsPath(text, target.path) || mentionsBackticked(text, target.name))) {
        source.references.agents.push(target.id);
      }
    }
  }

  for (const source of sources) {
    const targets = [...source.references.skills, ...source.references.instructions, ...source.references.tools, ...source.references.agents];
    for (const id of targets) {
      byId.get(id)?.referencedBy.push(source.id);
    }
  }
}
