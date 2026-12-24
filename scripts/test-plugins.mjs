// Install each plugin in plugins/ into an empty profile and open Harness with it,
// using the prepared runtime. Fails when a plugin is refused, does not
// start, or stops Harness.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const node = join(root, 'runtime/node');
const launcher = join(root, 'runtime/launch.mjs');
// Long enough to notice a plugin that fails in a timer after it started.
const SETTLE_MS = 3000;

for (const entry of await readdir(join(root, 'plugins'), { withFileTypes: true })) {
  if (entry.isDirectory()) await testPlugin(join(root, 'plugins', entry.name));
}

// Each plugin gets a profile of its own, so a copy of the starter does not
// collide with the starter's tool.
async function testPlugin(folder) {
  const { name } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  const home = await mkdtemp(join(tmpdir(), 'harness-plugin-'));
  const env = { ...process.env, DSH_HOME: home };
  let child;
  try {
    execFileSync(node, [launcher, 'plugin', '--profile', 'web', 'add', folder], { env, stdio: ['ignore', 'ignore', 'inherit'] });
    child = spawn(node, [launcher, 'web', '--no-open', '--host', '127.0.0.1', '--port', '0'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    const call = await signIn(await readyUrl(child));
    await delay(SETTLE_MS);
    assert.equal(child.exitCode, null, `${name} stopped Harness.`);
    const bundle = (await call('pluginManager/listBundles')).find(item => item.name === name);
    assert.ok(bundle?.enabled && !bundle.error, `${name} was refused: ${JSON.stringify(bundle?.error)}`);
    const rows = (await call('pluginManager/listPlugins')).filter(item => item.moduleName === name || item.moduleName?.startsWith(`${name}/`));
    assert.ok(rows.length > 0 && rows.every(item => item.fiberPhase === 'active'), `${name} did not start.`);
    console.log(`${name} works.`);
  } finally {
    if (child?.exitCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
    await rm(home, { recursive: true, force: true });
  }
}

/** Sign in like the app does and return a function that calls Harness. */
async function signIn(launch) {
  const response = await fetch(launch, { redirect: 'manual' });
  const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  return async method => {
    const answer = await fetch(new URL(`/api/${method}`, launch), {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, origin: launch.origin },
      body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method, payload: { args: {} } }),
    });
    const { result } = await answer.json();
    assert.ok(result.ok, `${method} failed: ${JSON.stringify(result.error)}`);
    return result.value;
  };
}

async function readyUrl(child) {
  const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      const url = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?\S+)/.exec(line)?.[1];
      if (url) return new URL(url);
    }
    throw new Error('Harness stopped before it was ready.');
  } finally {
    clearTimeout(timer);
    child.stdout.resume();
  }
}
