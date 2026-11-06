// ECONAGENT F13 - VERSION
// ECONAGENT F10 - sumfra, gule strukturforslag og genkoersel
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '2.6.8';
export const PROGRAM_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const INSTALL_ROOT = path.dirname(PROGRAM_ROOT);
export function installationRoot(root = PROGRAM_ROOT) {
  root = path.resolve(root);
  return path.basename(root).toLowerCase() === 'program' ? path.dirname(root) : root;
}
export function programRoot(root = PROGRAM_ROOT) {
  const install = installationRoot(root);
  return fs.existsSync(path.join(install, 'Program')) ? path.join(install, 'Program') : path.resolve(root);
}
export function agreementNumber(root = PROGRAM_ROOT, explicit) {
  let a = String(explicit ?? process.env.ECONAGENT_AGREEMENT ?? '').trim();
  if (!a) {
    const p = programRoot(root);
    const imp = JSON.parse(fs.readFileSync(path.join(p, 'config', 'import.json'), 'utf8'));
    const settings = JSON.parse(fs.readFileSync(path.join(p, 'config', 'settings.json'), 'utf8'));
    a = String(imp.expectedAgreement ?? settings.expectedAgreement ?? '').trim();
    if (String(settings.expectedAgreement ?? '').trim() !== a) throw new Error('Aftalenummer er forskelligt i settings/import. Vælg aftale i menuen.');
  }
  if (!/^[1-9]\d{0,11}$/.test(a)) throw new Error('Aftalenummer skal være et positivt heltal uden foranstillede nuller.');
  return a;
}
export function agreementPaths(root = PROGRAM_ROOT, explicit) {
  const agreement = agreementNumber(root, explicit);
  const installRoot = installationRoot(root);
  const agreementDir = path.join(installRoot, 'AgentData', agreement);
  const workDir = path.join(agreementDir, 'work');
  return {
    agreement, installRoot, programRoot: programRoot(root), agreementDir,
    inputDir: path.join(agreementDir, 'input'), outputDir: path.join(agreementDir, 'output'), workDir,
    dashboardDir: path.join(workDir, 'dashboard'), diagnosticsDir: path.join(workDir, 'diagnostics'),
    browserDir: path.join(workDir, 'edge-agent-profile'),
    mappingFile: path.join(agreementDir, `MappingKilde-${agreement}.xlsx`),
    historyFile: path.join(agreementDir, `ImportHistorik-${agreement}.json`),
    masterDir: path.join(installRoot, 'EconStamdata')
  };
}
