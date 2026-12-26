import * as path from 'node:path';
import { AboutInfo, InventoryItem, ProviderInfo } from './model';
import { firstParagraph, parseToml } from './parsers';
import type { RepositoryScan } from './scanner';

const PURPOSE_HEADING = /(purpose|objective|goal|overview|about|prop[oó]sito|objetivo|descripci[oó]n|acerca)/i;

/** Extracts repository facts from README, manifests and file layout. Unknown values stay null. */
export async function detectAbout(scan: RepositoryScan, inventory: readonly InventoryItem[], providers: readonly ProviderInfo[]): Promise<AboutInfo> {
  const sources: string[] = [];
  const readme = scan.files.find((f) => /^readme(\.md|\.markdown)?$/i.test(f));
  const readmeText = readme ? await scan.readText(readme) : undefined;
  if (readme && readmeText !== undefined) {
    sources.push(readme);
  }

  let pkg: { name?: unknown; description?: unknown; dependencies?: unknown; devDependencies?: unknown; engines?: unknown } | undefined;
  if (scan.files.includes('package.json')) {
    const text = await scan.readText('package.json');
    try {
      pkg = text === undefined ? undefined : JSON.parse(text);
      if (pkg) {
        sources.push('package.json');
      }
    } catch {
      scan.warnings.push('Cannot parse "package.json".');
    }
  }

  let pyproject: Record<string, string | boolean | number | string[]> | undefined;
  if (scan.files.includes('pyproject.toml')) {
    const text = await scan.readText('pyproject.toml');
    if (text !== undefined) {
      pyproject = parseToml(text).project;
      sources.push('pyproject.toml');
    }
  }

  const readmeTitle = readmeText ? /^#\s+(.+)$/m.exec(readmeText)?.[1].trim() : undefined;
  const name = str(pkg?.name) ?? str(pyproject?.name) ?? readmeTitle ?? (path.basename(scan.root) || null);
  const readmeIntro = readmeText ? firstParagraph(stripFirstHeading(readmeText)) : undefined;
  const description = str(pkg?.description) ?? str(pyproject?.description) ?? readmeIntro ?? null;

  return {
    name,
    description,
    purpose: readmeText ? purposeFromReadme(readmeText) ?? null : null,
    aiImplementation: summarizeAi(inventory, providers),
    technologies: detectTechnologies(scan.files, pkg),
    sources,
  };
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function stripFirstHeading(markdown: string): string {
  return markdown.replace(/^\s*#\s+.+\n/, '');
}

function purposeFromReadme(markdown: string): string | undefined {
  const sections = markdown.replace(/\r\n?/g, '\n').split(/^(?=#{2,3}\s)/m);
  for (const section of sections) {
    const heading = /^#{2,3}\s+(.+)\n/.exec(section);
    if (heading && PURPOSE_HEADING.test(heading[1])) {
      const paragraph = firstParagraph(section.slice(heading[0].length));
      if (paragraph) {
        return paragraph;
      }
    }
  }
  return undefined;
}

/** Only states what was counted; it does not interpret intent. */
function summarizeAi(inventory: readonly InventoryItem[], providers: readonly ProviderInfo[]): string | null {
  if (inventory.length === 0) {
    return null;
  }
  const count = (kind: InventoryItem['kind']): number => inventory.filter((i) => i.kind === kind).length;
  const parts = [
    `${count('agent')} agent(s)`,
    `${count('skill')} skill(s)`,
    `${count('instruction')} instruction/context file(s)`,
    `${count('tool')} tool(s)`,
    `${count('workflow')} workflow(s)`,
  ];
  const configured = providers.filter((p) => p.configured).map((p) => p.name);
  const providerText = configured.length > 0 ? ` Providers with configuration: ${configured.join(', ')}.` : '';
  return `Detected ${parts.join(', ')}.${providerText}`;
}

const FILE_TECHNOLOGIES: Array<[RegExp, string]> = [
  [/^package\.json$/, 'Node.js'],
  [/^tsconfig\.json$/, 'TypeScript'],
  [/^(pyproject\.toml|requirements\.txt|setup\.py)$/, 'Python'],
  [/^go\.mod$/, 'Go'],
  [/^Cargo\.toml$/, 'Rust'],
  [/^(pom\.xml|build\.gradle(\.kts)?)$/, 'Java/JVM'],
  [/(^|\/)[^/]+\.(csproj|sln)$/, '.NET'],
  [/^Gemfile$/, 'Ruby'],
  [/^composer\.json$/, 'PHP'],
  [/^Dockerfile$/, 'Docker'],
  [/^\.github\/workflows\/[^/]+\.ya?ml$/, 'GitHub Actions'],
];

const NOTABLE_PACKAGES = ['react', 'vue', '@angular/core', 'next', 'express', 'svelte'];

function detectTechnologies(files: readonly string[], pkg: { dependencies?: unknown; devDependencies?: unknown; engines?: unknown } | undefined): string[] {
  const found = new Set<string>();
  for (const file of files) {
    for (const [regex, label] of FILE_TECHNOLOGIES) {
      if (regex.test(file)) {
        found.add(label);
      }
    }
  }
  const deps = { ...(asRecord(pkg?.dependencies)), ...(asRecord(pkg?.devDependencies)) };
  if (!found.has('TypeScript') && 'typescript' in deps) {
    found.add('TypeScript');
  }
  for (const name of NOTABLE_PACKAGES) {
    if (name in deps) {
      found.add(name === '@angular/core' ? 'Angular' : name.charAt(0).toUpperCase() + name.slice(1));
    }
  }
  if ('vscode' in asRecord(pkg?.engines)) {
    found.add('VS Code extension');
  }
  return [...found];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}
