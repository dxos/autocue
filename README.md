# Autocue

Autocue records demos of web apps. You write the steps in a script, and it drives a real browser through them, with a visible cursor. Then it cuts the pauses, and gives you an MP4 with chapters and captions, and a page to share it on.

It works with any app that opens in a browser. It needs no plugin, no change to your app, and no particular framework.

```bash
autocue record demo.flow.mjs
```

```text
✓ 1/4 Start with one task
✓ 2/4 Add a task
✓ 3/4 Finish a task
✓ 4/4 Share the list
10.6s trimmed to 9.6s: .autocue/demo.mp4
```

## What it does

- **Scripts you can rerun.** A flow is a plain JavaScript or TypeScript object. Record it again after each release.
- **Driving by hand.** Open a session and make one gesture at a time from the shell. Coding agents work this way too.
- **Trimming.** Autocue keeps what moves and shortens what does not. A caption stays up long enough to read.
- **Captions you can turn off.** They are a track beside the video, on by default. Pass `--burn-captions` for a copy with them drawn in.
- **Voice-over.** Each step is spoken by your computer's voice or HeyGen's, and the video waits for it.
- **Several people.** Each one gets a browser, recorded side by side.
- **A page to share.** One folder of static files, with the video, its chapters, the script, the spec and how it was recorded.

## Install

You need [Node.js](https://nodejs.org) 22.18 or later and [ffmpeg](https://ffmpeg.org). Then, in your project:

```bash
npm install --save-dev @dxos/autocue
npx playwright install chromium
```

It is tested on macOS and meant to work on Linux. Windows is untested.

## Record a first demo

Start your app, then write a config and a first flow:

```bash
npx autocue init http://localhost:3000
npx autocue doctor
```

`doctor` checks ffmpeg, the browser, the config and your app. Change `demo.flow.mjs` to do something in your app:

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
| `pack`, `preview`, `upload`                    | Make the page, look at it, and upload it to an S3-compatible bucket    |

`autocue <command> --help` lists every flag.

## Documentation

The docs site is in [`docs/`](docs). To read it on your computer:

```bash
pnpm install
pnpm run docs
```

Start with [Your first demo](https://github.com/dxos/autocue/blob/main/docs/src/content/docs/start/first-demo.md), or go straight to [Flows](https://github.com/dxos/autocue/blob/main/docs/src/content/docs/guides/flows.md), [Configuration](https://github.com/dxos/autocue/blob/main/docs/src/content/docs/reference/config.md) or [Gestures](https://github.com/dxos/autocue/blob/main/docs/src/content/docs/reference/gestures.md).

## Work on Autocue

| Path              | What is there                                                             |
| ----------------- | ------------------------------------------------------------------------- |
| `packages/cli`    | The CLI, written with [Effect](https://effect.website) 4 and `effect/cli` |
| `packages/player` | The page that plays a demo, built into one HTML file                      |
| `examples/todo`   | A plain web app that the tests and the docs record                        |
| `skills/autocue`  | Instructions for coding agents, which `autocue init --skill` copies       |
| `docs`            | The docs site, built with Starlight                                       |

```bash
pnpm run check
pnpm test:e2e
```

`check` formats, lints, builds, type-checks and runs the unit tests. `test:e2e` records real videos, and takes about a minute.

To try a change without building, run the source from the example: `cd examples/todo && node ../../packages/cli/src/bin.ts record plan.flow.ts`.

### Release

GitHub Actions publishes to npm. To release, merge a change of `version` in `packages/cli/package.json`, then push a tag for it from `main`:

```bash
git tag v0.2.0
git push origin v0.2.0
```

The workflow tests that commit, publishes it and writes a GitHub release. A version such as `0.2.0-beta.1` goes out as `@next`.

## License

[FSL-1.1-Apache-2.0](https://github.com/dxos/autocue/blob/main/LICENSE)
