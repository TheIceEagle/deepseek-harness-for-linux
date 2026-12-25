// Move the bundled DeepSeek Harness, Node and pnpm to newer releases.
//
//   npm run update:runtime [-- <version or npm tag>] [--if-newer] [--pins-only]
//
// The default tag is `latest`. The command changes every pinned version and
// resolves the runtime lockfile again, then installs and checks the result.
// Node and pnpm stay in their pinned major release.
//   --if-newer   change nothing when Harness and Node are already current
//   --pins-only  only edit the files; run no third-party code
// A Markdown summary goes to stdout and progress goes to stderr.
import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import semver from 'semver';

const HARNESS = '@deepseek-ai/dsh';
const root = fileURLToPath(new URL('../', import.meta.url));

/** The newest Linux build in the pinned Node major release. */
export function newestNode(releases, pinned) {
  const versions = releases
    .filter(release => release.files.includes('linux-x64'))
    .map(release => semver.clean(release.version))
    .filter(version => semver.major(version) === semver.major(pinned) && !semver.prerelease(version));
  return semver.maxSatisfying([...versions, pinned], '*');
}

/**
 * Point runtime/package.json at one Harness and one pnpm release. Install
 * scripts of upstream's own packages follow the Harness release. Third-party approvals name an
 * exact reviewed version, so they never move by themselves.
 */
export function pinRuntime(manifest, { harness, pnpm }) {
  const previous = manifest.dependencies[HARNESS];
  const allowScripts = Object.fromEntries(Object.entries(manifest.allowScripts).map(([name, allowed]) => [
    name.startsWith('@deepseek-ai/') && name.endsWith(`@${previous}`) ? name.slice(0, -previous.length) + harness : name,
    allowed,
  ]));
  return { ...manifest, dependencies: { ...manifest.dependencies, [HARNESS]: harness, pnpm }, allowScripts };
}

/** Install scripts that the new lockfile contains and the manifest does not decide. */
export function undecidedScripts(manifest, lockfile, previousLockfile) {
  const scripts = lock => Object.entries(lock.packages)
    .filter(([, entry]) => entry.hasInstallScript)
    .map(([path, entry]) => `${path.split('node_modules/').at(-1)}@${entry.version}`);
  const known = new Set([...scripts(previousLockfile), ...Object.keys(manifest.allowScripts)]);
  const undecided = scripts(lockfile).filter(name => !known.has(name));
  return [...new Set(undecided)];
}

/**
 * Desktop changes that upstream names in its English notes for the releases
 * after `from`, up to `to`. The bundled Harness doesn't contain the official
 * desktop app, so this app has to follow these by itself.
 */
export function desktopChanges(releases, from, to) {
  return releases
    .map(({ tag_name: tag, body }) => ({ version: semver.valid(tag.replace(/^dsh-/, '')), body: body ?? '' }))
    .filter(({ version }) => version && semver.gt(version, from) && semver.lte(version, to))
    .sort((a, b) => semver.compare(a.version, b.version))
    .flatMap(({ version, body }) => body.slice(Math.max(0, body.indexOf('id="en-'))).split(/\r?\n/)
      .filter(line => /^[-*] /.test(line) && /\b(desktop|linux)\b/i.test(line) && (/linux/i.test(line) || !/macOS|Windows|Cmd\+/.test(line)))
      // Without the authors, because GitHub notifies everyone who is mentioned.
      .map(line => `- ${version}: ${line.slice(2).replace(/ by @.*$/, '').replaceAll('@', '@\u200b').trim()}`));
}

async function readDesktopChanges(from, to) {
  try {
    const authorization = process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {};
    const changes = desktopChanges(await fetchJson('https://api.github.com/repos/deepseek-ai/deepseek-harness/releases?per_page=100', authorization), from, to);
    return changes.length > 0
      ? ['Upstream names these desktop changes. Check whether this app needs the same:', '', ...changes]
      : ['Upstream names no desktop changes for Linux.'];
  } catch (error) {
    return [`Upstream's desktop changes could not be read: ${error.message}`];
  }
}

