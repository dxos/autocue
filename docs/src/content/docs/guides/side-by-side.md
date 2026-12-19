---
title: Record several people
description: Show a chat, shared editing or a hand-over, with a browser for each person.
---

Chat, shared editing and hand-overs only make sense when you see more than one person. Name the people in `peers`, and Autocue gives each one a browser with its own cookies and storage. The browsers are recorded together and shown side by side.

In this flow, Alice adds a task and Bob sees it appear:

```js
export default {
  title: 'Plan it together',
  url: '/?list=weekend',
  peers: ['Alice', 'Bob'],
  steps: [
    {
      name: 'Alice adds a task',
      run: async ({ peer }) => {
        await peer('Alice').type({ selector: '[name=title]', value: 'Pack the tent' });
        await peer('Alice').press({ key: 'Enter' });
        await peer('Bob').waitFor({ text: 'Pack the tent' });
      },
    },
  ],
};
```

`peer('Alice')` has every [gesture](../../reference/gestures/), and Alice's Playwright page as `.page`. Plain `demo` acts for the first person in the list.

Each name shows above that person's browser, and a title card goes across all of them. A browser is 1024 by 900 unless you set `viewport`.

## Open someone later

By default, everyone's app opens before the first step. When one person joins halfway, by a link for example, list only the others in `boot`. Then send that person to the link in a step:

```js
peers: ['Alice', 'Bob'],
boot: ['Alice'],
// Later, in a step:
await peer('Bob').goto({ url: link });
```

## Do it from the shell

A [session](../sessions/) can have several people too. Say who acts with `peer`:

```bash
autocue open --peers Alice,Bob
autocue do click text=Share peer=Alice
```

## Compare before and after

`compose` puts videos you already have next to each other. Use it to show what a change did:

```bash
autocue compose before.webm after.webm --to both.webm --labels Before,After
```
