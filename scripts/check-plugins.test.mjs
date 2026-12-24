import assert from 'node:assert/strict';
import test from 'node:test';
import semver from 'semver';
import { judge, newestCompatible } from './check-plugins.mjs';

const now = Date.parse('2026-12-24T12:00:00Z');
const accepts = plugin => plugin.engines?.dsh === undefined || semver.satisfies('0.3.0', plugin.engines.dsh);
const packument = releases => ({
  versions: Object.fromEntries(releases.map(([version, dsh]) => [version, { version, engines: { dsh } }])),
  time: Object.fromEntries(releases.map(([version, , time]) => [version, time])),
});
const old = '2026-12-01T00:00:00Z';

test('the suggested release accepts Harness, is finished and is at least a day old', () => {
  const releases = packument([
    ['1.2.0', '^0.3.0', old],
    ['1.10.0', '^0.3.0', old],
    ['1.11.0', '^0.4.0', old],
    ['1.12.0', '^0.3.0', '2026-12-24T01:00:00Z'],
    ['2.0.0-beta.1', '^0.3.0', old],
  ]);
  assert.equal(newestCompatible(releases, accepts, now), '1.10.0');
  assert.equal(newestCompatible(packument([['1.0.0', '^0.2.0', old]]), accepts, now), undefined);
});

test('each plugin gets one plain verdict', () => {
  const plugin = (version, dsh) => ({ name: 'dsh-example', version, engines: { dsh } });
  assert.deepEqual(judge(plugin('1.0.0', '^0.3.0'), undefined, accepts), { skipped: false, text: 'dsh-example 1.0.0 works' });
  assert.match(judge({ name: 'dsh-example', version: '1.0.0' }, undefined, accepts).text, /does not say/);
  const refused = plugin('1.0.0', '^0.2.0');
  assert.match(judge(refused, packument([['1.1.0', '^0.3.0', old]]), accepts, now).text, /update it to 1\.1\.0$/);
  for (const unhelpful of [undefined, packument([['0.9.0', '^0.3.0', old]])]) {
    const verdict = judge(refused, unhelpful, accepts, now);
    assert.equal(verdict.skipped, true);
    assert.match(verdict.text, /no release supports/);
  }
});
