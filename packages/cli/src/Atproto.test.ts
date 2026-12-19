import { assert, describe, test } from 'vitest';

import { grants } from './Atproto.ts';

describe('what a sign-in allows', () => {
  test('one from before autocue could delete still publishes', () => {
    const scope = 'atproto repo:place.wisp.fs?action=create&action=update blob:*/*';
    assert.isTrue(grants(scope, 'create'));
    assert.isFalse(grants(scope, 'delete'));
  });

  test('naming no actions allows them all, for that collection only', () => {
    assert.isTrue(grants('atproto repo:place.wisp.fs blob:*/*', 'delete'));
    assert.isFalse(grants('atproto repo:app.bsky.feed.post blob:*/*', 'delete'));
  });
});
