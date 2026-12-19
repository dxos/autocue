---
title: Make a demo without an agent
description: Write and record a demo without an agent, in five steps.
---

An agent can [write the script for you](../../start/first-demo/). Writing one yourself is a good way to see how it works, and how to change what an agent wrote. [Install Autocue](../../start/install/) first.

## 1. Start your app

Use whatever you use now, such as `npm run dev`. Note the address it prints.

## 2. Write a config and a flow

```bash
autocue init http://localhost:3000
autocue doctor
```

`init` writes two files. `autocue.config.mjs` says where your app is. `demo.flow.mjs` is the script of the demo, called a flow. `doctor` then checks that the app answers.

Add `.autocue/` to your `.gitignore`, as recordings go there.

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

Each step becomes a chapter, and its name is the caption. `demo` has the gestures: click, type, scroll and [the others](../../reference/gestures/). The last line waits for the result, so the step cannot end before the viewer has seen it.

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

The page has the video, its chapters, the script, and what it was recorded from. `--allow-dirty` is for drafts. Without it, `pack` asks you to commit the flow first, so that anyone who sees the demo can record it again.

## Next

- [Set it up for your app](../your-app/), with a dev server, sign-in and a ready signal.
- [Write better flows](../flows/).
- [Publish it](../../start/publish/#publish-it-without-an-agent).
