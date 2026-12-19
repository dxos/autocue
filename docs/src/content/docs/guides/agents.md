---
title: Work with an agent
description: What to ask for, and what a coding agent does with Autocue.
---

Every command works without a terminal to look at, so a coding agent can do the whole job. [Your first demo](../../start/first-demo/) sets it up.

## Ask for what the viewer should see

An agent can find the buttons by itself. What it cannot know is what matters to your viewer, so put that in the prompt:

- **The steps, in order.** "Open a project, filter it by owner, then export it."
- **What to start from.** "Use the sample project." Otherwise it makes up data of its own.
- **The length.** "Keep it under a minute."
- **Who it is for**, if it has a voice-over or captions that should say more than the step.
- **The spec**, if you have one. "Show the steps under Export in docs/SPEC.md." The page then shows the spec beside the video.

## Give it the instructions

Autocue comes with a skill, a file of instructions for agents. Copy it to where your agent looks for skills:

```bash
autocue init --skill .claude/skills
```

For an agent that does not use skills, tell it to read that file. After you update Autocue, delete the file and run the command again, as `init` keeps files that are already there.

## What an agent relies on

- `autocue do` prints JSON. Add `--json` to other commands for the same.
- A command that fails exits with a code other than 0, and says what to do next.
- `autocue do screenshot` saves what the page looks like now, and prints the path.
- `autocue do text` reads the page as text, which costs an agent less than a picture.
- A step that fails leaves a screenshot of that moment, and its path is in the output.

## Record it again later

A demo's page has a **Prompt** tab. It names the commit, the flow and the spec, and asks an agent to record the demo again. Add what only you know with `prompt` in the flow:

```js
prompt: 'Use the sample project, not an empty one.',
```

## Keep secrets out

`pack` puts the flow's source on the page. Read passwords and tokens from the environment, in a setup step. The session listens only on your own computer, and each request needs a token that is kept in a file only you can read.
