# DeepSeek Harness for Linux

**Unofficial community project. Not affiliated with or endorsed by DeepSeek.**

An Ubuntu desktop shell for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), using Rust and Tauri. It starts the original Harness Web backend and displays its original interface in a desktop window. The agent, models, tools, settings, and conversation UI stay upstream.

A separate [native Rust client preview](native/README.md) is being developed in
`native/`: GTK4 interface, Rust streaming backend, private conversation storage,
WASM extensions, and local MCP tool connections. Normal chat and WASM commands
run without Node or a WebView. An optional Node/Cordis host supports existing
server-side JavaScript tool plugins. Native conversations and the agent loop
remain separate from upstream Harness; React panels and upstream agent hooks
are not native plugin interfaces. See the [tool setup guide](native/docs/TOOLS.md).

The desktop package bundles one pinned `@deepseek-ai/dsh` release, named in [runtime/package.json](runtime/package.json), and one Node.js release, named in [.node-version](.node-version). This project is independent of DeepSeek's official desktop distribution. Some transitive dependencies are overridden to reviewed patched versions.

The desktop shell is [MIT licensed](LICENSE). See
[third-party notices](THIRD_PARTY_NOTICES.md) for upstream attribution.
The [override notes](runtime/DEPENDENCIES.md) explain the dependency pins and when
they can be removed.

## Install

