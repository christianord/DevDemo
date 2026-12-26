import type { RepositoryScan } from '../core/scanner';

/** In-memory repository used by tests; mirrors the read-only RepositoryScan contract. */
export function memoryScan(files: Record<string, string>, root = '/repo'): RepositoryScan {
  const warnings: string[] = [];
  return {
    root,
    files: Object.keys(files),
    warnings,
    async readText(relativePath: string) {
      const text = files[relativePath];
      if (text === undefined) {
        warnings.push(`Cannot read "${relativePath}"`);
      }
      return text;
    },
  };
}

export const FIXTURE: Record<string, string> = {
  'README.md': '# Demo\n\nA demo repository.\n\n## Purpose\n\nShow how agents are wired.\n',
  'AGENTS.md': '# Rules\n\nKeep changes small.\n',
  'CLAUDE.md': '# Claude\n\nSee @AGENTS.md for the shared rules.\n',
  '.github/copilot-instructions.md': 'Reply in Spanish.\n',
  '.github/instructions/docs.instructions.md': '---\napplyTo: "**/*.md"\n---\nWrite clear docs.\n',
  '.github/agents/planner.agent.md':
    '---\nname: planner\ndescription: Plans work\ntools: ["read", "search", "github/*"]\n---\nFollow `AGENTS.md` and use the `release-notes` skill.\n',
  '.github/agents/reviewer.agent.md': '---\nname: reviewer\ndescription: Reviews changes\ntools: [read]\n---\nUse `.claude/skills/triage` and docs/architecture.md.\n',
  '.claude/agents/helper.md': '---\nname: helper\ndescription: Claude helper\ntools: Read, Grep\n---\nHelps.\n',
  '.github/skills/release-notes/SKILL.md': '---\nname: release-notes\ndescription: Writes release notes\n---\nBody\n',
  '.github/skills/release-notes/scripts/build.sh': 'echo hi',
  '.github/skills/release-notes/template.md': 'tpl',
  '.claude/skills/triage/SKILL.md': '---\nname: triage\ndescription: Triage issues\n---\nBody\n',
  '.vscode/mcp.json': '// comment\n{ "servers": { "github": { "url": "https://user:pw@api.example.com/mcp?token=abc" }, "local": { "command": "npx", "args": ["-y", "server", "--api-key", "sk-supersecretvalue"], "env": { "TOKEN": "xyz" } }, } }',
  '.mcp.json': '{ "mcpServers": { "fs": { "command": "node", "args": ["fs.js"] } } }',
  '.codex/config.toml': '[mcp_servers.docs]\ncommand = "docs-server"\nargs = ["--stdio"]\n',
  '.github/workflows/ci.yml': 'name: CI\non:\n  push:\n    branches: [main]\n  pull_request:\njobs: {}\n',
  '.github/prompts/review.prompt.md': '---\ndescription: Review prompt\nagent: reviewer\n---\nUse `reviewer`.\n',
  'docs/architecture.md': '# Architecture\n\nLayers.\n',
  'scripts/run-agent.sh': 'echo agent',
  'scripts/unrelated.sh': 'echo hi',
};
