---
title: What to ask your agent
description: Prompts to copy, for a first demo, a change to your app, a voice-over and more.
---

Your agent writes the flow and runs the commands, and your prompt decides what the video shows. Copy a prompt from this page, change the words in brackets, and give it to your agent.

The agent needs the Autocue skill first. [Make a demo with your agent](../../start/first-demo/) shows how to install it.

## Make a demo

Say what the viewer should see, in order, and how long the video should be:

```text wrap title="Ask your agent"
Make a demo of this app with Autocue. Show [adding a task, ticking it off, then sharing the list]. Keep it under [30 seconds].
```

If the feature has a spec, name the file and the section. The demo's page then shows the spec beside the video:

```text wrap title="Ask your agent"
Make a demo of [exporting a list] with Autocue. Follow the steps under [Export] in [docs/SPEC.md], and show that spec on the demo's page.
```

If you do not know what to show yet, ask for ideas:

```text wrap title="Ask your agent"
Look through this app, and suggest three short demos for someone who has never seen it. List the steps of each. Do not record anything yet.
```

## Show a change

To show reviewers what a branch does:

```text wrap title="Ask your agent"
Make a demo with Autocue of what this branch changes. Show only what a user can see.
```

To compare it with how the app was:

```text wrap title="Ask your agent"
Record [filtering the list] with Autocue on main and on this branch. Put the two videos side by side, with the labels Before and After.
```

This gives you one video file. It has no page of its own.

## Prepare the app first

Signing in and adding sample data can happen off camera, so the video starts where your story does:

```text wrap title="Ask your agent"
Before the demo starts, add [five tasks, two of them done] off camera. Use made-up names.
```

```text wrap title="Ask your agent"
Sign in off camera, with the account in the environment variables [DEMO_EMAIL] and [DEMO_PASSWORD]. Do not write their values in the flow.
```

Use an account that you made for demos. [Sign-in](../your-app/#sign-in) covers other ways to do it.

## Change the video

Watch the video, then say what to change and where:

```text wrap title="Ask your agent"
Cut the demo to [15 seconds].
```

```text wrap title="Ask your agent"
Stay longer on [the share dialog], so people can read it.
```

```text wrap title="Ask your agent"
Speed up the part where [the report loads], and leave the rest at normal speed.
```

The agent can make the video shorter by cutting pauses. If everything in it moves, it has to leave a step out, so say which one matters least.

## Add a voice-over

```text wrap title="Ask your agent"
Add a voice-over to the demo. For each step, say in one short sentence why it helps.
```

This uses your computer's voice. [Add a voice-over](../voice-over/) shows how to choose another.

## Show several people

For chat, shared editing or a hand-over, name the people and say who does what:

```text wrap title="Ask your agent"
Make a demo with Autocue of two people side by side, [Alice] and [Bob]. [Alice adds a task, and Bob sees it appear].
```

## Make the page and share it

```text wrap title="Ask your agent"
Commit the flow, record it again and make the page.
```

The page stays on your computer until you share it. To put it on autocue.dev:

```text wrap title="Ask your agent"
Publish the demo.
```

The agent shows you what becomes public, and waits for you to agree. [Publish your demo](../../start/publish/) explains what that is.

Some places show no captions, such as a chat or a pull request. Ask for a copy that has them in the picture:

```text wrap title="Ask your agent"
Make a copy of the video with the captions drawn in.
```

## Record it again

When your app has changed:

```text wrap title="Ask your agent"
Record [demo.flow.mjs] again with Autocue. If a step no longer works, fix the flow and tell me what you changed.
```

The **Prompt** tab of a demo's page has a longer one. It names the commit, the flow and the spec, so it also works for someone who was not there the first time.