Verified `.deb` packages and `SHA256SUMS` are published through
[GitHub Releases](https://github.com/TheIceEagle/deepseek-harness-for-linux/releases)
after the tagged build and installed-package checks pass.

Download the installer and its checksum file into the same folder, verify the
download, then install it. Use the version of the release you downloaded:

```sh
sha256sum --check SHA256SUMS
sudo apt install ./deepseek-harness-for-linux_VERSION_amd64.deb
```

Open **DeepSeek Harness for Linux** from the applications menu. Installed packages
include Node, pnpm, and the upstream runtime; no separate Node or pnpm installation is needed.
Updates use a newly downloaded package; the app does not update itself.

## Build

Target: **updated Ubuntu 24.04 LTS and 26.04, Linux x86_64**. CI builds the
installer on 24.04 and checks the same package on both versions, avoiding a
dependency on the newer distribution's build libraries.

The tested build toolchain is **npm 12.1.0, Rust 1.93.1** with the `rustfmt` and
`clippy` components, and the Node.js release in [.node-version](.node-version).
Build preparation downloads that official Node build from nodejs.org, checks its
published checksum, and bundles it with its license notices, so another Node 26
release on your computer can run the build. Install Rust using
[rustup](https://rustup.rs/); Ubuntu 24.04's default Rust packages are older than
this toolchain. Node 26 ships npm 11; install npm 12.1.0
(`npm install --global npm@12.1.0`) so the runtime's native install-script
allowlist is enforced.

Install the Ubuntu build libraries:

```sh
sudo apt install build-essential pkg-config \
  libwebkit2gtk-4.1-dev libssl-dev libxdo-dev \
  libayatana-appindicator3-dev librsvg2-dev curl wget file
```

See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for other distributions.

Both supported Ubuntu versions provide WebKitGTK's **4.1 API**. Current validation
uses WebKitGTK **2.52.6**; older WebKit versions are untested. Native GUI checks run
under Xvfb with a fresh profile and no model request. They do not establish GPU
or Wayland compatibility for every desktop environment.

The table records the last completed CI verification, which used the previous
0.2.1-rc.5 runtime. The 0.2.0 runtime checks in [Validation](#validation) were
run locally on Ubuntu 26.04.1; CI runs the rebuilt package on both versions.

| OS | Recorded verification (0.2.1-rc.5 CI) |
| --- | --- |
| Ubuntu 24.04.5 LTS x86_64 | Clean source build, 12 Rust tests, backend and all native recovery/tray checks; isolated Docker/Xvfb environment |
| Ubuntu 26.04.1 x86_64 | Local source build, 12 Rust tests, backend and all native recovery/tray checks; Xvfb environment |

CI also installs the same 24.04-built `.deb` on both systems and repeats the
native recovery checks. Each job records its tool and WebKit versions in its
summary and retains its reports. No profile data migrations are required.

Get the source and enter the project directory:

```sh
git clone https://github.com/TheIceEagle/deepseek-harness-for-linux.git
cd deepseek-harness-for-linux
```

If using rustup, select the tested toolchain inside the project directory:

```sh
rustup toolchain install 1.93.1 --component rustfmt --component clippy
rustup override set 1.93.1
```

Install the dependencies and start the development app:

```sh
npm ci
npm ci --prefix runtime
npm run dev
```

To create the Ubuntu installer:

```sh
npm run build
```

The `.deb` is written under `src-tauri/target/release/bundle/deb/`; the 0.2.0 installer is approximately **280 MiB**. The package includes Node, pnpm and the installed Harness dependencies, so an installed application needs no separate Node or pnpm.

Install the generated package with Ubuntu's package installer, then open **DeepSeek Harness for Linux** from the applications menu.

The renamed package replaces the earlier **Harness for Linux** installation. Its
application identifier and saved-profile location remain the same.

## Update the bundled runtime

One command moves Harness to the release behind upstream's `latest` npm tag and
Node and pnpm to the newest build of their pinned major releases:

```sh
npm run update:runtime
```

It changes every pinned version, resolves the runtime lockfile again, installs
the result, and runs the dependency audit, the backend check and the plugin
checks. Add `-- next`, `-- alpha` or an exact version to try another
release, or `-- --if-newer` to change nothing when both are current. New
third-party install scripts stay blocked until you review them and add them to
`allowScripts` in `runtime/package.json`.

Harness skips an installed plugin that does not accept its version. Before you
install a new build, see which of your plugins that affects:

```sh
npm run check:plugins
```

It reads the plugins of the app installed on this computer, names the release to
update to, and changes nothing. Add `-- next`, `-- alpha` or an exact version to
ask about another Harness release. After installing the build, update the skipped
plugins on the app's **Plugins** page.

The summary also lists the desktop changes that upstream names in its release notes
for Linux. Check whether this app needs the same, because the official desktop app
is not part of the bundled Harness.

The **Runtime updates** workflow runs the update command every day. It opens a pull
request for a new `latest` release and starts its checks; nothing merges by
itself. It also tries the `next` and `alpha` releases, so a failed run warns you
before such a change reaches `latest`. Opening pull requests needs **Settings →
Actions → General → Allow GitHub Actions to create and approve pull requests**.

The **Runtime audit** workflow checks the runtime for advisories every day, for
every runtime change, and before a release. It does not block other changes.

## Publish a release

From an up-to-date `main` with no uncommitted changes:

```sh
npm version patch
git push --follow-tags
```

`npm version` changes the app version, commits it and creates the matching tag.
The tag builds the installer, repeats all checks on both Ubuntu versions, and
publishes the tested file with its checksum.

## Using the app

The launcher starts Harness on a dynamically assigned loopback port and waits for its authenticated startup URL before opening the workspace. The service is bound to `127.0.0.1`.

Enter your API key in the **original Harness interface**, under **Settings → Models**, when prompted. Do not paste it into this development chat. Model access and usage charges follow your provider account.

### DeepSeek models

Model selection stays in the original Harness interface under **Settings → Models**; the Rust shell does not keep its own model list. The bundled runtime knows `deepseek-flash`, the default, and `deepseek-v4-pro`. DeepSeek serves its newest snapshot under each ID, so such an update needs no change here.

A model with a **new ID** can need a newer runtime. Harness reads DeepSeek's model list, but hides a listed model it does not know, and refuses one that asks for a newer Harness version. When a new model is missing, [update the bundled runtime](#update-the-bundled-runtime) first.

### Plugins

Install and remove plugins through the original Harness **Plugins** page. The
desktop launcher supplies its bundled Node and pnpm to the upstream plugin
manager. Plugins fetched from Git or requiring native compilation can still
need Git or build tools installed separately. Harness's existing plugin and
dependency-script approval rules remain in effect.

To write your own plugin, start from the tested example in
[plugins](plugins/README.md).

If the workspace keeps stopping, choose **Restart with plugins off** on the
recovery page. It switches off every plugin and keeps your chats, sign-in and
installed packages; switch plugins on again on the **Plugins** page. Your settings
stay too, unless that file is unreadable or adds plugins itself. Then it is moved
to a `.bak` file in `~/.local/share/local.deepseek.harness-linux/harness/profiles/web/`,
beside a copy of the previous plugin list.

Closing the window hides the application and keeps its backend running. Reopen it from the tray; choose **Quit DeepSeek Harness** to stop the backend and exit. The app asks first when a task is still running or a reminder is set.

The tray's read-only status shows **Workspace running** or **Workspace stopped**.

Once a day the app asks GitHub for the newest release. When there is one, you get
one notification, and the tray offers **Download version …**. Both open the
release page; the app never installs an update by itself. The request contains no
information about you or your workspace.

### Terminal tools

Harness gets the environment of your terminal, including what `~/.bashrc`,
`~/.zshrc` or your login files add. So the tools and the Node version that you use
in a terminal also work in your chats. Restart the app after you change those
files. Without a Node of your own, the bundled one is used.
Running refers to the local service; it can be idle. If it stops unexpectedly,
open the app again or use **Try again** on the recovery screen.

Reopening a healthy workspace preserves its current page and unsent draft. If the view is blank or stuck loading, the shell reopens it using the backend's private launch address without stopping a healthy backend. If the backend has stopped, reopening retries startup. The tray's **Reload workspace** action provides a manual way to reload the view; it may discard an unsent draft. An interface that cannot finish startup within 45 seconds returns to the app's retry screen.

On first use, upstream Harness creates `<Documents>/deepseek-harness/default-workspace/`. On Ubuntu, `xdg-user-dir DOCUMENTS` selects the Documents directory; the application's working directory does not control this location. If the Documents directory is unavailable, use **Choose workspace** to select a folder.

Harness uses a separate profile beneath Tauri's application data directory:

```text
$XDG_DATA_HOME/local.deepseek.harness-linux/harness/
```

With the usual Ubuntu defaults, this is `~/.local/share/local.deepseek.harness-linux/harness/`. Settings, credentials, and sessions live there, separate from a normal `~/.dsh` installation.

## Performance and compatibility

Tauri uses the system WebKitGTK engine instead of shipping Electron's Chromium runtime. A smaller desktop shell and lower shell memory use are expected, but no percentage improvement has been measured. Node and the Harness backend still run; the package retains their dependencies.

Cloud model generation is unchanged. A Rust window does not make DeepSeek's servers generate answers faster. Startup time, memory use, and interface responsiveness need measurements on the same workload before making comparisons.

| Measurement | Recorded result (0.1.0) |
| --- | --- |
| Isolated backend startup to readiness | 1,026 ms |
| Isolated backend graceful shutdown | 72 ms |
| Installed desktop visible interface | 4,831 ms |
| Installed desktop idle memory (PSS, seven processes) | 611 MiB |
| Normal Ubuntu desktop document load | 4,952 ms |
| Normal desktop current total memory (PSS, seven processes) | 809 MiB |
| Comparison with Electron | Not measured |

The backend timings are one smoke-test run. Desktop measurements use the installed
release on Ubuntu 26.04 under Xvfb, with a fresh profile and no API request. The
desktop figure includes Node and WebKit; it is not the memory of the Rust shell
alone. Xvfb rendering and first-use setup affect these results. These are absolute
measurements, not evidence of an improvement over Electron.

The normal desktop figures were sampled from the running installed app, with its
current UI state. They use the real desktop renderer rather than Xvfb; memory
varies with open views and tasks.

These measurements predate the reopen recovery changes. New timing records
distinguish `workspace_document_loaded` from `workspace_ready`: a loaded document
can still be waiting for the interface to mount. The 4,952 ms figure measures
document load, not workspace readiness.

This application provides the **Web profile's capabilities**. Features implemented by the official Electron shell need their own Linux integration. In particular:

- The Web sidebar browser is disabled by default and uses an iframe when enabled. Some sites refuse embedding; it does not inherit Electron's embedded browser behavior.
- Electron's native file dragging, embedded account pages, and desktop-specific integrations do not automatically carry over.
- This shell has no official DeepSeek desktop updater. Runtime upgrades require an explicit dependency update, verification, and a new build.
- Harness skips third-party plugins that do not accept its version until you update them. `npm run check:plugins` lists them before an upgrade.
- Workflow tests use a local simulated model service and a harmless local plugin. Live provider requests, registry/Git plugin downloads, native dependency builds, and MCP/OAuth connections are not exercised by those tests.

References: [Harness Web flags, authentication, and readiness](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/bundle/web-app/README.md), [default workspace policy](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/api/workspace-controller/README.md#first-use-workspace), [Web and Electron browser differences](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-sidebar-browser/README.md), [official desktop architecture](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/README.md). Upstream's current documentation may describe changes newer than the pinned runtime.

## Validation

The **0.2.0 runtime upgrade** bundles DeepSeek Harness 0.3.0-rc.4 and Node.js
26.15.1. Local checks on Ubuntu 26.04.1 (WebKitGTK 2.52.6, Rust 1.93.1) passed:

- `cargo test --manifest-path src-tauri/Cargo.toml --locked`: **12 passed**.
- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`: passed.
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --locked -- -D warnings`: passed.
- `npm run audit:runtime`: **4 vulnerable packages / 22 advisory findings**, all explicitly allowlisted node-tar findings; **no unallowlisted advisories**. Raw `npm audit` still exits nonzero for the upstream `tar@7.5.24` range documented in [runtime/DEPENDENCIES.md](runtime/DEPENDENCIES.md).
- `npm run test:runtime`: runtime **0.3.0-rc.4**, Node **v26.15.1**, startup **4,141 ms**, authenticated HTML and application script **200**, graceful exit **0**, shutdown **373 ms**. The report is `artifacts/backend-smoke.json`.
- Model catalog: resolving the installed adapter's defaults returned `deepseek-flash` (DeepSeek-V4.1-Flash, text and image, 1,048,576-token context) and `deepseek-v4-pro` (DeepSeek-V4-Pro, text only, 1,048,576-token context); `deepseek-flash` is the default. No model request was made.
- Profile reuse: a profile initialized by the old 0.2.1-rc.5 runtime opened twice under 0.3.0-rc.4 (page and script **200**, graceful exit **0**).
- `HARNESS_TEST_REOPEN=1 HARNESS_TEST_WEBKIT_CRASH=1 npm run test:desktop`: passed, including the startup sign-in handoff (which failed before the 0.3.0 auth-page detection fix), draft preservation, stale-loading and blank-renderer recovery, stopped-backend and immediate-reopen recovery, WebKit renderer crash recovery, and tray status.
- `HARNESS_TEST_FAILURE=1 npm run test:desktop` and `HARNESS_TEST_CRASH=1 npm run test:desktop`: passed.
- `python3 native/compat/tests/test_compat.py`: **13 passed**. The Rust `harness-native-mcp` compatibility example ran against the upgraded runtime: `Rust MCP and unchanged Harness JavaScript tool interoperability passed.`
- `CARGO_BUILD_JOBS=4 npm run build`: produced `DeepSeek Harness for Linux_0.2.0_amd64.deb` (**280.12 MiB**). The extracted package layout contains Node **v26.15.1** and Harness **0.3.0-rc.4**, and the reopen/renderer-crash and backend-crash desktop tests passed against the package binary.
- Local Xvfb desktop runs recorded roughly **5–8 s** to the visible workspace and about **886–893 MiB** PSS (seven processes) across debug and extracted-package builds. These figures are not comparable to the installed 0.1.0 table above.

Harness 0.3.0 serves a localized sign-in page (`#auth-card`) for unauthenticated
requests instead of 0.2.x's plain-text 401 body. The shell recognizes both
pages, so its existing bounded same-origin reload still sends WebKit's withheld
Strict cookie and does not strand startup on a sign-in page whose launch token
the user never sees. `scripts/smoke-desktop.mjs` rejects that page as a
workspace. Installed-package checks and both-distribution CI runs are left to
CI; the package was verified from an extracted installed layout rather than a
system installation.

The preceding **0.1.2 release-readiness changes** passed formatting, strict Clippy, and all
**12 Rust tests**. Native tests additionally verify actual tray status across
startup failure, normal startup, backend exit, restart, and renderer recovery.
Existing draft preservation and all six reopening/recovery scenarios remain
covered. Backend checks verify the actual owned HTTP socket binds only to
`127.0.0.1`, and startup credentials are absent from desktop output, logs, and
process arguments. The bundled startup page has no unused `core:default` grants;
the hosted workspace remains unable to invoke desktop startup commands.

Normal push/PR CI tests the pinned runtime on both supported Ubuntu versions.
Tagged release builds must pass that CI, the package version/tag consistency
check, and installation/recovery checks before the existing tested artifact is
published with `SHA256SUMS`. New runtime
releases are proposed as pull requests; nothing merges automatically.

The installed-package workflow test uses a fresh profile, synthetic local model
responses, and deliberately broken system Node/pnpm commands. It checks sending
and streaming in the original chat interface, stopping generation, real file
read/write tools, conversation restoration after a renderer reload and backend
restart, and local plugin installation, activation, and removal. It makes no
paid model request and does not read the user's saved profile or credentials.

Run it against a development build or the installed package:

```sh
npm run test:workflow
HARNESS_TEST_APPLICATION=/usr/bin/harness-for-linux npm run test:workflow
```

The **0.1.1 recovery changes** have passed the following development checks:

- `cargo test --manifest-path src-tauri/Cargo.toml --jobs 2`: **9 passed**.
- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`: passed.
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --jobs 2 -- -D warnings`: passed.
- Strict static UI audit: **0 findings**.
- Before-fix regression reproduced: a blank test view with a healthy backend remained blank after a second application launch, reaching the test's 15-second timeout.
- `HARNESS_TEST_REOPEN=1 HARNESS_TEST_WEBKIT_CRASH=1 node scripts/smoke-desktop.mjs`: passed for a healthy reopen preserving the draft, stale loading, a blank renderer, a stopped backend, reopening immediately after backend exit, and a terminated WebKit renderer. Renderer recovery preserved the healthy backend. The crash check verified a replacement renderer and workspace readiness; its native Xvfb screenshot was also visually checked because WebDriver retains its old page context after a renderer crash.

The renamed **0.1.1 release** also passed installation and recovery checks:

- `CARGO_BUILD_JOBS=2 npm run build`: produced `DeepSeek Harness for Linux_0.1.1_amd64.deb` (175.86 MiB after final packaging).
- `npm run tauri -- bundle --bundles deb`: packaged the rename's replacement/conflict metadata for the earlier `harness-for-linux` package.
- `sudo -n dpkg -i 'src-tauri/target/release/bundle/deb/DeepSeek Harness for Linux_0.1.1_amd64.deb'`: installed successfully and replaced 0.1.0. The old launcher entry was removed; the new entry is named **DeepSeek Harness for Linux**. `desktop-file-validate` passed.
- `HARNESS_TEST_APPLICATION=/usr/bin/harness-for-linux HARNESS_TEST_REOPEN=1 HARNESS_TEST_WEBKIT_CRASH=1 node scripts/smoke-desktop.mjs`: all six recovery cases passed against the installed release, including privilege isolation and a visually verified native screenshot after renderer recovery.
- Launching the installed desktop entry on the normal Ubuntu desktop reached `workspace_ready` in **5,059 ms**, using the existing profile. This is a single launch measurement, with no model request made by the verification script.

The performance table above and these completed runtime/installed-app checks
describe the preceding **0.1.0 release**, before the recovery changes:

- `npm audit` from `runtime`: **0 known vulnerabilities** after the dependency overrides.
- Backend HTTP smoke: authenticated workspace HTML **200**, application JavaScript **200**, graceful exit **0**; timings appear above.
- Native WebKit checks: original Harness interface rendered, and backend crash recovery with retry passed. The production shell performs one bounded same-origin reload during startup, preserving upstream's `HttpOnly; SameSite=Strict` authentication cookie.
- `HARNESS_TEST_FAILURE=1 node scripts/smoke-desktop.mjs`: missing-runtime error, keyboard retry, 640px window, and scrollbar checks passed.
- `HARNESS_TEST_APPLICATION=/usr/bin/harness-for-linux HARNESS_TEST_CRASH=1 node scripts/smoke-desktop.mjs`: installed interface, privilege isolation and crash/retry passed. A subsequent installed-app run produced the timing and memory figures above.
- `npm run build` produced the Ubuntu installer; `sudo dpkg -i` installed it successfully. `npm run tauri -- bundle --bundles deb` refreshed the final dependency metadata.
- Static UI audit: no findings. DESIGN.md lint: no errors (seven informational orphan-token warnings because CSS is canonical).

Live provider requests require an API key and were not tested. No comparison with
Electron or cloud generation speedup has been measured.

The smoke scripts and their reports are in `scripts/` and `artifacts/`. Desktop
tests need `xvfb`, `webkitgtk-webdriver` and `cargo install tauri-driver --locked`.
The optional renderer-crash screenshot also needs Python 3 with PyGObject and Gdk
3 bindings (`python3-gi` and `gir1.2-gtk-3.0` on Ubuntu).
They run on a separate session bus and restrict cleanup to their own process tree,
so an app already open on the user's desktop is unaffected.
