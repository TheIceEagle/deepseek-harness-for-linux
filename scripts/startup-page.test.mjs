import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../web/startup.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

/** Run the startup page with a stand-in document and the given commands. */
async function openPage(commands) {
  const elements = {};
  const timers = [];
  const document = {
    title: '',
    body: { dataset: {} },
    querySelector: id => elements[id] ??= { textContent: '', hidden: true, disabled: false, focus() {}, addEventListener() {} },
  };
  const window = {
    location: { search: '' },
    addEventListener() {},
    __TAURI__: { core: { invoke: async name => commands[name]() } },
  };
  vm.runInNewContext(source, { document, window, URLSearchParams, setTimeout: callback => timers.push(callback) });
  await settle();
  return { document, elements, timers };
}

test('a lost reply while the workspace opens is not shown as an error', async () => {
  const { document, elements, timers } = await openPage({
    start_backend() {},
    open_workspace() { throw 'open_workspace not allowed. Plugin not found'; },
  });
  assert.equal(document.body.dataset.state, 'loading');
  assert.equal(elements['#plugins-off'].disabled, true);

  // The page is still there after the limit, so the workspace did not open.
  timers[0]();
  await settle();
  assert.equal(document.body.dataset.state, 'error');
  assert.equal(elements['#detail'].textContent, 'The workspace took too long to open. Try again.');
  assert.equal(elements['#plugins-off'].disabled, false);
});

test('a failed start is shown at once', async () => {
  const { document, elements } = await openPage({ start_backend() { throw 'The bundled Harness could not start.'; } });
  assert.equal(document.body.dataset.state, 'error');
  assert.equal(elements['#detail'].textContent, 'The bundled Harness could not start.');
});
