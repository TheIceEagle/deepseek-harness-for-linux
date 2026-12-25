# Runtime dependency overrides

`package.json` pins the Harness runtime; `npm run update:runtime` moves it. The
reasons below were last reviewed for `@deepseek-ai/dsh@0.3.0-rc.4`.
The `overrides` entries keep transitive dependencies on reviewed patched
versions where that upstream release still requests vulnerable or mismatched
versions.

| Override | Why it exists for the pinned Harness release |
| --- | --- |
| `fflate: 0.8.4` | `@deepseek-ai/libreoffice-kit` pins `0.8.2`. [GHSA-px8p-9vwx-vf98](https://github.com/advisories/GHSA-px8p-9vwx-vf98) is fixed in `0.8.3`; [0.8.4](https://github.com/101arrowz/fflate/releases/tag/v0.8.4) adds further unzip hang, DEFLATE-bound, and streaming fixes. |
| `@modelcontextprotocol/client: 2.3.0` | `@deepseek-ai/dsh-mcp-client` pins `2.2.0`. [GHSA-6prh-2h8m-c8cw](https://github.com/advisories/GHSA-6prh-2h8m-c8cw) is patched in `2.3.0`, preventing cross-origin redirects from forwarding custom headers and OAuth request bodies. |
| `@modelcontextprotocol/server: 2.3.0` | `@deepseek-ai/dsh-cua-mcp` pins `2.2.0`, whose server SDK has three advisories fixed in `2.3.0` ([GHSA-jm63-cq47-j5jp](https://github.com/advisories/GHSA-jm63-cq47-j5jp), [GHSA-46jr-4wx8-v453](https://github.com/advisories/GHSA-46jr-4wx8-v453), [GHSA-rvq5-wwqv-78pq](https://github.com/advisories/GHSA-rvq5-wwqv-78pq)). `dsh-cua-mcp` creates one server per process and connects it once over stdio, so the `2.3.0` rule against a second `Server.connect()` and against reusing a stateless HTTP transport does not apply. |
| `@modelcontextprotocol/core: 2.3.0` | `@deepseek-ai/dsh-mcp-client` pins `2.2.0`. Keeping core at the same version as the overridden client and server avoids mixing SDK generations; `dsh-mcp-client`'s OAuth schema imports resolve from this version. |

## Removed overrides

- `undici` is no longer overridden: Harness `0.3.0-rc.4` resolves
  `undici@8.12.4` itself, which is later than the previously pinned `8.12.2`
  and has no open advisory in `npm audit`.
- `zod` is no longer overridden: Harness `0.3.0-rc.4` pins `zod@4.6.6`, which
  already includes the [early array/set/map size checks](https://github.com/colinhacks/zod/pull/6652)
  that the old `4.6.7` pin was documented for (the pull request merged before
  `4.6.6` was released; `4.6.7` differs from `4.6.6` only by version bumps).
  Removing the pin also keeps all Harness packages on the version they were
  tested against.

## Known residual audit findings

`@deepseek-ai/dsh-upstream-skills` depends on `tar` `^7.5.22`. The latest 7.x
release, `7.5.24`, is affected by 22 advisories (21 high, 1 moderate) that are
reported as four vulnerable packages and are fixed only in `tar` 8.x
(`>=8.0.2`). `tar@8` is a new API: upstream-skills imports
`{ t: list }` and uses it as a stream parser (`list({ strict, onReadEntry })`
piped from the archive, reading `entry.on('data')`), while in `tar@8` `list()`
requires `input` or `file`, returns a Promise, and entries expose `body`
instead of stream events. Overriding to `tar@8` therefore breaks upstream skill
archive listing, so `tar` stays at `7.5.24` until the Harness package migrates
to the `tar@8` API. `@deepseek-ai/dsh-upstream-skills` uses this parser only to
list and read selected archive entries into memory; it does not extract archives
to disk. The parser denial-of-service and PAX/name-handling advisories still
apply to that listing path. `npm audit` reports these findings through
`@deepseek-ai/dsh-upstream-skills`, `@deepseek-ai/dsh-base`, and
`@deepseek-ai/dsh`.

The **Runtime audit** workflow does not ignore findings globally. It runs `npm run audit:runtime`,
which permits only the individually reviewed node-tar GHSAs listed in
[`audit-allowlist.json`](audit-allowlist.json) and fails on any other advisory.
The wrapper also warns when an allowlisted advisory disappears or when the
resolved `tar` version differs from the recorded one, so the exception cannot
silently outlive the resolved dependency. Update or remove entries only after
reviewing an upstream Harness change.

## Verification

For each entry, remove it only after the selected upstream Harness release
resolves a compatible patched version without the override. Regenerate the
runtime lockfile from scratch, inspect the resolved dependency tree, run
`npm run audit:runtime` from the repository root, and pass the backend and
native desktop smoke tests. Removing an MCP override also requires checking HTTP MCP/OAuth behavior;
the desktop smoke tests do not make MCP requests.

`npm ci` is run with the pinned Node and npm 12.1.0, which enforces the
`allowScripts` list. Only `@deepseek-ai/dsh-subprocess-local`, `koffi`, and
`node-pty` are approved, matching the release versions resolved by the
lockfile. `protobufjs@7.6.6`'s postinstall only prints a dependency
version-scheme warning, so it remains blocked and the install still succeeds.

A clean audit alone is not a reason to remove a pin: it describes the overridden
dependency tree. The **Runtime updates** workflow proposes Harness and Node
releases, and Dependabot proposes root npm, Cargo, and GitHub Actions updates; no
automatic merging is configured. The update command moves the `allowScripts`
entry of upstream's own package and lists new third-party install scripts, which
stay blocked until a person reviews and adds their exact version.

## Bundled plugin package manager

The desktop runtime also pins pnpm 11, the major release that upstream's own
desktop app bundles. The pinned Harness plugin manager
uses pnpm for installation, removal, and registry inspection. Bundling its
JavaScript distribution beside Node avoids requiring a separate developer-tool
installation and retains the pnpm 11 build-script approval behavior understood
by this Harness release. `npm run update:runtime` also moves pnpm to the newest
release of its pinned major version.

`launch.mjs` supplies the executable through Harness's public packaged-launcher
API. Package operations use the bundled Node executable and pnpm entry point;
only their `PATH` is added to Harness's scrubbed subprocess environment.
`desktop.mjs` starts it for the desktop window. It adds the environment of the
user's terminal and puts the bundled Node last on `PATH`, so the user's own Node is
used where there is one. The desktop session's environment is unchanged. `npm run test:workflow` installs
and removes a plugin with it while the system's own Node and pnpm are broken.
