import assert from 'node:assert/strict';
import test from 'node:test';
import { desktopChanges, newestNode, pinRuntime, undecidedScripts } from './update-runtime.mjs';

const manifest = {
  name: 'runtime',
  dependencies: { '@deepseek-ai/dsh': '0.3.0-rc.4', pnpm: '11.29.0', other: '1.0.0' },
  overrides: { fflate: '0.8.4' },
  allowScripts: { '@deepseek-ai/dsh-subprocess-local@0.3.0-rc.4': true, 'koffi@3.1.1': true },
};
const lock = packages => ({ packages });
const script = version => ({ version, hasInstallScript: true });

test('Node stays in its major release and needs a Linux build', () => {
  const release = (version, files = ['linux-x64']) => ({ version, files });
  assert.equal(newestNode([release('v27.1.0'), release('v26.16.0', ['osx-arm64-tar']), release('v26.15.10'), release('v26.15.9')], '26.15.1'), '26.15.10');
  assert.equal(newestNode([release('v26.14.0')], '26.15.1'), '26.15.1', 'never goes back');
});

test('a Harness update moves its own install script but no third-party approval', () => {
  const next = pinRuntime(manifest, { harness: '0.3.0', pnpm: '11.29.1' });
  assert.deepEqual(next.dependencies, { '@deepseek-ai/dsh': '0.3.0', pnpm: '11.29.1', other: '1.0.0' });
  assert.deepEqual(next.allowScripts, { '@deepseek-ai/dsh-subprocess-local@0.3.0': true, 'koffi@3.1.1': true });
  assert.deepEqual(next.overrides, manifest.overrides);
  assert.equal(manifest.dependencies['@deepseek-ai/dsh'], '0.3.0-rc.4', 'the input is unchanged');
});

test('only install scripts that nobody has reviewed are reported', () => {
  const before = lock({ 'node_modules/koffi': script('3.1.1'), 'node_modules/protobufjs': script('7.6.6') });
  const after = lock({
    'node_modules/koffi': script('3.2.0'),
    'node_modules/protobufjs': script('7.6.6'),
    'node_modules/a/node_modules/@scope/b': script('1.0.0'),
    'node_modules/plain': { version: '2.0.0' },
  });
  assert.deepEqual(undecidedScripts(manifest, after, before), ['koffi@3.2.0', '@scope/b@1.0.0']);
  assert.deepEqual(undecidedScripts(manifest, before, before), []);
});

test('desktop changes come from the English notes of the releases in between', () => {
  const release = (version, ...lines) => ({ tag_name: `dsh-v${version}`, body: `<h3 id="cn-v${version}">\n- Linux 桌面端 @someone\n<h3 id="en-v${version}">\n\n${lines.join('\r\n')}\r\n` });
  const releases = [
    release('0.4.0-alpha.1', '- Linux desktop now supports the dsh command. by @someone', '- Fixed Desktop on Windows. by @someone'),
    release('0.3.0-rc.5', '- Fixed Desktop losing its channel, see @scope/name. by @someone, @other', '- Improved the composer. by @someone'),
    release('0.3.0-rc.4', '- Improved the desktop tray. by @someone'),
    { tag_name: 'other-v9.0.0', body: null },
  ];
  assert.deepEqual(desktopChanges(releases, '0.3.0-rc.4', '0.4.0-alpha.1'), [
    '- 0.3.0-rc.5: Fixed Desktop losing its channel, see @\u200bscope/name.',
    '- 0.4.0-alpha.1: Linux desktop now supports the dsh command.',
  ]);
  assert.deepEqual(desktopChanges(releases, '0.3.0-rc.4', '0.3.0-rc.4'), []);
});
