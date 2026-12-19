---
title: Show several people
description: Record two or more browsers side by side.
---

Some features only make sense with more than one person: chat, shared editing, a hand-over. Name the people in `peers`, and each gets a browser of their own, with separate cookies and storage.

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

`peer('Alice')` has every gesture, and that person's Playwright page as `.page`. Plain `demo` acts on the first person.

The recordings start together and are put side by side, each with a name above it. Captions go in a band below, so they cover nobody's screen. Each browser is 1024 by 900 unless you set `viewport`.

## Open someone later

Everyone's app opens before the first step. If one person joins by a link in the middle, leave them out of `boot`, and send them there yourself:

```js
peers: ['Alice', 'Bob'],
boot: ['Alice'],
// Later, in a step:
await peer('Bob').goto({ url: link });
```

## From the shell

```bash
autocue open --peers Alice,Bob
autocue do click text=Share peer=Alice
```

## Compare before and after

To put two videos you already have next to each other, use `compose`:

```bash
autocue compose before.webm after.webm --to both.webm --labels Before,After
```
