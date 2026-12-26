export type ProviderId = 'copilot' | 'claude' | 'codex';

export const PROVIDER_IDS: readonly ProviderId[] = ['copilot', 'claude', 'codex'];

export const PROVIDER_NAMES: Record<ProviderId, string> = {
  copilot: 'GitHub Copilot',
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
};

export type ItemKind = 'agent' | 'skill' | 'instruction' | 'tool' | 'workflow';

/** Concrete file/config format an inventory item was read from. Drives compatibility rules. */
export type ItemFormat =
  | 'copilot-instructions'
  | 'path-instructions'
  | 'agents-md'
  | 'claude-md'
  | 'claude-rule'
  | 'context-doc'
  | 'copilot-agent'
  | 'claude-agent'
  | 'codex-agent'
  | 'skill-github'
  | 'skill-claude'
  | 'skill-agents'
  | 'mcp-vscode'
  | 'mcp-claude'
  | 'mcp-codex'
  | 'ai-script'
  | 'github-workflow'
  | 'copilot-prompt'
  | 'claude-command';

export type AvailabilityStatus = 'available' | 'partial' | 'not-available' | 'not-verified';

/**
 * How the status was obtained. Items are always "detected" (they exist in the repo);
 * "inferred" comes from known discovery mechanisms; "verified" would require observing
 * the provider actually loading the item, which static analysis never does.
 */
export type CompatibilityBasis = 'inferred' | 'verified' | 'none';

export interface Compatibility {
  status: AvailabilityStatus;
  basis: CompatibilityBasis;
  reasons: string[];
}

export interface ItemReferences {
  skills: string[];
  instructions: string[];
  tools: string[];
  agents: string[];
}

export interface InventoryItem {
  id: string;
  kind: ItemKind;
  format: ItemFormat;
  name: string;
  description?: string;
  /** Workspace-relative POSIX path. */
  path: string;
  /** Tools declared by the item itself (agent frontmatter). */
  declaredTools: string[];
  /** Ids of other inventory items this item references. */
  references: ItemReferences;
  /** Ids of inventory items that reference this item. */
  referencedBy: string[];
  /** Skill resources (files next to SKILL.md). */
  resources: string[];
  /** Subset of resources (or standalone files) that are scripts. */
  scripts: string[];
  /** Summary of the tool/MCP configuration (secrets are never included). */
  config?: string;
  /** Workspace-relative paths imported through `@path` (CLAUDE.md). */
  imports: string[];
  /** Workflow triggers. */
  triggers: string[];
}

export type ProviderGroup = 'supported' | 'other';

export interface ProviderInfo {
  id: string;
  name: string;
  group: ProviderGroup;
  configured: boolean;
  evidence: string[];
}

export interface AboutInfo {
  name: string | null;
  description: string | null;
  purpose: string | null;
  aiImplementation: string | null;
  technologies: string[];
  sources: string[];
}

export type CompatibilityMap = Record<ProviderId, Record<string, Compatibility>>;

export interface EnvironmentSnapshot {
  generatedAt: string;
  root: string;
  about: AboutInfo;
  providers: ProviderInfo[];
  inventory: InventoryItem[];
  compatibility: CompatibilityMap;
  warnings: string[];
}

export function emptyReferences(): ItemReferences {
  return { skills: [], instructions: [], tools: [], agents: [] };
}

export function createItem(
  partial: Pick<InventoryItem, 'id' | 'kind' | 'format' | 'name' | 'path'> & Partial<InventoryItem>,
): InventoryItem {
  return {
    declaredTools: [],
    references: emptyReferences(),
    referencedBy: [],
    resources: [],
    scripts: [],
    imports: [],
    triggers: [],
    ...partial,
  };
}
