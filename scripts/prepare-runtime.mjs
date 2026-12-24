// Complete runtime/ for packaging: check the installed packages and add the
// official Node build named in .node-version, whichever Node runs this script.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, chmod, copyFile, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = join(root, 'runtime');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));

if (process.platform !== 'linux' || process.arch !== 'x64') {
  throw new Error('This package currently targets Linux x86_64. Prepare a matching Node runtime for other platforms.');
}
const pins = (await readJson(join(runtime, 'package.json'))).dependencies;
const [dsh, pnpm] = await Promise.all(['@deepseek-ai/dsh', 'pnpm'].map(async name => {
  const installed = await readJson(join(runtime, 'node_modules', name, 'package.json')).catch(() => undefined);
  if (installed?.version !== pins[name]) {
    throw new Error(`${name} ${pins[name]} is not installed (found ${installed?.version ?? 'none'}). Run: npm ci --prefix runtime`);
  }
  return installed;
}));
const nodeVersion = (await readFile(join(root, '.node-version'), 'utf8')).trim();
if (!semver.satisfies(nodeVersion, dsh.engines?.node ?? '*')) {
  throw new Error(`.node-version names Node ${nodeVersion}, but DeepSeek Harness ${dsh.version} needs ${dsh.engines.node}.`);
}

const node = join(runtime, 'node');
const license = join(runtime, 'NODE-LICENSE');
if (!(await isPrepared())) await downloadNode();
console.log(`Prepared Node ${nodeVersion}, its license notices, pnpm ${pnpm.version}, and DeepSeek Harness ${dsh.version} for Linux x86_64.`);

async function isPrepared() {
  try {
    await access(license);
    return execFileSync(node, ['--version'], { encoding: 'utf8' }).trim() === `v${nodeVersion}`;
  } catch {
    return false;
  }
}

async function downloadNode() {
  const name = `node-v${nodeVersion}-linux-x64`;
  const release = `https://nodejs.org/dist/v${nodeVersion}`;
  console.log(`Downloading ${name} from nodejs.org.`);
  const [archive, checksums] = await Promise.all([`${name}.tar.gz`, 'SHASUMS256.txt'].map(async file => {
    const response = await fetch(`${release}/${file}`);
    if (!response.ok) throw new Error(`${release}/${file} answered HTTP ${response.status}.`);
    return Buffer.from(await response.arrayBuffer());
  }));
  const digest = createHash('sha256').update(archive).digest('hex');
  if (!checksums.toString().split('\n').includes(`${digest}  ${name}.tar.gz`)) {
    throw new Error(`The downloaded ${name}.tar.gz does not match its published checksum.`);
  }
  const scratch = await mkdtemp(join(tmpdir(), 'harness-node-'));
  try {
    await writeFile(join(scratch, 'node.tar.gz'), archive);
    execFileSync('tar', ['-xzf', 'node.tar.gz', '--strip-components=1', `${name}/bin/node`, `${name}/LICENSE`], { cwd: scratch });
    await copyFile(join(scratch, 'LICENSE'), license);
    // Replace the file instead of writing into it: a running app may still use it.
    await copyFile(join(scratch, 'bin/node'), `${node}.new`);
    await chmod(`${node}.new`, 0o755);
    await rename(`${node}.new`, node);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
