import type { AvailabilityStatus, ItemFormat, ProviderId } from './model';

export interface CompatibilityRule {
  status: AvailabilityStatus;
  reason: string;
}

type RuleSet = Partial<Record<ProviderId, CompatibilityRule>>;

const available = (reason: string): CompatibilityRule => ({ status: 'available', reason });
const partial = (reason: string): CompatibilityRule => ({ status: 'partial', reason });
const unavailable = (reason: string): CompatibilityRule => ({ status: 'not-available', reason });
const unverified = (reason: string): CompatibilityRule => ({ status: 'not-verified', reason });

const CONTEXT_DOC_NOTE = 'Documents are not loaded automatically; they only reach the model when an instruction or agent references them.';
const SCRIPT_NOTE = 'Scripts are not discovered by providers; they only run if a tool, skill or agent invokes them.';
const WORKFLOW_NOTE = 'GitHub Actions workflows are executed by GitHub, not discovered by AI providers.';

/**
 * Known discovery mechanisms, per format and provider. Anything missing here is reported
 * as "not-verified". These rules express what each provider is documented to look for;
 * they never prove that a provider loaded a file.
 */
export const COMPATIBILITY_RULES: Record<ItemFormat, RuleSet> = {
  'copilot-instructions': {
    copilot: available('Repository-wide instructions file read by GitHub Copilot.'),
    claude: unavailable('Claude Code reads CLAUDE.md, not .github/copilot-instructions.md.'),
    codex: unavailable('Codex reads AGENTS.md, not .github/copilot-instructions.md.'),
  },
  'path-instructions': {
    copilot: available('Path-specific instructions (.instructions.md with applyTo) are read by GitHub Copilot.'),
    claude: unavailable('Claude Code has no mechanism for .instructions.md files.'),
    codex: unavailable('Codex has no mechanism for .instructions.md files.'),
  },
  'agents-md': {
    copilot: available('GitHub Copilot reads AGENTS.md as agent instructions.'),
    claude: unavailable('Claude Code reads CLAUDE.md; AGENTS.md is only used if CLAUDE.md imports it.'),
    codex: available('Codex reads AGENTS.md natively.'),
  },
  'claude-md': {
    claude: available('CLAUDE.md is the Claude Code memory/instructions file.'),
    copilot: unverified('Some Copilot clients may read CLAUDE.md; no repository-level guarantee was found.'),
    codex: unavailable('Codex reads AGENTS.md, not CLAUDE.md.'),
  },
  'claude-rule': {
    claude: available('.claude/rules is read by Claude Code.'),
    copilot: unverified('No documented Copilot mechanism for .claude/rules was verified.'),
    codex: unavailable('Codex has no mechanism for .claude/rules.'),
  },
  'context-doc': {
    copilot: unverified(CONTEXT_DOC_NOTE),
    claude: unverified(CONTEXT_DOC_NOTE),
    codex: unverified(CONTEXT_DOC_NOTE),
  },
  'copilot-agent': {
    copilot: available('Custom agents in .github/agents are read by GitHub Copilot.'),
    claude: unavailable('Claude Code discovers subagents in .claude/agents.'),
    codex: unavailable('Codex discovers agents in .codex/agents.'),
  },
  'claude-agent': {
    claude: available('Subagents in .claude/agents are read by Claude Code.'),
    copilot: partial('GitHub Copilot can read Claude-format agents, but frontmatter and tool names differ.'),
    codex: unavailable('Codex discovers agents in .codex/agents.'),
  },
  'codex-agent': {
    codex: available('Agents in .codex/agents are read by Codex.'),
    copilot: unavailable('GitHub Copilot does not read .codex/agents.'),
    claude: unavailable('Claude Code does not read .codex/agents.'),
  },
  'skill-github': {
    copilot: available('Skills in .github/skills are discovered by GitHub Copilot.'),
    claude: unavailable('Claude Code discovers skills in .claude/skills.'),
    codex: unavailable('Codex discovers skills in .agents/skills.'),
  },
  'skill-claude': {
    claude: available('Skills in .claude/skills are discovered by Claude Code.'),
    copilot: available('GitHub Copilot also discovers skills in .claude/skills.'),
    codex: unavailable('Codex discovers skills in .agents/skills.'),
  },
  'skill-agents': {
    codex: available('Skills in .agents/skills are discovered by Codex.'),
    copilot: available('GitHub Copilot also discovers skills in .agents/skills.'),
    claude: unavailable('Claude Code discovers skills in .claude/skills.'),
  },
  'mcp-vscode': {
    copilot: available('.vscode/mcp.json configures MCP servers for GitHub Copilot in VS Code.'),
    claude: unavailable('Claude Code reads MCP servers from .mcp.json.'),
    codex: unavailable('Codex reads MCP servers from .codex/config.toml.'),
  },
  'mcp-claude': {
    claude: available('.mcp.json configures project MCP servers for Claude Code.'),
    copilot: unverified('GitHub Copilot may not read .mcp.json; no verified mechanism was found.'),
    codex: unavailable('Codex reads MCP servers from .codex/config.toml.'),
  },
  'mcp-codex': {
    codex: available('.codex/config.toml configures MCP servers for Codex.'),
    copilot: unavailable('GitHub Copilot does not read .codex/config.toml.'),
    claude: unavailable('Claude Code does not read .codex/config.toml.'),
  },
  'ai-script': {
    copilot: unverified(SCRIPT_NOTE),
    claude: unverified(SCRIPT_NOTE),
    codex: unverified(SCRIPT_NOTE),
  },
  'github-workflow': {
    copilot: unverified(WORKFLOW_NOTE),
    claude: unverified(WORKFLOW_NOTE),
    codex: unverified(WORKFLOW_NOTE),
  },
  'copilot-prompt': {
    copilot: available('Prompt files in .github/prompts are read by GitHub Copilot.'),
    claude: unavailable('Claude Code uses .claude/commands for reusable prompts.'),
    codex: unavailable('Codex has no mechanism for .prompt.md files.'),
  },
  'claude-command': {
    claude: available('Slash commands in .claude/commands are read by Claude Code.'),
    copilot: unverified('No documented Copilot mechanism for .claude/commands was verified.'),
    codex: unavailable('Codex has no mechanism for .claude/commands.'),
  },
};
