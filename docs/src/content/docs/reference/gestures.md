---
title: Gestures
description: Every gesture, with its inputs.
---

A gesture is one thing Autocue does in the browser, such as a click or a wait. Gestures have the same names and inputs in a flow and in a [session](../../guides/sessions/).

In a flow, call them on `demo`:

```js
await demo.click({ text: 'Save' });
```

In a session, pass them to `autocue do`:

```bash
autocue do click text=Save
```

## Targets

A target is the element a gesture acts on. Gestures with a target take these inputs:

| Input      | What it does                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------- |
| `selector` | Any [Playwright selector](https://playwright.dev/docs/locators): CSS, `role=button[name="Save"]`, `data-testid=save` |
| `text`     | Visible text. With `selector` too, an element that matches it and contains the text                                  |
| `exact`    | Match `text` whole, with the same capitals. Only without `selector`                                                  |
| `timeout`  | Milliseconds to wait for the target. `text` and `count` do not use it                                                |

If several elements match, Autocue uses the first one that is visible. `text` reads the first one, visible or not.

Three more inputs change how a gesture runs:

- `label` is what the feed calls the gesture. The feed is a running list of gestures in a corner of the video, which the [`feed` setting](../config/#what-the-viewer-sees) turns on.
- `dwell` is how long the cursor rests before it acts, in milliseconds.
- `peer` is who acts, for gestures from the shell in a demo with [several people](../../guides/side-by-side/).

## Act

| Gesture  | Inputs                                                    | What it does                                                                                   |
| -------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `click`  | target, `button`, `double`, `label`, `dwell`              | Moves to the target and clicks it. `button` is `left`, `right` or `middle`                     |
| `type`   | target, `value`, `delay`, `label`, `dwell`                | Clicks a field and types after what is in it, 50 ms for each key unless `delay` says otherwise |
| `fill`   | target, `value`, `label`, `dwell`                         | Replaces a field's value at once                                                               |
| `press`  | `key`                                                     | Presses a key or a combination, such as `Enter` or `ControlOrMeta+k`                           |
| `hover`  | target, `label`, `dwell`                                  | Moves to the target and stays                                                                  |
| `drag`   | `from`, `to`, `fromPoint`, `toPoint`, `duration`, `label` | Drags from one selector, or `{ x, y }` point, to another                                       |
| `scroll` | target, `by`, `duration`                                  | Scrolls by so many pixels, 70% of the window's height by default. A negative number scrolls up |
| `goto`   | `url`                                                     | Opens an address, relative to the app's                                                        |

## Wait and read

| Gesture      | Inputs             | What it does                                                                     |
| ------------ | ------------------ | -------------------------------------------------------------------------------- |
| `waitFor`    | target, `state`    | Waits up to 30 seconds. `state` is `visible`, `hidden`, `attached` or `detached` |
| `sleep`      | `ms`               | Waits for a fixed time                                                           |
| `text`       | target, `limit`    | Returns `{ text }`, at most 4,000 characters unless `limit` says otherwise       |
| `count`      | target             | Returns `{ count }` at once, without waiting                                     |
| `eval`       | `expr`, `label`    | Runs JavaScript in the page and returns `{ value }`                              |
| `screenshot` | `name`, `fullPage` | Saves a picture and returns `{ file }`                                           |

## Tell the viewer

The steps of a flow start their own captions, so a flow seldom needs these.

| Gesture        | Inputs                              | What it does                                                                          |
| -------------- | ----------------------------------- | ------------------------------------------------------------------------------------- |
| `caption`      | `value`, `subtitle`, `hold`         | Starts a caption. Steps of a flow start their own                                     |
| `clearCaption` |                                     | Ends it                                                                               |
| `title`        | `value`, `subtitle`, `open`, `band` | Shows a title card for `open` milliseconds. With `band`, it then stays across the top |
| `note`         | `text`, `detail`                    | Adds a line to the feed                                                               |
| `countdown`    | `from`, `wait`                      | Counts down. With `wait`, after someone presses play                                  |

## Shape the recording

| Gesture | Inputs   | What it does                                                                            |
| ------- | -------- | --------------------------------------------------------------------------------------- |
| `speed` | `factor` | Speeds up what follows in the trimmed video, by a whole number. `1` goes back to normal |
| `cut`   |          | Throws away everything recorded so far                                                  |
