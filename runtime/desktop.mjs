// Start Harness for the desktop window: with the environment of the user's
// terminal, and with the plugin that tells the window about running work.
import { writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readShellEnvironment } from './shell-environment.mjs';

const runtime = fileURLToPath(new URL('.', import.meta.url));
Object.assign(process.env, await readShellEnvironment());
// The user's own Node comes first. The bundled one is there for users without.
process.env.PATH = [process.env.PATH, runtime].filter(Boolean).join(delimiter);

// A patch needs the plugin's absolute path, which depends on the installation.
const patch = join(process.env.DSH_HOME, 'linux-desktop.patch.yml');
writeFileSync(patch, `${JSON.stringify([{ insert: [{ id: 'linux-desktop', name: join(runtime, 'desktop-plugin.mjs') }] }])}\n`);
const [profile, ...options] = process.argv.splice(2);
process.argv.push(profile, '--patch', patch, ...options);
await import('./launch.mjs');
