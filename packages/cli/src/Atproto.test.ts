import { assert, describe, test } from 'vitest';

import { grants } from './Atproto.ts';
import { BLUESKY_SCOPE, SCOPE } from './ClientMetadata.ts';

const demos = 'place.wisp.fs';
const posts = 'app.bsky.feed.post';

describe('what a sign-in allows', () => {
  test('one from before autocue could delete still publishes', () => {
    const scope = 'atproto repo:place.wisp.fs?action=create&action=update blob:*/*';
    assert.isTrue(grants(scope, { collection: demos, action: 'create' }));
    assert.isFalse(grants(scope, { collection: demos, action: 'delete' }));
  });

  test('naming no actions allows them all, for that collection only', () => {
    assert.isTrue(grants('atproto repo:place.wisp.fs blob:*/*', { collection: demos, action: 'delete' }));
    assert.isFalse(
      grants('atproto repo:app.bsky.feed.post blob:*/*', { collection: demos, action: 'delete' }),
    );
  });

  test('posting is asked for apart from publishing', () => {
    assert.isFalse(grants(SCOPE, { collection: posts, action: 'create' }));
    assert.isTrue(grants(BLUESKY_SCOPE, { collection: posts, action: 'create' }));
    assert.isTrue(grants(BLUESKY_SCOPE, { collection: demos, action: 'delete' }));
  });
});
