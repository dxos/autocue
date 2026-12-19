import { assert, describe, test } from 'vitest';

import { remoteUrl, sourceUrl } from './Git.ts';

describe('Git', () => {
  test('a remote becomes a page, without any credentials in it', () => {
    const expected = 'https://github.com/acme/app';
    for (const remote of [
      'git@github.com:acme/app.git',
      'https://github.com/acme/app.git',
      'https://user:secret@github.com/acme/app',
      'ssh://git@github.com:22/acme/app.git',
    ]) {
      assert.strictEqual(remoteUrl(remote), expected);
    }
    assert.isUndefined(remoteUrl('/srv/git/app.git'));
  });

  test('a file is linked only on a host whose addresses are known', () => {
    assert.strictEqual(
      sourceUrl('https://github.com/acme/app', 'abc', 'a b/c.ts'),
      'https://github.com/acme/app/blob/abc/a%20b/c.ts',
    );
    assert.strictEqual(
      sourceUrl('https://gitlab.com/acme/app', 'abc', 'c.ts'),
      'https://gitlab.com/acme/app/-/blob/abc/c.ts',
    );
    assert.isUndefined(sourceUrl('https://git.acme.dev/app', 'abc', 'c.ts'));
  });
});
