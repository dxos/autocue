---
title: Write a flow
description: Steps, captions, setup, and how to make a flow that works every time.
---

A flow is a file that exports an object. Its `steps` run in order, and each one is a chapter of the video.

```js
export default {
  title: 'Plan your day',
  description: 'Add tasks, finish one, and share the list.',
  steps: [
    {
      name: 'Finish a task',
      run: async ({ demo }) => {
        await demo.click({ selector: 'li input' });
      },
    },
  ],
};
```

A flow can be JavaScript or TypeScript, and needs no import. For types in TypeScript, wrap it in `defineFlow` from `@dxos/autocue`.

The title opens the video on a card. Leave it out for a video that starts at once.

## What a step can use

`run` gets an object with these:

- `demo` has the [gestures](../../reference/gestures/). The viewer sees these: the cursor moves, and text is typed at a readable speed.
- `page` is the [Playwright page](https://playwright.dev/docs/api/class-page). Use it for anything a gesture does not cover, or that the viewer should not notice.
- `peer(name)` is one person in a [demo with several](../side-by-side/).
- `signal` is aborted when the step is stopped. Pass it to work that takes long, such as `fetch`.

## Prepare off camera

Steps with `setup: true` come first and are not in the video. Use them to sign in, add sample data and close the welcome tour:

```js
{
  name: 'Start with one task',
  setup: true,
  run: async ({ demo }) => {
    await demo.fill({ selector: '[name=title]', value: 'Water the plants' });
    await demo.press({ key: 'Enter' });
  },
},
```

## Choose what the viewer reads and hears

By default, the step's name is the chapter, the caption and the voice-over. Change each one on its own:

```js
{
  name: 'Share the list',
  caption: 'Share it with a link',
  subtitle: 'No account needed',
  narration: 'When the plan is ready, share the list with a link.',
  run: async ({ demo }) => { /* … */ },
},
```

`caption: false` shows none, and `narration: false` says nothing. See [Captions](../captions/) for how they look.

## Make it work every time

**End each step on its result.** `waitFor` holds the step until the viewer can see what happened. A fixed `sleep` is either too short on a slow day or too long on every other.

**Pick targets that last.** Use a label, a role or a test id, such as `role=button[name="Save"]`, rather than a class name.

**Start from the same place.** Add the data the demo needs in a setup step. Autocue starts each recording with an empty browser profile, unless you pass `--profile`.

**Keep it short.** Three to seven steps is about right. Split a longer demo into several flows, and [pack them on one page](../sharing/#several-demos-on-one-page).

## Fix one step without starting again

`autocue record` starts from the beginning each time. While you write a flow, keep a session open instead:

```bash
autocue open
autocue run demo.flow.mjs
```

When a step fails, change the file and carry on. Autocue reads it again:

```bash
autocue run
```

The failed attempt is cut from the video. When the flow works, make a clean take with `autocue record`.

To open a new take on a later step, use `autocue run --restart --from "Share the list"`. Autocue reloads the app and does the earlier steps off camera. A step with a `done` check is skipped when its result is already there:

```js
done: ({ page }) => page.getByText('Book the train', { exact: true }).isVisible(),
```

## Link it to a spec

`spec` points to the part of a Markdown or Gherkin file that the demo shows:

```js
spec: 'docs/SPEC.md#Planning',
```

The path starts at the root of the repository. The demo's page then shows that section beside the video, and marks the line that is playing. Autocue matches a chapter to a list item, or to a Gherkin step, when one contains the other's words.
