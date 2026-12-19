---
title: Your first demo
description: Describe the demo you want, and have your coding agent record it.
---

You describe the demo. Your coding agent explores the app, writes the demo as a script and records it. [Install Autocue](../install/) first.

## 1. Start your app

Use whatever you use now, such as `npm run dev`. Note the address it prints.

## 2. Set up your project

```bash
autocue init http://localhost:3000 --skill .claude/skills
autocue doctor
```

`init` writes `autocue.config.mjs`, which says where your app is, and a small example script. `--skill` writes instructions for your agent into its skills folder. The one above is for Claude Code, so name another folder if your agent looks elsewhere. `doctor` checks that everything is ready.

Add `.autocue/` to your `.gitignore`, as recordings go there.

## 3. Ask for a demo

Say what the viewer should see, in the order they should see it:

> Make a demo of this todo app. Add a few things to a weekend list, tick one off, show just what's done, then share the list. Keep it under 20 seconds.

The agent opens your app, tries the steps and writes them down as a script, called a flow. Then it records the flow and checks the video. You can watch the files appear:

```text
weekend.flow.mjs      The script
.autocue/demo.mp4     The video
```

## 4. Ask for changes

Watch the video, then say what to change. For most things the agent edits the flow and records it again:

- "Start from an empty list."
- "Slow down when the share dialog opens."
- "Add a voice-over."
- "Cut it to 15 seconds."

Commit the flow when you are happy with it. After the app changes, ask for it to be recorded again.

## 5. Make a page

Ask the agent to pack it, or do it yourself:

```bash
autocue pack
autocue preview
```

The page has the video, its chapters, the script, and what it was recorded from. `pack` wants the flow committed as it was recorded, so that anyone who sees the demo can record it again. For a draft, pass `--allow-dirty`.

## Next

- [Set it up for your app](../your-app/), with a dev server, sign-in and a ready signal.
- [Get better demos from an agent](../../guides/agents/).
- [Share the page](../../guides/sharing/).
