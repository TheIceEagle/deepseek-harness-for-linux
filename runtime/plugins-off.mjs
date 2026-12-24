// Switch off every plugin in the workspace profile while Harness is stopped.
// Installed packages stay, so the Plugins page can switch them on again.
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadOverlayPatches, readProfileManifest, sanitizeProfile, writeProfileBundles } from './node_modules/@deepseek-ai/dsh-app-boot/lib/index.js';
import { PROFILE_TEMPLATES } from './node_modules/@deepseek-ai/dsh-official-bundles/lib/index.js';

const profile = join(process.env.DSH_HOME, 'profiles/web');
const manifest = join(profile, 'package.json');
const settings = join(profile, 'cordis.patch.yml');
const { bundles } = PROFILE_TEMPLATES.web;

// Keep the user's settings unless that file is unreadable or adds plugins of
// its own. Upstream's recovery always moves it to a .bak file.
function settingsAreSafe() {
  if (!existsSync(settings)) return true;
  try {
    return !loadOverlayPatches('dsh', settings).some(patch => patch.insert);
  } catch {
    return false;
  }
}

if (existsSync(manifest)) {
  copyFileSync(manifest, `${manifest}.bak-${Date.now()}`);
  if (settingsAreSafe()) writeProfileBundles(profile, readProfileManifest('dsh', profile), bundles);
  else sanitizeProfile('dsh', profile, bundles);
}
