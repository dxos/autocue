<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/dxos/autocue/main/docs/src/assets/logo-dark.svg">
    <img alt="Autocue" src="https://raw.githubusercontent.com/dxos/autocue/main/docs/src/assets/logo-light.svg" height="44">
  </picture>
</h1>

Describe a demo of your web app, and your coding agent makes the video:

> Make a demo of this todo app. Add a few things to a weekend list, tick one off, show just what's done, then share the list. Keep it under 20 seconds.

[![The video of that demo: three tasks are added to a list, one is ticked off, the list is filtered to show it, and the list is shared](https://raw.githubusercontent.com/dxos/autocue/main/.github/demo.gif)](https://autocue.dev/demo/autocue.dev/plan-the-weekend/)

The agent tries the steps in your app and writes them as a script. Autocue records the script in a real browser, with a visible cursor. Then it cuts the pauses, and gives you an MP4 with chapters and captions, and a page to share it on.

It works with any app that opens in a browser. It needs no plugin, no change to your app, and no particular framework. You can also write the script yourself.

## What it does

- **Scripts you can rerun.** A flow is a plain JavaScript or TypeScript object. Record it again after each release.
- **Made for agents.** A session takes one gesture at a time from the shell, and each one prints what it did. A skill tells the agent how to use it.
- **Trimming.** Autocue keeps what moves and shortens what does not. A caption stays up long enough to read.
- **Captions you can turn off.** They are a track beside the video, on by default. Pass `--burn-captions` for a copy with them drawn in.
- **Voice-over.** Each step is spoken by your computer's voice or HeyGen's, and the video waits for it.
- **Several people.** Each one gets a browser, recorded side by side.
- **A page to share.** One folder of static files, with the video, its chapters, the script, the spec and how it was recorded. It stays on your computer until you share it. Publish it at [autocue.dev](https://autocue.dev/explore/) from your Atmosphere account, where people can like it and comment, or host it yourself.

## Install

You need [Node.js](https://nodejs.org) 22.18 or later and [ffmpeg](https://ffmpeg.org). Then, in your project:

```bash
npm install --save-dev @dxos/autocue
npx playwright install chromium
```

It is tested on macOS and Linux. Windows is untested.

## Make a first demo

Start your app. Then write a config, and give your agent its instructions:

```bash
npx autocue init http://localhost:3000 --skill .claude/skills
npx autocue doctor
```

`.claude/skills` is for Claude Code, so name another folder if your agent looks elsewhere. `doctor` checks ffmpeg, the browser, the config and your app.

Now ask your agent for a demo. Say what the viewer should see, in order, and how long it should be. When you have watched it, say what to change.

## Write one yourself

The script of a demo is called a flow. `init` writes a small one, `demo.flow.mjs`. Change it to do something in your app:

```js
export default {
  title: 'Plan your day',
  steps: [
    {
      name: 'Add a task',
      subtitle: 'Type it and press Enter',
      run: async ({ demo }) => {
        await demo.type({ selector: '[name=title]', value: 'Book the train' });
        await demo.press({ key: 'Enter' });
        await demo.waitFor({ text: 'Book the train' });
      },
    },
  ],
};
```

Record it, then make the page:

```bash
npx autocue record demo.flow.mjs
npx autocue pack
npx autocue preview
```

`pack` asks for a committed flow, so that others can record the same demo. Pass `--allow-dirty` while you are trying things out.

## Commands

| Command                                        | What it does                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| `init`, `doctor`                               | Write a config and a first flow, and check that everything is in place |
| `record`                                       | Record a flow from start to finish, and trim it                        |
| `steps`                                        | List the steps of a flow                                               |
| `open`, `do`, `run`, `status`, `abort`, `stop` | Drive a session that stays open                                        |
| `trim`, `voices`, `compose`                    | Cut pauses, add a voice-over, put videos side by side                  |
| `pack`, `preview`                              | Make the page, and look at it                                          |
| `login`, `publish`, `unpublish`, `logout`      | Publish it at autocue.dev, from your own Atmosphere account            |
| `upload`                                       | Or put it in an S3-compatible bucket                                   |

`autocue <command> --help` lists every flag.

## Documentation

The docs are at [autocue.dev](https://autocue.dev). Start with [Your first demo](https://autocue.dev/start/first-demo/), then [publish it](https://autocue.dev/start/publish/), or go straight to [Flows](https://autocue.dev/guides/flows/), [Configuration](https://autocue.dev/reference/config/) or [Gestures](https://autocue.dev/reference/gestures/).

## Work on Autocue

| Path              | What is there                                                             |
| ----------------- | ------------------------------------------------------------------------- |
| `packages/cli`    | The CLI, written with [Effect](https://effect.website) 4 and `effect/cli` |
| `packages/player` | The page that plays a demo, and the parts of autocue.dev that use it      |
| `packages/viewer` | The Cloudflare Worker behind autocue.dev, with Explore and the demo pages |
| `examples/todo`   | A plain web app that the tests and the docs record                        |
| `skills/autocue`  | Instructions for coding agents, which `autocue init --skill` copies       |
| `docs`            | The pages of autocue.dev, built with Starlight                            |

The CLI, the site and the docs each have a `SPEC.mdl`, which says what that part does and who decided it. [AGENTS.md](https://github.com/dxos/autocue/blob/main/AGENTS.md) has the rules for changing them.

```bash
pnpm run check
pnpm test:e2e
```

`check` checks the format, lints, builds, type-checks and runs the unit tests. `test:e2e` records real videos, and takes about a minute.

`pnpm run docs` serves the docs on your computer. `pnpm run site:dev` serves all of autocue.dev, with Explore and published demos. Each push to `main` publishes it.

To try a change to the CLI without building it again, run the source from the example: `cd examples/todo && node ../../packages/cli/src/bin.ts record plan.flow.ts`.

### Release

GitHub Actions publishes to npm. To release, merge a change of `version` in `packages/cli/package.json`, `packages/player/package.json` and each `SPEC.mdl`, then push a tag for it from `main`:

```bash
git tag v0.2.0
git push origin v0.2.0
```

The workflow tests that commit, publishes it and writes a GitHub release. A version such as `0.2.0-beta.1` goes out as `@next`.

## License

[MIT](https://github.com/dxos/autocue/blob/main/LICENSE)

The page that `autocue pack` makes also has code from other packages, under their own licenses. Those include DXOS React UI, which is under FSL-1.1-Apache-2.0. The package lists them all in `assets/player-licenses.md`.
