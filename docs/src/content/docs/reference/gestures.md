---
title: Gestures
description: Every gesture, with its inputs.
---

The same names and inputs work in a flow and from the shell:

```js
await demo.click({ text: 'Save' });
```

```bash
autocue do click text=Save
```

## Targets

Gestures marked with a target take these:

| Input      | What it does                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------- |
| `selector` | Any [Playwright selector](https://playwright.dev/docs/locators): CSS, `role=button[name="Save"]`, `data-testid=save` |
| `text`     | Visible text. With `selector` too, an element that matches it and contains the text                                  |
| `exact`    | Match `text` whole, with the same capitals                                                                           |
| `timeout`  | Milliseconds to wait for the target                                                                                  |

When several elements match, the first one that is visible is used. In a demo with [several people](../../guides/side-by-side/), gestures from the shell also take `peer`.

`label` sets what the feed calls the gesture, and `dwell` how long the cursor rests before it acts.

## Act

| Gesture  | Inputs                                                    | What it does                                                                        |
| -------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `click`  | target, `button`, `double`, `label`, `dwell`              | Moves to the target and clicks it. `button` is `left`, `right` or `middle`          |
| `type`   | target, `value`, `delay`, `label`, `dwell`                | Clicks a field and types into it, 50 ms for each key unless `delay` says otherwise  |
| `fill`   | target, `value`, `label`, `dwell`                         | Replaces a field's value at once                                                    |
| `press`  | `key`                                                     | Presses a key or a combination, such as `Enter` or `ControlOrMeta+k`                |
| `hover`  | target, `label`, `dwell`                                  | Moves to the target and stays                                                       |
| `drag`   | `from`, `to`, `fromPoint`, `toPoint`, `duration`, `label` | Drags from one selector, or `{ x, y }` point, to another                            |
| `scroll` | target, `by`, `duration`                                  | Scrolls by so many pixels, 70% of the page by default. A negative number scrolls up |
| `goto`   | `url`                                                     | Opens an address, relative to the app's                                             |

## Wait and read

| Gesture      | Inputs             | What it does                                                                     |
| ------------ | ------------------ | -------------------------------------------------------------------------------- |
| `waitFor`    | target, `state`    | Waits up to 30 seconds. `state` is `visible`, `hidden`, `attached` or `detached` |
| `sleep`      | `ms`               | Waits for a fixed time                                                           |
| `text`       | target, `limit`    | Returns `{ text }`, at most 4,000 characters unless `limit` says otherwise       |
| `count`      | target             | Returns `{ count }`                                                              |
| `eval`       | `expr`, `label`    | Runs JavaScript in the page and returns `{ value }`                              |
| `screenshot` | `name`, `fullPage` | Saves a picture and returns `{ file }`                                           |

## Tell the viewer

| Gesture        | Inputs                                  | What it does                                                                          |
| -------------- | --------------------------------------- | ------------------------------------------------------------------------------------- |
| `caption`      | `value`, `subtitle`, `position`, `hold` | Shows a caption. Steps of a flow show their own                                       |
| `clearCaption` |                                         | Takes it away                                                                         |
| `title`        | `value`, `subtitle`, `open`, `band`     | Shows a title card for `open` milliseconds. With `band`, it then stays across the top |
| `note`         | `text`, `detail`                        | Adds a line to the feed                                                               |
| `countdown`    | `from`, `wait`                          | Counts down. With `wait`, after someone presses play                                  |

## Shape the recording

| Gesture | Inputs   | What it does                                                         |
| ------- | -------- | -------------------------------------------------------------------- |
| `speed` | `factor` | Speeds up what follows in the trimmed video. `1` goes back to normal |
| `cut`   |          | Throws away everything recorded so far                               |
