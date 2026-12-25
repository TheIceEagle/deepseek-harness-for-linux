import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { readShellEnvironment } from '../runtime/shell-environment.mjs';

/** Write a stand-in shell that runs `startup` and then the requested command. */
async function shell(context, startup) {
  const folder = await mkdtemp(join(tmpdir(), 'harness-shell-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const path = join(folder, 'shell');
  await writeFile(path, `#!/bin/sh\n${startup}\neval "$2"\n`);
  await chmod(path, 0o700);
  return path;
}

test('reads variables that startup files set, whatever else they print', async context => {
  const path = await shell(context, `echo 'Welcome! A=not-this'; export TOOL='a=b
c' DSH_HOME=/elsewhere`);
  const variables = await readShellEnvironment({ shells: [path] });
  assert.equal(variables.TOOL, 'a=b\nc');
  assert.equal('A' in variables, false);
  for (const name of ['DSH_HOME', 'PWD', 'SHLVL', 'DISABLE_AUTO_UPDATE']) assert.equal(name in variables, false, name);
});

test('does not wait for programs that a startup file leaves running', async context => {
  const path = await shell(context, 'sleep 30 & export TOOL=yes AGENT=$!');
  const { TOOL, AGENT } = await readShellEnvironment({ shells: [path], timeoutMs: 1000 });
  assert.equal(TOOL, 'yes');
  // It must also survive the time limit, like an ssh-agent started this way.
  await delay(1200);
  assert.equal(process.kill(Number(AGENT)), true);
});

test('goes on to the next shell when one hangs, fails or is missing', async context => {
  const [hangs, fails, works] = [await shell(context, 'sleep 60'), await shell(context, 'exit 3'), await shell(context, 'export TOOL=next')];
  assert.equal((await readShellEnvironment({ shells: [hangs, fails, '/nonexistent/shell', works], timeoutMs: 1000 })).TOOL, 'next');
  assert.deepEqual(await readShellEnvironment({ shells: [fails] }), {});
});
