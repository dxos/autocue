import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, describe, onTestFinished, test } from 'vitest';

import { zip } from './Zip.ts';

describe('Zip', () => {
  test('another program can read the archive', () => {
    const directory = mkdtempSync(join(tmpdir(), 'autocue-zip-'));
    onTestFinished(() => rmSync(directory, { recursive: true }));
    const data = new Uint8Array(100_000).map((_, index) => index % 251);
    writeFileSync(
      join(directory, 'a.zip'),
      zip([
        { name: 'index.html', data: Buffer.from('hello') },
        { name: 'demo/caf\u00e9.bin', data },
      ]),
    );
    // Python, as `unzip` is missing from many systems and Node cannot read one.
    execFileSync('python3', ['-m', 'zipfile', '-e', 'a.zip', 'out'], { cwd: directory });
    assert.strictEqual(readFileSync(join(directory, 'out/index.html'), 'utf8'), 'hello');
    assert.deepStrictEqual(new Uint8Array(readFileSync(join(directory, 'out/demo/caf\u00e9.bin'))), data);
  });
});
