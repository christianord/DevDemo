import { COMPATIBILITY_RULES } from './compatibilityRules';
import { Compatibility, CompatibilityMap, InventoryItem, PROVIDER_IDS, PROVIDER_NAMES, ProviderId } from './model';

/** Computes the availability of every inventory item for every supported provider. Never filters items. */
export function analyzeCompatibility(inventory: readonly InventoryItem[]): CompatibilityMap {
  const result = {} as CompatibilityMap;
  for (const provider of PROVIDER_IDS) {
    result[provider] = analyzeProvider(inventory, provider);
  }
  return result;
}

export function analyzeProvider(inventory: readonly InventoryItem[], provider: ProviderId): Record<string, Compatibility> {
  const base: Record<string, Compatibility> = {};
  for (const item of inventory) {
    base[item.id] = baseCompatibility(item, provider, inventory);
  }

  const result: Record<string, Compatibility> = {};
  for (const item of inventory) {
    result[item.id] = item.kind === 'agent' ? applyDependencies(item, base, inventory, provider) : base[item.id];
  }
  return result;
}

function baseCompatibility(item: InventoryItem, provider: ProviderId, inventory: readonly InventoryItem[]): Compatibility {
  const rule = COMPATIBILITY_RULES[item.format]?.[provider];
  if (!rule) {
    return { status: 'not-verified', basis: 'none', reasons: [`No known discovery mechanism is recorded for ${PROVIDER_NAMES[provider]}.`] };
  }

  // AGENTS.md is not native to Claude Code, but CLAUDE.md can import it with @path.
  if (item.format === 'agents-md' && provider === 'claude') {
    const importer = inventory.find((i) => i.format === 'claude-md' && i.imports.includes(item.path));
    if (importer) {
      return { status: 'partial', basis: 'inferred', reasons: [`Imported from ${importer.path}; Claude Code loads it only through that import.`] };
    }
  }

  return { status: rule.status, basis: rule.status === 'not-verified' ? 'none' : 'inferred', reasons: [rule.reason] };
}

/** An agent is only as available as the skills, instructions and tools it depends on. */
function applyDependencies(
  agent: InventoryItem,
  base: Record<string, Compatibility>,
  inventory: readonly InventoryItem[],
  provider: ProviderId,
): Compatibility {
  const own = base[agent.id];
  const reasons = [...own.reasons];
  let status = own.status;
  const byId = new Map(inventory.map((i) => [i.id, i]));
  const dependencies = [...agent.references.skills, ...agent.references.instructions, ...agent.references.tools];

  for (const id of dependencies) {
    const dep = byId.get(id);
    const depStatus = base[id]?.status;
    if (!dep || !depStatus) {
      continue;
    }
    const label = `${dep.kind} "${dep.name}"`;
    if (depStatus === 'not-available' || depStatus === 'partial') {
      reasons.push(`Depends on ${label}, which is ${depStatus === 'partial' ? 'only partially available' : 'not available'} for ${PROVIDER_NAMES[provider]}.`);
      if (status === 'available') {
        status = 'partial';
      }
    } else if (depStatus === 'not-verified') {
      reasons.push(`Depends on ${label}, whose availability is not verified for ${PROVIDER_NAMES[provider]}.`);
    }
  }
  return { status, basis: own.basis, reasons };
}
