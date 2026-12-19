import { assert, describe, test } from 'vitest';

import { parseMedia } from './Ffmpeg.ts';

describe('Ffmpeg', () => {
  test('size and length come from what ffmpeg prints about a file', () => {
    const log = `Input #0, mov,mp4, from 'demo.mp4':
  Duration: 00:01:05.50, start: 0.000000, bitrate: 295 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 2880x1800 [SAR 1:1 DAR 8:5], 25 fps
  Stream #0:1(und): Audio: aac (LC), 48000 Hz, mono`;
    assert.deepStrictEqual(parseMedia(log), { seconds: 65.5, width: 2880, height: 1800, hasAudio: true });
    assert.deepStrictEqual(parseMedia('demo.mp4: No such file'), { hasAudio: false });
  });
});
