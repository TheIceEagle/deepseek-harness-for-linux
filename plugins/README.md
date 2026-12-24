# Your plugins

A plugin adds something to Harness without changing the app, so it keeps working
when the app or the bundled Harness is updated. Prefer a plugin for a new
feature, and keep the Rust code for what only the Linux desktop needs.

## Make one

```sh
npm run new:plugin -- dsh-my-plugin
npm run test:plugins
```

The first command copies [dsh-starter](dsh-starter) to `plugins/dsh-my-plugin`.
Edit its `index.js`: `apply()` runs when the plugin is switched on.

The second installs each plugin in this folder into an empty profile, opens
Harness with it, and fails if it does not start or stops Harness. CI runs it
for each change. The daily **Runtime updates** workflow runs it with upstream's
next and alpha releases too, so you hear about a break before you upgrade.

## Use it in the app

Open **Plugins → Add plugin** and enter the full path of the plugin's folder. The
app links that folder, so restart the app after you change the code.

To share a plugin, publish its folder with `npm publish`. Others then enter its
name in the same place.

## Keep it working

- `engines.dsh` in `package.json` says which Harness versions the plugin accepts.
  Harness skips the plugin on any other. The starter sets no upper limit, because
  the daily test finds breaks early. Add one, such as `>=0.3.0-rc.1 <0.5.0-0`, for
  a plugin that is not tested this way.
- List every `@deepseek-ai/` package that you import under `peerDependencies`, so
  the plugin uses the app's own copy.
- Handle errors inside timers and event handlers. An error there stops the whole
  workspace, while an error in `apply()` only skips the plugin.

Upstream documents [tools](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-tool.md),
[settings](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-settings-card.md),
[model providers](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-an-llm-adapter.md) and
[other plugin kinds](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/extension-cookbook.md).
