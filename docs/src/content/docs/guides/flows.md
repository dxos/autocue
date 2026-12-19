---
title: Write a flow
description: What is in the script of a demo, and how to make one that works every time.
---

A flow is the script of a demo: a file that exports a list of steps. Your agent usually writes it. Read this page when you want to change what the agent wrote, or [write one yourself](../without-an-agent/).

This flow has one step, which ticks off the first task in a list:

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

The steps run in order, and each one is a chapter of the video. `title` opens the video on a card. Leave it out for a video that starts at once.

A flow can be JavaScript or TypeScript, and it needs no import. For types in TypeScript, wrap it in `defineFlow` from `@dxos/autocue`.

## What a step can use

`run` gets an object with these:

- `demo` has the [gestures](../../reference/gestures/), such as click, type and scroll. Use it for what the viewer should see. The cursor moves to its target, and text is typed at a speed people can read.
- `page` is the [Playwright page](https://playwright.dev/docs/api/class-page). Use it for anything a gesture does not cover, or that the viewer should not notice.
- `peer(name)` is one person in a [demo with several](../side-by-side/).
- `signal` tells your code that the step was stopped. Pass it to work that takes long, such as `fetch`.

Playwright's own calls give up after 5 seconds here, as gestures do. To wait longer for one, pass it a `timeout`.

## Prepare off camera

A step with `setup: true` runs before the video starts. Use setup steps to sign in, add sample data and close the welcome tour:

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

Setup steps come first in the list.

## Choose what the viewer reads and hears

By default, a step's name is its chapter, its caption and what the voice-over says. To make them differ, set each one:

```js
{
  name: 'Share the list',
  caption: 'Share it with a link',
  subtitle: 'No account needed',
  narration: 'When the plan is ready, share the list with a link.',
  run: async ({ demo }) => { /* … */ },
},
```

`caption: false` shows no caption, and `narration: false` says nothing. With a voice-over, a step that is spoken shows the spoken words as its caption.

## Make it work every time

A flow that works once can still fail tomorrow, on a slower computer or with other data. Four habits prevent most of that.

**End each step on its result.** `waitFor` holds the step until the viewer can see what happened. A fixed `sleep` is too short on a slow day and too long on every other.

**Pick targets that last.** Use a label, a role or a test id, such as `role=button[name="Save"]`. Class names change when someone restyles the page.

**Start from the same place.** Add the data the demo needs in a setup step. Autocue starts each recording with an empty browser, unless you [set up a sign-in](../your-app/#sign-in).

**Keep it short.** Three to seven steps is about right. Split a longer demo into several flows, and [put them on one page](../sharing/#put-several-demos-on-one-page).

## Fix one step without starting again

`autocue record` starts from the beginning each time. While you write a flow, keep a browser open and run the flow in it instead:

```bash
autocue open
autocue run demo.flow.mjs
```

When a step fails, change the file and carry on from that step:

```bash
autocue run
```

Autocue reads the flow file again and tries the step once more. The failed try is still in the recording, so make a clean take with `autocue record` once the flow works.

You can also open the video on a later step:

```bash
autocue run --restart --from "Share the list"
```

Autocue reloads the app and does the earlier steps off camera. If a step's result is already there, it does not need to run again. Tell Autocue how to check with `done`:

```js
done: ({ page }) => page.getByText('Book the train', { exact: true }).isVisible(),
```

## Link it to a spec

If a document says how the feature should work, the demo's page can show it beside the video. `spec` names the part of a Markdown or Gherkin file to show:

```js
spec: 'docs/SPEC.md#Planning',
```

The path starts at the root of the repository. As the video plays, the page marks the line it is on. Autocue matches a chapter to a list item, or to a Gherkin step, when one contains the other's words.

See [Flow](../../reference/flow/) for every field.
