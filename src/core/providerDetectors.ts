import type { ProviderInfo } from './model';

interface DetectorDefinition {
  id: string;
  name: string;
  group: 'supported' | 'other';
  patterns: RegExp[];
}

const DETECTORS: DetectorDefinition[] = [
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    group: 'supported',
    patterns: [
      /^\.github\/copilot-instructions\.md$/,
      /^\.github\/instructions\/.+\.instructions\.md$/,
      /^\.github\/agents\/.+\.md$/,
      /^\.github\/prompts\/.+\.prompt\.md$/,
      /^\.github\/skills\/[^/]+\/SKILL\.md$/,
      /^\.github\/workflows\/copilot-setup-steps\.ya?ml$/,
      /^\.vscode\/mcp\.json$/,
    ],
  },
  {
    id: 'claude',
    name: 'Claude Code',
    group: 'supported',
    patterns: [/^CLAUDE\.md$/, /^\.claude\/.+/, /^\.mcp\.json$/],
  },
  {
    id: 'codex',
    name: 'OpenAI Codex',
    group: 'supported',
    patterns: [/^AGENTS\.md$/, /^\.codex\/.+/, /^\.agents\/skills\/[^/]+\/SKILL\.md$/],
  },
  { id: 'cursor', name: 'Cursor', group: 'other', patterns: [/^\.cursor\/rules\/.+/, /^\.cursorrules$/] },
  { id: 'gemini', name: 'Gemini CLI', group: 'other', patterns: [/^GEMINI\.md$/, /^\.gemini\/.+/] },
  { id: 'windsurf', name: 'Windsurf', group: 'other', patterns: [/^\.windsurf\/.+/, /^\.windsurfrules$/] },
  { id: 'cline', name: 'Cline', group: 'other', patterns: [/^\.clinerules(\/.+)?$/] },
  { id: 'continue', name: 'Continue', group: 'other', patterns: [/^\.continue\/.+/] },
  { id: 'aider', name: 'Aider', group: 'other', patterns: [/^\.aider\.conf\.ya?ml$/, /^\.aiderignore$/] },
];

/** A provider is "configured" when at least one of its known configuration files exists. */
export function detectProviders(files: readonly string[]): ProviderInfo[] {
  return DETECTORS.map((detector) => {
    const evidence = files.filter((file) => detector.patterns.some((pattern) => pattern.test(file)));
    return {
      id: detector.id,
      name: detector.name,
      group: detector.group,
      configured: evidence.length > 0,
      evidence,
    };
  });
}
