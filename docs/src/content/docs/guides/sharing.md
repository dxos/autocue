---
title: The demo page
description: What is on the page, and how to host it yourself or put several demos on it.
---

The demo page plays your video, with its chapters and the script beside it. It is a folder of plain files, called a **bundle**, so you can keep it on your computer, publish it or host it anywhere.

Make it from your last recording, then look at it:

```bash
autocue pack
autocue preview
```

## What is on it

Beside the video there are up to five tabs:

- **Chapters** lists the steps. Click one to jump to it.
- **Spec** shows the document the flow [links to](../flows/#link-it-to-a-spec), and marks the line that is playing.
- **Recording** says when and where the demo was made, at which commit and in which browser. It also has the facts from [your config](../your-app/#say-what-was-recorded).
- **Script** is the source of the flow.
- **Prompt** asks an agent to record the demo again.

Everyone who has the page can read all of it, so check the Script and Recording tabs before you share it.

Captions are on when the page opens, and the page remembers when a viewer turns them off. Press `?` for the keyboard shortcuts. To link to a moment, add the demo's name and the seconds to the address, such as `index.html#plan-your-day:12`.

**Download** has the video and its captions. Pack with `--zip` to offer the whole bundle too.

## Commit the flow first

The page names the commit the demo was recorded at, so that someone else can record it again. `pack` checks that the flow is committed just as it was recorded, and stops if it is not. For a draft, pass `--allow-dirty`.

If the commit is not pushed yet, `pack` warns you. When the repository is on GitHub or GitLab, the page links to the script and the spec at that commit.

## Put several demos on one page

Record each flow into a folder of its own with `--out`, then pack the folders together:

```bash
autocue --out takes/plan record plan.flow.mjs
autocue --out takes/share record share.flow.mjs
autocue pack takes/plan takes/share --to site --title "Todo demos"
```

## Keep it on your computer

You don't have to put the page online. `record`, `pack` and `preview` need no account, and they send nothing to autocue.dev. Open `index.html` in the bundle to watch the demo, even when you are offline.

To give it to one person, send them the folder, or pack with `--zip` and send the zip inside it.

## Publish it on autocue.dev

`autocue publish` puts the page on autocue.dev, where people can like it and comment. You need an Atmosphere account, such as a Bluesky account. [Publish your demo](../../start/publish/) goes through it.

## Host it yourself

Put the folder on any static host, such as the one your docs are on. It needs no server of its own. Safari only plays the video if the host can send part of a file, which most can.

## Upload it to your own bucket

`autocue upload` puts the bundle in a storage bucket and prints its address. It works with Amazon S3, Cloudflare R2, MinIO and others that use the S3 protocol. Describe the bucket in the config:

```ts
upload: {
  endpoint: 'https://<account>.r2.cloudflarestorage.com',
  bucket: 'demos',
  publicUrl: 'https://demos.example.com',
  prefix: 'todo',
},
```

Set the credentials in the environment, as `AUTOCUE_S3_ACCESS_KEY_ID` and `AUTOCUE_S3_SECRET_ACCESS_KEY`. The `AWS_` ones work too. Then upload:

```bash
autocue upload --name plan-your-day
```

`upload` shows the address and the files, and asks before it sends anything. In a script or in CI, nobody can answer, so pass `--yes`. Without it, nothing is uploaded.

If it can open a demo at that address already, `upload` stops. Pass `--replace` to overwrite it.

Autocue does not change who can open the bucket. If the public cannot, `upload` cannot tell that a demo is already there, and it overwrites it. Use a new name each time.
