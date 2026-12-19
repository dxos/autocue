import { Effect } from 'effect';
import { assert, describe, test } from 'vitest';

import { postText } from './Bluesky.ts';

const url = 'https://demo.autocue.dev/alice.test/plan/';
const linked = ({ text, facets }: Effect.Success<ReturnType<typeof postText>>) => {
  const { byteStart, byteEnd } = facets[0]!.index;
  return Buffer.from(text).subarray(byteStart, byteEnd).toString();
};
const length = (text: string) => [...new Intl.Segmenter().segment(text)].length;

describe('the text of a Bluesky post', () => {
  test('has the title, the description and a link, wherever the bytes fall', async () => {
    const post = await Effect.runPromise(postText({ title: 'Café 👩‍👩‍👧', description: 'Plan it.', url }));
    assert.strictEqual(post.text, 'Café 👩‍👩‍👧\n\nPlan it.\n\ndemo.autocue.dev/alice.test/plan');
    assert.strictEqual(linked(post), 'demo.autocue.dev/alice.test/plan');
    assert.strictEqual(post.facets[0]?.features[0]?.uri, url);
  });

  test('a long description is cut, and text written for the post is refused instead', async () => {
    const long = 'é'.repeat(400);
    const post = await Effect.runPromise(postText({ title: 'Plan', description: long, url }));
    assert.strictEqual(length(post.text), 300);
    assert.strictEqual(linked(post), 'demo.autocue.dev/alice.test/plan');
    const error = await Effect.runPromise(Effect.flip(postText({ title: 'Plan', text: long, url })));
    assert.match(error.message, /134 characters too long/);
  });
});
