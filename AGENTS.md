# Autocue

Autocue records demos of web apps. A coding agent or a person writes the demo as a script, and the CLI plays it in a real browser, records it, trims it and publishes it.

`CLAUDE.md` is a symlink to this file. Keep it short: it holds what a change here can get wrong, and the specs hold the rest.

## Where things are

The table in [README.md](README.md#work-on-autocue) lists the packages. Each part has a spec:

| Spec                                                   | What it covers                                                                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/cli/SPEC.mdl`](packages/cli/SPEC.mdl)       | The CLI, the player inside a bundle, and what gets published                                                                                |
| [`packages/viewer/SPEC.mdl`](packages/viewer/SPEC.mdl) | autocue.dev: the Worker, the Explore index, demo pages, sign-in, comments. Its pages are in `packages/player/src/site` and `docs/src/pages` |
| [`docs/SPEC.mdl`](docs/SPEC.mdl)                       | The docs, the homepage, and the header, footer and search of every page                                                                     |

## Specs

Read the spec of the part you are about to change. Its body says what is true now. Its `## Changelog` says who decided it, and why.

- **A change to behavior changes the spec in the same commit.** Edit the body, and add a `decision` at the end of the changelog.
- **Keep what a person decided apart from what you decided.** Write theirs first, as `by: user:<GitHub name>`, and add nothing to it. Write yours as an entry of its own, as `by: agent:<tool>` with `for:` and `why:`.
- **Keep "Known gaps" true.** It lists what a spec asks for and the code does not do. Remove a gap in the commit that closes it.
- **Never edit or remove a decision.** To reverse one, add another with `supersedes:`.
- **Log choices about Autocue only.** How you worked, what you committed and when you released are not decisions about it.
- If the code and the spec disagree about what exists, the code is right. If they disagree about what was meant, ask.

The format is MDL, from [dxos/dxos](https://github.com/dxos/dxos/tree/main/packages/reflect/deus). To check a spec, run `pnpm deus lint <file>` in a checkout of that repository. It cannot see the other specs here, so it reports each `uses` as unknown and fails. Nothing else should show.

## Rules

- **Autocue works for any web app.** Nothing in the CLI, the docs or the examples may depend on DXOS or on a framework. The player, and the pages of autocue.dev that show demos, are made with DXOS React UI. That is the only exception.
- **Write it with Effect.** That holds for the CLI, the Worker, and whatever talks to a server in the browser. Wrap a library's promise where you call it. React components, Astro pages, scripts, tests and the code that runs inside a recorded page stay plain.
- **Nothing that someone published runs on autocue.dev.** Treat a manifest as data. Never serve the HTML from a record.
- **Nothing becomes public by accident.** `publish` shows what it will do and asks. Code stays out of a published demo unless anyone can already read it.
- **The same player is in every bundle and on the site.** Check a change to `packages/player` in both.
- **The Worker reads what the CLI writes.** It imports `Manifest.ts` and `Wisp.ts`, so those use nothing of Node's. Demos that are already published cannot change, so they must still fit the schema.
- **A change to a command, gesture or default is also in the docs and the skill.** Update the page that covers it, and `skills/autocue/SKILL.md`.

## Commands

```bash
pnpm install
pnpm --filter @dxos/autocue exec playwright install chromium
pnpm run check
pnpm docs:build
pnpm test:e2e
```

`check` covers the format, lint, build, types and unit tests. `test:e2e` needs the site built first. It records real videos, and runs the Worker against an atproto server on this computer. It needs ffmpeg, the internet and the whole git history, and `espeak-ng` on Linux. Run these one after another, as they write the same files.

`pnpm run docs` serves the docs. `pnpm run site:dev` serves the whole site, with Explore and demos.

## Code

- Give TypeScript a type that fits. Do not silence it with a cast.
- Import local files with their extension, such as `./Flow.ts`. Node runs the CLI's source as it is.
- A comment says why, in a sentence. It does not repeat the code or tell its history.
- Add a test to the suite of the thing it tests. Test what a user would notice.
- Keep lists in alphabetical order, unless the order means something.
- Do not change lint or format rules to make something pass.

## Words

These hold for the docs, the help text, error messages, comments and specs.

- Use plain words and short sentences, in the active voice. Use no em dashes and no praise.
- Headings use sentence case.
- Say "Atmosphere account" where any atproto account works. Say "manually", not "by hand".
- An error says what went wrong, and what to do about it.

`docs/SPEC.mdl` has the rest of the rules for the docs.

`docs/src/content/docs/reference/commands.md` is generated from the CLI's help text. Change the help text.

## Pushing, releasing and publishing

- **Every push to `main` deploys autocue.dev.** Push only when you are asked to.
- A `v*` tag on `main` publishes to npm. Release only when you are asked to. The README says how.
- One version covers the CLI, the player and the specs.
- Never publish a demo to a real account to test something. `packages/viewer/test/world.ts` runs accounts on this computer.
- Never print a token, or ask for a password. People sign in on their own server's page.
- A commit message says what changed for a user, in a plain sentence.
