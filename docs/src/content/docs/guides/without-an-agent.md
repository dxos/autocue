---
title: Make a demo without an agent
description: Write a flow yourself and record it, in five steps.
---

An agent can [make the whole demo for you](../../start/first-demo/). In this guide, we do it manually: write a small script, record it and make the page. You also learn enough to change what an agent wrote.

[Install Autocue](../../start/install/) first.

## 1. Start your app

Start it the way you always do, such as `npm run dev`. Note the address it prints.

## 2. Write a config and a flow

Run these in your project, with your app's address:

```bash
autocue init http://localhost:3000
autocue doctor
```

`init` writes two files. `autocue.config.mjs` says where your app is. `demo.flow.mjs` is the script of the demo, called a **flow**. `doctor` then checks that your app answers.

Recordings go in `.autocue/`, so add that to your `.gitignore`.

## 3. Change the flow

Open `demo.flow.mjs` and have it do something in your app. This flow adds a task to a todo list:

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

`demo` has the gestures: click, type, scroll and [the others](../../reference/gestures/). Each step becomes a chapter, and its name is the caption.

The `waitFor` line matters most. It holds the step until the new task shows, so the viewer sees the result.

## 4. Record it

```bash
autocue record demo.flow.mjs
```

```text
✓ 1/1 Add a task
recorded 5.2s, and made a demo of 4.6s: /you/app/.autocue/demo.mp4
```

Open the video. If a step fails, Autocue prints why and saves a screenshot of that moment.

## 5. Make a page

```bash
autocue pack --allow-dirty
autocue preview
```

The page has the video, its chapters, the script, and what it was recorded from. `--allow-dirty` is for drafts. Without it, `pack` asks you to commit the flow first, so that others can record the same demo.

## Next

- [Write a flow](../flows/) covers setup steps, captions and flows that work every time.
- [Set it up for your app](../your-app/) covers dev servers and sign-in.
- [Publish your demo](../../start/publish/#publish-it-without-an-agent) puts it on autocue.dev.
