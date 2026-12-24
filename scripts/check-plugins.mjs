// See which of your installed plugins work with a Harness release before you
// install an app that bundles it. Harness skips a plugin that refuses it.
//
//   npm run check:plugins [-- <version or npm tag>] [--profile <folder>]
//
// The default is the Harness pinned in runtime/package.json. The command reads
// the installed app's plugins and the npm registry, and changes nothing. It
// exits with 1 when a plugin would be skipped.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import semver from 'semver';

const HARNESS = '@deepseek-ai/dsh';
const root = fileURLToPath(new URL('../', import.meta.url));
// pnpm installs no release that is younger than this.
const MINIMUM_AGE_MS = 24 * 60 * 60 * 1000;

const declares = manifest => manifest.engines?.dsh !== undefined
  || Object.keys(manifest.peerDependencies ?? {}).some(name => name === HARNESS || name.startsWith(`${HARNESS}-`));

/** The newest finished release that accepts this Harness and that pnpm will install. */
export function newestCompatible(packument, accepts, now = Date.now()) {
  const versions = Object.keys(packument.versions).filter(version => !semver.prerelease(version)
    && now - Date.parse(packument.time[version]) >= MINIMUM_AGE_MS
    && accepts(packument.versions[version]));
  return semver.maxSatisfying(versions, '*') ?? undefined;
}

/** Say what happens to one plugin, and whether Harness would skip it. */
export function judge(installed, packument, accepts, now) {
  const label = `${installed.name} ${installed.version}`;
  if (accepts(installed)) {
    return { skipped: false, text: `${label} ${declares(installed) ? 'works' : 'does not say which Harness it needs; it will load'}` };
  }
  const update = packument && newestCompatible(packument, accepts, now);
  if (update && semver.gt(update, installed.version)) return { skipped: true, text: `${label} would be skipped; update it to ${update}` };
  return { skipped: true, text: `${label} would be skipped, and no release supports this Harness yet` };
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}.`);
  return response.json();
}
const registry = path => fetchJson(`https://registry.npmjs.org/${path}`);
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));

async function main() {
  const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { profile: { type: 'string' } } });
  if (positionals.length > 1) throw new Error('Name one Harness version or npm tag.');
  const requested = positionals[0] ?? (await readJson(join(root, 'runtime/package.json'))).dependencies[HARNESS];
  const harness = semver.valid(requested) ?? (await registry(`${HARNESS.replace('/', '%2f')}/${encodeURIComponent(requested)}`))?.version;
  if (!harness) throw new Error(`npm has no Harness release named ${requested}.`);

  const data = process.env.XDG_DATA_HOME || join(homedir(), '.local/share');
  const profile = options.profile ?? join(data, 'local.deepseek.harness-linux/harness/profiles/web');
  const manifest = await readJson(join(profile, 'package.json')).catch(error => {
    if (error.code === 'ENOENT') throw new Error(`No app profile in ${profile}. Open the app once, or name a folder with --profile.`);
    throw error;
  });
  const names = Object.keys(manifest.dependencies ?? {});
  if (names.length === 0) {
    console.log('You have no added plugins.');
    return;
  }

  // The runtime's own rule decides, so this answer matches what the app does.
  const { evaluatePluginCompatibility } = await import(new URL('../runtime/node_modules/@deepseek-ai/dsh-app-boot/lib/index.js', import.meta.url));
  const accepts = plugin => {
    try {
      return evaluatePluginCompatibility(plugin, {}, harness) === undefined;
    } catch {
      return false;
    }
  };
  const verdicts = await Promise.all(names.map(async name => {
    const installed = await readJson(join(profile, 'node_modules', name, 'package.json'));
    // Only a refused plugin needs the registry.
    const packument = accepts(installed) ? undefined : await registry(name.replace('/', '%2f'));
    return judge(installed, packument, accepts);
  }));
  console.log([`Your plugins with Harness ${harness}:`, ...verdicts.map(({ text }) => `- ${text}`)].join('\n'));
  if (verdicts.some(({ skipped }) => skipped)) {
    console.log('\nAfter installing the new app, update skipped plugins on its Plugins page.');
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
