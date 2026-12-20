---
name: autocue
description: Record a demo video of a web app with the autocue CLI, from a script or one gesture at a time. Use when asked to demo a feature, record a walkthrough, show a UI change working, or add a voice-over or captions to a recording of an app in a browser. Not for checking that something passes: write a test for that.
---

# Autocue

Autocue drives a real browser and records it. You explore the app first, write down what worked as a flow, then record the flow.

## 1. Check

```bash
npx autocue doctor
```

Fix what it reports. With no `autocue.config.*`, run `npx autocue init <url>` first. If the app is not running, set `serve: { command: 'npm start' }` in the config, and Autocue starts and stops it. `ready: 'main'` is a selector that shows once the app has loaded.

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

`open` returns once the app is ready, and leaves the browser running. A new take moves the last video to `.autocue/previous`, and a recording that was never trimmed to `.autocue/untrimmed`. Read the screenshot: its path is printed. `text` and `count` read the page for less. Each session starts with an empty browser, unless the config or `--profile` says otherwise. Run `stop` when you are done. A session with nothing happening ends by itself after 30 minutes.

These take a target, which is `selector` or `text`, and may have `exact` and `timeout`:

| Gesture                  | Other inputs                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| `click`                  | `button`, `double`                                                                            |
| `type`, `fill`           | `value`. `type` clicks the field and adds to it key by key. `fill` replaces the value at once |
| `hover`, `count`, `text` |                                                                                               |
| `scroll`                 | `by`, in pixels. A negative number scrolls up                                                 |
| `waitFor`                | `state`: `visible`, `hidden`, `attached`, `detached`                                          |

These do not: `press` (`key`), `goto` (`url`), `drag` (`from`, `to`), `screenshot` (`name`, `fullPage`), `eval` (`expr`), `speed` (`factor`) and `sleep` (`ms`). A flow has the same gestures with the same inputs.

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
- A step lasts at least as long as its caption takes to read, about 1.5 to 4 seconds. Set `pace: 2000` on one to hold its result for that many milliseconds.
- `title` opens the video with a title card of a few seconds. Leave it out of a very short demo. The page is then named after the flow's file.
- Use `demo` for what the viewer should see, and `page` (Playwright) for checks and the rest. Playwright calls need whole addresses, and give up after 5 seconds unless you pass `timeout`.
- Prefer roles, labels and test ids to class names: `role=button[name="Save"]`.
- Use made-up data. Never put a password or a token in a flow, as `pack` publishes the script.

For a demo of several people, such as a chat, name them in the flow: `peers: ['Alice', 'Bob']`. Each gets a browser, shown side by side, and a step acts for one with `peer('Alice').click(...)`, where `run` gets `{ peer }`. Wait for the result in the other one's browser.

To compare two versions of the app, record each with its own `--out`, then run `npx autocue compose before.mp4 after.mp4 --to both.webm --labels Before,After`.

## 4. Record and watch

```bash
npx autocue record demo.flow.mjs
```

When a step fails it prints why, with a screenshot of the moment. To fix one step without starting over, use `autocue open`, `autocue run demo.flow.mjs`, edit, then `autocue run` to carry on. The failed try stays in that recording, so finish with `autocue record`.

Watch the result before you say it works. This puts one frame a second in a picture, for up to a minute:

```bash
ffmpeg -v error -y -i .autocue/demo.mp4 -vf "fps=1,scale=480:-1,tile=4x15" -frames:v 1 .autocue/sheet.png
```

Check that the captions match the steps, that nothing private shows, and that the result of each step is visible. `autocue trim --report` gives the length of each chapter. `--duration 45-60` shortens or lengthens pauses to aim for a length. It cannot shorten motion, or add a pause that was not recorded. `--voice-over` speaks each step.

Captions are a track, so they are not in those frames: read `.autocue/captions.vtt`. If the video will go somewhere that shows no captions, such as a chat or a pull request, pass `--burn-captions` and send `.autocue/demo-captioned.mp4`.

## 5. Share

```bash
npx autocue pack
```

`pack` needs the flow committed as it was recorded. Commit it and record again, or pass `--allow-dirty` for a draft. A draft that is published leaves the script out. To put the page where others can open it, ask the person first, every time:

```bash
npx autocue publish         # shows what it would publish, and stops there
npx autocue publish --yes   # publishes it at autocue.dev, from their Atmosphere account
npx autocue upload          # or shows what it would send to the bucket in the config
npx autocue upload --yes    # sends it
```

`publish` also makes a Bluesky post with the video, and lists the demo on autocue.dev/explore, where people can like it and comment. Run it without `--yes` first. Show the person what it prints, with the exact words of the post. It says whether the script and how the demo was recorded become public too. They stay out if the project's repository is private, or the script is not in a pushed commit. Run it with `--yes` only after they agree to that. If they want other words, pass them with `--text`; the link is added for you. If they want no post, use `--unlisted`: the page gets an address, with no post, no comments and no place on Explore.

If it says to sign in, ask for their handle and run `npx autocue login <handle>`. It opens their browser and waits up to 10 minutes for them to sign in there. Never ask for their password.

A published demo cannot be changed. To replace one, delete it and publish again. Do that only when the person asks for that demo to be deleted or replaced. `npx autocue unpublish <name>` shows what it would delete, and stops there. Show them that. The post goes too, with the likes and comments, and nothing brings them back. Run it with `--yes` only after they agree.
