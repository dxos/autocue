---
title: Flow
description: Every field of a flow and its steps.
---

A flow is the script of a demo. Its file has one default export, an object with the fields on this page. [Write a flow](../../guides/flows/) explains how to use them.

## Flow

Only `steps` is required.

| Field         | What it does                                                                             |
| ------------- | ---------------------------------------------------------------------------------------- |
| `title`       | Opens the video on a card, and names the demo                                            |
| `description` | Shown on the demo's page                                                                 |
| `url`         | Where the demo starts, relative to `url` in the config                                   |
| `spec`        | A file the demo shows, from the root of the repository, and optionally `#` and a section |
| `prompt`      | Added to the prompt that asks an agent to record the demo again                          |
| `peers`       | Names of two or more people, each recorded in a browser of their own                     |
| `boot`        | The people whose app opens before the first step. Everyone by default                    |
| `steps`       | The steps, in order                                                                      |

`autocue record` uses `url` and `boot`, and so does `autocue run --restart`. A plain `autocue run` plays the flow on the page that is already open.

## Step

| Field       | Default  | What it does                                                                           |
| ----------- | -------- | -------------------------------------------------------------------------------------- |
| `name`      | required | Names the chapter                                                                      |
| `run`       | required | Does the step. May be async                                                            |
| `caption`   | `name`   | Shown while the step runs. `false` for none                                            |
| `subtitle`  |          | A smaller line under the caption                                                       |
| `narration` | `name`   | What the voice-over says. `false` for silence                                          |
| `setup`     | `false`  | Runs off camera. Setup steps come first                                                |
| `pace`      | `400`    | Milliseconds to hold after the step. Trimming keeps a hold you set                     |
| `done`      |          | Returns true when the step's result already holds, so that `run --restart` can skip it |

## What `run` and `done` get

| Field        | What it is                                                        |
| ------------ | ----------------------------------------------------------------- |
| `demo`       | The [gestures](../gestures/)                                      |
| `page`       | The [Playwright page](https://playwright.dev/docs/api/class-page) |
| `peer(name)` | A person's gestures, and their `page`                             |
| `signal`     | An `AbortSignal` for `autocue abort`                              |

## Types

A flow needs no import. For type checking, wrap it in `defineFlow`:

```ts
import { defineFlow } from '@dxos/autocue';

export default defineFlow({
  steps: [{ name: 'Open the app', run: async ({ demo }) => demo.sleep({ ms: 500 }) }],
});
```

The package also exports the types `Flow`, `Step`, `StepContext`, `Demo` and `Peer`.
