import { access, chmod, copyFile, readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = join(root, 'runtime');
await access(join(runtime, 'node_modules/@deepseek-ai/dsh/lib/bin.js')).catch(() => {
  throw new Error('Install the Harness runtime first: npm ci --prefix runtime');
});
const dsh = JSON.parse(await readFile(join(runtime, 'node_modules/@deepseek-ai/dsh/package.json'), 'utf8'));
const requiredNode = dsh.engines?.node;
if (requiredNode) {
  const require = createRequire(join(runtime, 'package.json'));
  if (!require('semver').satisfies(process.versions.node, requiredNode)) {
    throw new Error(`Node ${process.version} does not satisfy DeepSeek Harness ${dsh.version} (engines.node ${requiredNode}). Use a supported Node release, such as 26.15.1.`);
  }
}
if (process.platform !== 'linux' || process.arch !== 'x64') {
  throw new Error('This package currently targets Linux x86_64. Prepare a matching Node runtime for other platforms.');
}
const destination = join(runtime, 'node');
const source = await realpath(process.execPath);
const licenseDestination = join(runtime, 'NODE-LICENSE');
const licenseSource = source === destination ? licenseDestination : join(dirname(source), '..', 'LICENSE');
await access(licenseSource).catch(() => {
  throw new Error('The Node.js LICENSE file is missing. Build with an official Node.js distribution so its license and third-party notices can be bundled.');
});
if (source !== destination) {
  await copyFile(source, destination);
  await copyFile(licenseSource, licenseDestination);
}
await chmod(destination, 0o755);
console.log(`Prepared Node ${process.version}, its license notices, and DeepSeek Harness ${dsh.version} for Linux x86_64.`);
