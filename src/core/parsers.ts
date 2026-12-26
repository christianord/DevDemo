export type FrontmatterValue = string | string[] | boolean;

export interface ParsedMarkdown {
  data: Record<string, FrontmatterValue>;
  body: string;
}

/** Parses the YAML subset used by agent/skill/instruction files (scalars, inline and block lists). */
export function parseFrontmatter(text: string): ParsedMarkdown {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { data: {}, body: normalized };
  }
  const end = normalized.indexOf('\n---', 4);
  if (end === -1) {
    return { data: {}, body: normalized };
  }
  const header = normalized.slice(4, end);
  const afterClose = normalized.indexOf('\n', end + 1);
  const body = afterClose === -1 ? '' : normalized.slice(afterClose + 1);

  const data: Record<string, FrontmatterValue> = {};
  const lines = header.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const match = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!match) {
      continue;
    }
    const key = match[1];
    const raw = match[2].trim();

    if (raw === '' || raw === '>' || raw === '|') {
      const block: string[] = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
        block.push(lines[++i]);
      }
      const nonEmpty = block.filter((l) => l.trim() !== '');
      if (nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*-\s+/.test(l))) {
        data[key] = nonEmpty.map((l) => unquote(l.replace(/^\s*-\s+/, '').trim()));
      } else if (nonEmpty.length > 0) {
        data[key] = nonEmpty.map((l) => l.trim()).join(' ');
      }
      continue;
    }
    if (raw.startsWith('[') && raw.endsWith(']')) {
      data[key] = raw
        .slice(1, -1)
        .split(',')
        .map((v) => unquote(v.trim()))
        .filter((v) => v !== '');
      continue;
    }
    if (raw === 'true' || raw === 'false') {
      data[key] = raw === 'true';
      continue;
    }
    data[key] = unquote(raw);
  }
  return { data, body };
}

export function asString(value: FrontmatterValue | undefined): string | undefined {
  if (typeof value === 'string') {
    return value.trim() === '' ? undefined : value.trim();
  }
  return undefined;
}

/** Lists may be written as YAML lists or as comma separated strings (Claude agents). */
export function asList(value: FrontmatterValue | undefined): string[] {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v !== '');
  }
  return [];
}

/** First non-heading paragraph of a Markdown body, collapsed to one line. */
export function firstParagraph(markdown: string, maxLength = 240): string | undefined {
  const paragraphs = markdown.replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  for (const paragraph of paragraphs) {
    const lines = paragraph
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '' && !l.startsWith('#') && !l.startsWith('---') && !l.startsWith('```') && !l.startsWith('|'));
    if (lines.length > 0) {
      const text = lines.join(' ').replace(/^[-*]\s+/, '');
      return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
    }
  }
  return undefined;
}

function unquote(value: string): string {
  if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
    return value.slice(1, -1);
  }
  return value;
}

/** Parses JSON that may contain comments and trailing commas (e.g. .vscode/mcp.json). */
export function parseJsonc(text: string): unknown {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\') {
        out += text[++i] ?? '';
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') {
        i++;
      }
      out += '\n';
    } else if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        i++;
      }
      i++;
    } else {
      out += ch;
    }
  }
  return JSON.parse(out.replace(/\uFEFF/g, '').replace(/,(\s*[}\]])/g, '$1'));
}

export type TomlValue = string | boolean | number | string[];
export type TomlTables = Record<string, Record<string, TomlValue>>;

/** Minimal TOML reader: table headers plus string/bool/number/string-array values. */
export function parseToml(text: string): TomlTables {
  const tables: TomlTables = { '': {} };
  let current = '';
  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) {
      continue;
    }
    const header = /^\[([^\[\]]+)\]\s*(#.*)?$/.exec(line);
    if (header) {
      current = splitTomlPath(header[1]).join('.');
      tables[current] ??= {};
      continue;
    }
    const kv = /^([A-Za-z0-9_-]+|"[^"]*"|'[^']*')\s*=\s*(.+)$/.exec(line);
    if (!kv) {
      continue;
    }
    const value = parseTomlValue(kv[2].trim());
    if (value !== undefined) {
      tables[current][unquote(kv[1])] = value;
    }
  }
  return tables;
}

export function splitTomlPath(pathText: string): string[] {
  const parts: string[] = [];
  const regex = /\s*(?:"([^"]*)"|'([^']*)'|([^.\s]+))\s*(?:\.|$)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pathText)) !== null && match[0] !== '') {
    parts.push(match[1] ?? match[2] ?? match[3]);
  }
  return parts;
}

function parseTomlValue(raw: string): TomlValue | undefined {
  if (raw.startsWith('"') || raw.startsWith("'")) {
    const quote = raw[0];
    const end = raw.indexOf(quote, 1);
    return end === -1 ? undefined : raw.slice(1, end);
  }
  if (raw.startsWith('[')) {
    const end = raw.lastIndexOf(']');
    if (end === -1) {
      return undefined;
    }
    const items = raw.slice(1, end).match(/"[^"]*"|'[^']*'/g) ?? [];
    return items.map(unquote);
  }
  if (/^(true|false)\b/.test(raw)) {
    return raw.startsWith('true');
  }
  const number = /^-?\d+(\.\d+)?/.exec(raw);
  return number ? Number(number[0]) : undefined;
}
