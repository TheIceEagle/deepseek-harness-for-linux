// Audit the bundled Harness runtime. npm audit fails on any advisory; this
// wrapper lets only explicitly reviewed, unfixable upstream advisories pass.
// Everything else still fails, including new advisories for allowed packages.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = join(root, 'runtime');
const allowlist = JSON.parse(readFileSync(join(runtime, 'audit-allowlist.json'), 'utf8'));
const allowed = new Map();
for (const [packageName, entry] of Object.entries(allowlist.packages ?? {})) {
  for (const ghsa of Object.keys(entry.advisories ?? {})) allowed.set(`${packageName}/${ghsa}`, ghsa);
}

const result = spawnSync('npm', ['audit', '--json'], {
  cwd: runtime,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});
// npm exits 1 when it reports vulnerabilities; 0 means a clean tree. Any other
// status or a non-JSON body is an audit failure, not a finding.
if (result.error || (result.status !== 0 && result.status !== 1)) {
  if (result.error) console.error(result.error.message);
  console.error((result.stderr || result.stdout || '').trim().slice(-4000));
  process.exit(1);
}
let report;
try {
  report = JSON.parse(result.stdout);
} catch {
  console.error('npm audit did not return JSON.');
  console.error((result.stderr || result.stdout || '').trim().slice(-4000));
  process.exit(1);
}

const known = [];
const unknown = [];
const lockfile = JSON.parse(readFileSync(join(runtime, 'package-lock.json'), 'utf8'));
for (const [packageName, vulnerability] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vulnerability.via ?? []) {
    if (typeof via !== 'object' || !via.url) continue;
    const ghsa = via.url.split('/').filter(Boolean).at(-1);
    if (!/^GHSA-[a-z0-9-]+$/i.test(ghsa)) {
      unknown.push({ packageName, ghsa: ghsa ?? 'unknown', severity: via.severity, title: via.title });
    } else if (allowed.has(`${packageName}/${ghsa}`)) {
      known.push({ packageName, ghsa, severity: via.severity, title: via.title });
    } else {
      unknown.push({ packageName, ghsa, severity: via.severity, title: via.title, url: via.url });
    }
  }
}
const totals = report.metadata?.vulnerabilities ?? {};
const total = totals.total ?? 0;

if (total > 0 && known.length === 0 && unknown.length === 0) {
  console.error('npm audit reported vulnerabilities without advisory details; refusing to pass.');
  process.exit(1);
}
if (unknown.length > 0) {
  console.error(`npm audit found ${unknown.length} advisory finding(s) not allowed by runtime/audit-allowlist.json:`);
  for (const finding of unknown) {
    console.error(`  ${finding.packageName}  ${finding.severity ?? 'unknown'}  ${finding.ghsa}  ${finding.title ?? ''}`);
  }
  process.exit(1);
}

for (const [packageName, entry] of Object.entries(allowlist.packages ?? {})) {
  for (const [ghsa, severity] of Object.entries(entry.advisories ?? {})) {
    if (!known.some((finding) => finding.packageName === packageName && finding.ghsa === ghsa)) {
      console.warn(`warning: allowlisted ${packageName} ${ghsa} (${severity}) is no longer reported; consider removing it.`);
    }
  }
  const installed = lockfile.packages?.[`node_modules/${packageName}`]?.version;
  if (installed && entry.resolved && installed !== entry.resolved) {
    console.warn(`warning: allowlist records ${packageName}@${entry.resolved}, but the lockfile resolves ${installed}; review the allowlist.`);
  }
}
const reviewBy = allowlist.reviewBy ? new Date(`${allowlist.reviewBy}T23:59:59Z`) : undefined;
if (reviewBy && Number.isFinite(reviewBy.getTime()) && Date.now() > reviewBy.getTime()) {
  console.warn(`warning: the runtime audit allowlist review date ${allowlist.reviewBy} has passed; review runtime/audit-allowlist.json.`);
}

const vulnerablePackages = Object.keys(report.vulnerabilities ?? {}).length;
console.log(
  `Runtime audit: ${vulnerablePackages} vulnerable package(s), ${known.length} advisory finding(s), all explicitly allowlisted for ${[...new Set(known.map((finding) => finding.packageName))].join(', ')}.`
);
console.log(`Allowlist reason: ${allowlist.reason ?? 'not recorded'}`);
console.log('No unallowlisted advisories.');
