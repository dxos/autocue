import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXAMPLE = fileURLToPath(new URL('../../../examples/todo/', import.meta.url));
const BIN = fileURLToPath(new URL('../dist/bin.js', import.meta.url));

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port')),
      );
    });
  });

/** Runs the built CLI against the example app, on a port and in a directory of this workspace's own. `code` is settings that are not data. */
export const makeWorkspace = async (config: Record<string, unknown> = {}, code = '') => {
  const directory = mkdtempSync(join(tmpdir(), 'autocue-e2e-'));
  const port = await freePort();
  const file = join(directory, 'autocue.config.ts');
  writeFileSync(
    file,
    `export default { ...${JSON.stringify({
      url: `http://127.0.0.1:${port}`,
      serve: { command: `PORT=${port} node serve.mjs`, cwd: EXAMPLE },
      ready: 'form',
      viewport: { width: 800, height: 600 },
      scale: 1,
      cadence: 100,
      dwell: 100,
      ...config,
    })}, ${code} };`,
  );
  const out = join(directory, 'take');
  const run = (...args: ReadonlyArray<string>) =>
    new Promise<{ code: number; stdout: string; stderr: string }>((resolve) =>
      execFile(
        process.execPath,
        [BIN, '--config', file, '--out', out, ...args],
        {
          cwd: directory,
          env: { ...process.env, AUTOCUE_S3_ACCESS_KEY_ID: 'id', AUTOCUE_S3_SECRET_ACCESS_KEY: 'secret' },
        },
        (error, stdout, stderr) =>
          resolve({ code: typeof error?.code === 'number' ? error.code : error ? 1 : 0, stdout, stderr }),
      ),
    );
  return {
    directory,
    out,
    run,
    /** Runs a command that has to succeed, and returns what it printed. */
    ok: async (...args: ReadonlyArray<string>) => {
      const { code, stdout, stderr } = await run(...args);
      if (code !== 0) {
        throw new Error(`autocue ${args.join(' ')} exited ${code}\n${stdout}${stderr}`);
      }
      return stdout;
    },
    dispose: async () => {
      await run('stop');
      rmSync(directory, { recursive: true, force: true });
    },
  };
};
export type Workspace = Awaited<ReturnType<typeof makeWorkspace>>;

/** The colour a video shows at a moment and a point, as [red, green, blue]. */
export const pixelOf = async (video: string, seconds: number, x: number, y: number) =>
  new Promise<[number, number, number]>((resolve, reject) =>
    execFile(
      'ffmpeg',
      [
        '-v',
        'error',
        '-ss',
        String(seconds),
        '-i',
        video,
        '-frames:v',
        '1',
        '-vf',
        `format=rgb24,crop=1:1:${x}:${y}`,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-',
      ],
      { encoding: 'buffer' },
      (error, stdout) =>
        error ? reject(error) : resolve([stdout[0] ?? -1, stdout[1] ?? -1, stdout[2] ?? -1]),
    ),
  );
