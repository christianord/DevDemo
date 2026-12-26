import { detectAbout } from './aboutDetector';
import { analyzeCompatibility } from './compatibility';
import { analyzeEnvironment } from './environmentAnalyzer';
import type { EnvironmentSnapshot } from './model';
import { detectProviders } from './providerDetectors';
import { RepositoryScan, scanRepository } from './scanner';

/** Read-only analysis of a workspace folder. Independent of VS Code and of the UI. */
export async function analyzeRepository(root: string): Promise<EnvironmentSnapshot> {
  return analyzeScan(await scanRepository(root));
}

export async function analyzeScan(scan: RepositoryScan): Promise<EnvironmentSnapshot> {
  const inventory = await analyzeEnvironment(scan);
  const providers = detectProviders(scan.files);
  const about = await detectAbout(scan, inventory, providers);
  return {
    generatedAt: new Date().toISOString(),
    root: scan.root,
    about,
    providers,
    inventory,
    compatibility: analyzeCompatibility(inventory),
    warnings: [...scan.warnings],
  };
}
