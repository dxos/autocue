import { assert, describe, test } from 'vitest';

import { encodeKey, signRequest } from './Storage.ts';

describe('Storage', () => {
  test("a signature matches AWS's published example", () => {
    const headers = signRequest({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      headers: { range: 'bytes=0-9' },
      payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      region: 'us-east-1',
      credentials: {
        accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      },
      now: new Date('2013-05-24T00:00:00Z'),
    });
    assert.include(
      headers['authorization'],
      'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });

  test('a key is escaped as S3 escapes it', () => {
    assert.strictEqual(encodeKey("a b/c(1)'+é.mp4"), 'a%20b/c%281%29%27%2B%C3%A9.mp4');
  });
});
