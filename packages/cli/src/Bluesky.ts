import { Clock, Effect, Random } from 'effect';

import { fail } from './AutocueError.ts';
import type { BundledDemo } from './Manifest.ts';
import type { Blob } from './Wisp.ts';

/** A Bluesky post that plays a published demo, and links to its page. */

export const POST_COLLECTION = 'app.bsky.feed.post';

const DIGITS = '234567abcdefghijklmnopqrstuvwxyz';
/** A key for a record that is yet to be written, in the form that atproto gives a post: when it was made, sortable. */
export const tid = Effect.gen(function* () {
  const now = BigInt(yield* Clock.currentTimeMillis) * 1_000n;
  const clock = BigInt(yield* Random.nextIntBetween(0, 1_024));
  let left = (now << 10n) | clock;
  let key = '';
  while (key.length < 13) {
    key = `${DIGITS[Number(left & 31n)]}${key}`;
    left >>= 5n;
  }
  return key;
});

const MAX_CHARACTERS = 300;
const MAX_BYTES = 3_000;

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text).length;
/** As Bluesky counts them: an emoji is one, however many code points it has. */
const characters = (text: string) => Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);

const shorten = (text: string, room: number) => {
  const all = characters(text);
  return all.length <= room
    ? text
    : `${all
        .slice(0, room - 1)
        .join('')
        .trimEnd()}…`;
};

/** The words of a post, then the demo's address as a link. Only words that nobody wrote for it are cut to fit. */
export const postText = Effect.fnUntraced(function* (options: {
  title: string;
  description?: string | undefined;
  text?: string | undefined;
  url: string;
}) {
  const { title, description, url } = options;
  const shown = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const room = MAX_CHARACTERS - characters(`\n\n${shown}`).length;
  const words = options.text?.trim() || shorten([title, description].filter(Boolean).join('\n\n'), room);
  const text = `${words}\n\n${shown}`;
  const over = characters(words).length - room;
  if (over > 0) {
    return yield* fail(
      `the text is ${over} characters too long for a Bluesky post, which has room for ${room} beside the link`,
    );
  }
  if (bytes(text) > MAX_BYTES) {
    return yield* fail('the text is too long for a Bluesky post');
  }
  return {
    text,
    facets: [
      {
        index: { byteStart: bytes(`${words}\n\n`), byteEnd: bytes(text) },
        features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }],
      },
    ],
  };
});

export const makePost = (options: {
  words: Effect.Success<ReturnType<typeof postText>>;
  demo: BundledDemo;
  video: Blob;
  captions?: Blob | undefined;
  createdAt: Date;
}) => {
  const { words, demo, video, captions, createdAt } = options;
  return {
    $type: POST_COLLECTION,
    ...words,
    embed: {
      $type: 'app.bsky.embed.video',
      video,
      alt: demo.description ?? demo.title,
      aspectRatio: { width: Math.round(demo.width), height: Math.round(demo.height) },
      // Bluesky takes captions of this type and size only. The video is worth posting without them.
      ...(captions?.mimeType === 'text/vtt' && captions.size <= 20_000
        ? { captions: [{ lang: 'en', file: captions }] }
        : {}),
    },
    createdAt: createdAt.toISOString(),
  };
};
