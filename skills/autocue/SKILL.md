---
name: autocue
description: Record a demo video of a web app with the autocue CLI, from a script or one gesture at a time. Use when asked to demo a feature, record a walkthrough, show a UI change working, or add a voice-over or captions to a recording of an app in a browser. Not for checking that something passes: write a test for that.
---

# Autocue

Autocue drives a real browser and records it. You explore the app by hand, write down what worked as a flow, then record the flow.

## 1. Check

```bash
npx autocue doctor
```

Fix what it reports. With no `autocue.config.*`, run `npx autocue init <url>` first. Set `serve.command` in the config if the app is not running.

## 2. Explore

```bash
npx autocue open
npx autocue do screenshot name=look.png
npx autocue do click text="New task"
npx autocue do type selector="[name=title]" value="Book the train"
npx autocue do press key=Enter
npx autocue do text selector=main
npx autocue stop
```

`open` returns at once and leaves the browser running. Read the screenshot: its path is printed. `text` and `count` read the page for less. A session with nothing happening ends by itself after five minutes.

## 3. Write the flow

```js
// demo.flow.mjs
export default {
  title: 'Plan your day',
  description: 'Add a task and finish it.',
  steps: [
    { name: 'Seed', setup: true, run: async ({ demo }) => {} },
    {
      name: 'Add a task',
      subtitle: 'Type it and press Enter',
      narration: 'Adding a task takes one line.',
      run: async ({ demo, page }) => {
        await demo.type({ selector: '[name=title]', value: 'Book the train' });
        await demo.press({ key: 'Enter' });
        await demo.waitFor({ text: 'Book the train' });
      },
    },
  ],
};
```

- One step is one chapter and one caption. Aim for three to seven, each named for what the viewer sees.
- `setup: true` steps run off camera. Put sign-in and sample data there.
- End a step on its result with `waitFor`. Do not guess with `sleep`.
- Use `demo` for what the viewer should see, and `page` (Playwright) for checks and the rest.
- Prefer roles, labels and test ids to class names: `role=button[name="Save"]`.
- Use made-up data. Never put a password or a token in a flow, as `pack` publishes the script.

## 4. Record and watch

```bash
npx autocue record demo.flow.mjs
```

When a step fails it prints why, with a screenshot of the moment. To fix one step without starting over, use `autocue open`, `autocue run demo.flow.mjs`, edit, then `autocue run` to carry on.

Watch the result before you say it works. Look at frames:

```bash
ffmpeg -v error -y -i .autocue/demo.mp4 -vf "fps=1,scale=480:-1,tile=4x4" -frames:v 1 .autocue/sheet.png
```

Check that the captions match the steps, that nothing private shows, and that the result of each step is visible. `autocue trim --report` gives the length of each chapter. `--duration 45-60` aims for a length, and `--voice-over` speaks each step.

Captions are a track, so they are not in those frames: read `.autocue/captions.vtt`. If the video will go somewhere that shows no captions, such as a chat or a pull request, pass `--burn-captions` and send `.autocue/demo-captioned.mp4`.

## 5. Share

```bash
npx autocue pack
```

`pack` needs the flow committed as it was recorded. Commit it and record again, or pass `--allow-dirty` for a draft. `autocue upload` puts the page where others can open it, so ask the person first.