async function fetchJson(url, headers = {}) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}.`);
  return response.json();
}

/** Resolve the lockfile without the old one or node_modules, so transitive fixes are picked up. */
async function resolveLockfile(manifest) {
  const scratch = await mkdtemp(join(tmpdir(), 'harness-runtime-lock-'));
  try {
    await writeFile(join(scratch, 'package.json'), manifest);
    run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], scratch);
    return await readFile(join(scratch, 'package-lock.json'), 'utf8');
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function run(command, args, cwd = root) {
  console.error(`> ${command} ${args.join(' ')}`);
  // Keep stdout for the summary.
  execFileSync(command, args, { cwd, stdio: ['ignore', 2, 2] });
}

async function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'if-newer': { type: 'boolean' }, 'pins-only': { type: 'boolean' } },
  });
  if (positionals.length > 1) throw new Error('Name one Harness version or npm tag.');
  const requested = positionals[0] ?? 'latest';
  const paths = {
    manifest: join(root, 'runtime/package.json'),
    lockfile: join(root, 'runtime/package-lock.json'),
    node: join(root, '.node-version'),
    host: join(root, 'native/compat/runtime.mjs'),
  };
  const [manifestText, lockfileText, nodeText, hostText] = await Promise.all(Object.values(paths).map(path => readFile(path, 'utf8')));
  const manifest = JSON.parse(manifestText);
  const current = { harness: manifest.dependencies[HARNESS], node: nodeText.trim(), pnpm: manifest.dependencies.pnpm };

  const [release, nodeReleases, pnpmRelease] = await Promise.all([
    fetchJson(`https://registry.npmjs.org/${HARNESS.replace('/', '%2f')}/${encodeURIComponent(requested)}`),
    fetchJson('https://nodejs.org/dist/index.json'),
    fetchJson(`https://registry.npmjs.org/pnpm/latest-${semver.major(current.pnpm)}`),
  ]);
  if (!semver.valid(release.version) || !semver.valid(pnpmRelease.version)) throw new Error('The npm registry returned no usable version.');
  // A tag can lag behind the pin. Only an exact version may go back.
  const older = semver.lt(release.version, current.harness) && !semver.valid(requested);
  const next = {
    harness: older ? current.harness : release.version,
    node: newestNode(nodeReleases, current.node),
    pnpm: semver.gt(pnpmRelease.version, current.pnpm) ? pnpmRelease.version : current.pnpm,
  };
  if (options['if-newer'] && (older || (next.harness === current.harness && next.node === current.node))) {
    console.error(`Nothing newer: ${requested} is ${release.version}, pinned are Harness ${current.harness} and Node ${current.node}.`);
    return;
  }
  if (!older && !semver.satisfies(next.node, release.engines?.node ?? '*')) {
    throw new Error(`Harness ${next.harness} needs Node ${release.engines.node}, but Node ${next.node} is the newest ${semver.major(next.node)}.x. Name a newer major release in .node-version first.`);
  }

  const pinnedHost = `TESTED_RUNTIME = '${current.harness}'`;
  if (hostText.split(pinnedHost).length !== 2) throw new Error(`native/compat/runtime.mjs does not contain ${pinnedHost}.`);
  const nextManifest = pinRuntime(manifest, next);
  const nextManifestText = `${JSON.stringify(nextManifest, null, 2)}\n`;
  const nextLockfileText = await resolveLockfile(nextManifestText);
  await Promise.all([
    writeFile(paths.manifest, nextManifestText),
    writeFile(paths.lockfile, nextLockfileText),
    writeFile(paths.node, `${next.node}\n`),
    writeFile(paths.host, hostText.replace(pinnedHost, `TESTED_RUNTIME = '${next.harness}'`)),
  ]);

  const desktop = current.harness === next.harness ? [] : await readDesktopChanges(current.harness, next.harness);
  console.log(summarize(current, next, desktop, undecidedScripts(nextManifest, JSON.parse(nextLockfileText), JSON.parse(lockfileText))));
  if (options['pins-only']) return;
  run('npm', ['ci', '--prefix', 'runtime', '--no-audit', '--no-fund']);
  run('npm', ['run', 'prepare:runtime']);
  run('npm', ['run', 'check:runtime']);
  console.error('\nTo see which of your installed plugins this release would skip, run: npm run check:plugins');
}

function summarize(current, next, desktop, scripts) {
  const change = (name, from, to) => from === to ? `- ${name} stays at ${to}.` : `- ${name} moves from ${from} to ${to}.`;
  const lines = [change('DeepSeek Harness', current.harness, next.harness), change('Node', current.node, next.node), change('pnpm', current.pnpm, next.pnpm)];
  if (current.harness !== next.harness) {
    lines.push('', `Upstream notes: https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v${next.harness}`, '', ...desktop);
  }
  if (semver.major(current.harness) !== semver.major(next.harness) || semver.minor(current.harness) !== semver.minor(next.harness)) {
    lines.push('', 'This is a new minor release. Read the upstream upgrade guide. Installed native apps need this update before they can use the new runtime for JavaScript plugins.');
  }
  if (scripts.length > 0) {
    lines.push('', 'These install scripts are new and stay blocked. Review each one, then add it to `allowScripts` in `runtime/package.json` if the runtime needs it:', ...scripts.map(name => `- \`${name}\``));
  }
  return lines.join('\n');
}

if (import.meta.main) await main();
