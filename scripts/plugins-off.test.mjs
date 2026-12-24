import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../runtime/plugins-off.mjs', import.meta.url));
const homes = [];
after(() => Promise.all(homes.map(home => rm(home, { recursive: true }))));
const shipped = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'];

// Turn plugins off in a fresh profile and report what is left.
async function turnOff({ settings, profile = true } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'harness-plugins-off-'));
  homes.push(home);
  const folder = join(home, 'profiles/web');
  if (profile) {
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'package.json'), JSON.stringify({
      name: 'dsh-profile-web',
      dependencies: { 'dsh-example': '1.0.0' },
      dsh: { profile: { bundles: [...shipped, 'dsh-example', '@deepseek-ai/dsh-experimental-ralph-bundle'] } },
    }));
    if (settings !== undefined) await writeFile(join(folder, 'cordis.patch.yml'), settings);
  }
  execFileSync(process.execPath, [script], { env: { ...process.env, DSH_HOME: home } });
  if (!profile) return { files: await readdir(home) };
  return {
    files: await readdir(folder),
    manifest: JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')),
    readSettings: () => readFile(join(folder, 'cordis.patch.yml'), 'utf8'),
  };
}
const backups = (files, name) => files.filter(file => file.startsWith(`${name}.bak-`)).length;

test('plugins are switched off, stay installed, and settings are kept', async () => {
  const settings = '- id: agent-default-model\n  config:\n    model: deepseek-flash\n';
  const { files, manifest, readSettings } = await turnOff({ settings });
  assert.deepEqual(manifest.dsh.profile.bundles, shipped);
  assert.deepEqual(manifest.dependencies, { 'dsh-example': '1.0.0' });
  assert.equal(await readSettings(), settings);
  assert.equal(backups(files, 'package.json'), 1, 'the previous plugin list can be read again');
  assert.equal(backups(files, 'cordis.patch.yml'), 0);
});

for (const [reason, settings] of [
  ['add a plugin of their own', '- insert:\n    - id: mine\n      name: ./mine.js\n'],
  ['cannot be read', '- id: [broken\n'],
]) {
  test(`settings that ${reason} are moved to a backup`, async () => {
    const { files, manifest } = await turnOff({ settings });
    assert.deepEqual(manifest.dsh.profile.bundles, shipped);
    assert.ok(!files.includes('cordis.patch.yml'));
    assert.equal(backups(files, 'cordis.patch.yml'), 1);
  });
}

test('a profile without settings, and no profile at all, are fine', async () => {
  assert.deepEqual((await turnOff()).manifest.dsh.profile.bundles, shipped);
  assert.deepEqual((await turnOff({ profile: false })).files, []);
});
