// Start a plugin from plugins/dsh-starter.
//
//   npm run new:plugin -- <name>
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const plugins = fileURLToPath(new URL('../plugins/', import.meta.url));
const starter = 'dsh-starter';
const [name, ...rest] = process.argv.slice(2);
if (rest.length > 0 || !/^[a-z0-9][a-z0-9._-]*$/.test(name ?? '')) {
  throw new Error('Name the plugin in lowercase, for example: npm run new:plugin -- dsh-my-plugin');
}
const folder = join(plugins, name);
await cp(join(plugins, starter), folder, { recursive: true, errorOnExist: true, force: false });
for (const file of await readdir(folder)) {
  const path = join(folder, file);
  await writeFile(path, (await readFile(path, 'utf8')).replaceAll(starter, name));
}
console.log(`Created plugins/${name}. Edit its index.js, then run: npm run test:plugins`);
