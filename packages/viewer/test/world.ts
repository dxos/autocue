import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect, createServer as createPipe } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TestNetworkNoAppView } from '@atproto/dev-env';
import { type Browser, chromium, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';

const BIN = fileURLToPath(new URL('../../cli/dist/bin.js', import.meta.url));
export const BUNDLE = fileURLToPath(new URL('../../../docs/public/demo', import.meta.url));
export const SITE = fileURLToPath(new URL('../../../docs/dist', import.meta.url));
const PASSWORD = 'test-only-password';
const LIKE = 'app.bsky.feed.like';
const POST = 'app.bsky.feed.post';

const handleOf = (name = '') => `${name.toLowerCase()}.test`;

type Strong = { uri: string; cid: string };
type Record_ = Strong & { value: any };

/**
 * A real atproto server, the real Worker and the real CLI, all on this computer. Bluesky's API is the one stand-in. It
 * answers from what is in the accounts, and as it does, so that a like or a reply counts once it is written.
 */
export const makeWorld = async ({ port }: { port?: number } = {}) => {
  const home = mkdtempSync(join(tmpdir(), 'autocue-home-'));
  const dids: Array<string> = [];
  const names = new Map<string, string>();
  /** Posts whose author lets nobody reply. */
  const closed = new Set<string>();
  /** Replies that the author of the first post hid. */
  const hidden = new Set<string>();
  /** By the address of a post, or the DID of an account. */
  const labels = new Map<string, string>();
  const labelsOf = (subject: string) => (labels.has(subject) ? [{ val: labels.get(subject) }] : []);
  /** Posts that moderators took down. */
  const takenDown = new Set<string>();
  let network: TestNetworkNoAppView;

  const records = async (collection: string): Promise<ReadonlyArray<Record_ & { did: string }>> => {
    const agent = network.pds.getAgent();
    const found = await Promise.all(
      dids.map(async (did) => {
        const { data } = await agent.com.atproto.repo.listRecords({ repo: did, collection, limit: 100 });
        return data.records.map((record) => ({ ...record, did }));
      }),
    );
    return found.flat();
  };
  const profile = (did: string) => ({
    did,
    handle: handleOf(names.get(did)),
    displayName: names.get(did),
    labels: labelsOf(did),
  });
  const view = (post: Record_ & { did: string }, all: Awaited<ReturnType<typeof read>>, viewer?: string) => {
    const likes = all.likes.filter(({ value }) => value.subject.uri === post.uri);
    const own = likes.find(({ did }) => did === viewer);
    return {
      uri: post.uri,
      cid: post.cid,
      author: profile(post.did),
      record: post.value,
      likeCount: likes.length,
      replyCount: all.posts.filter(({ value }) => value.reply?.parent.uri === post.uri).length,
      indexedAt: post.value.createdAt,
      labels: labelsOf(post.uri),
      ...(viewer
        ? {
            viewer: {
              ...(own ? { like: own.uri } : {}),
              ...(closed.has(post.uri) ? { replyDisabled: true } : {}),
            },
          }
        : {}),
    };
  };
  const read = async () => {
    const [posts, likes] = await Promise.all([records(POST), records(LIKE)]);
    return { posts: posts.filter(({ uri }) => !takenDown.has(uri)), likes };
  };
  const appView = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const token = request.headers.authorization?.split(' ')[1]?.split('.')[1];
      const viewer: string | undefined = token
        ? JSON.parse(Buffer.from(token, 'base64url').toString()).iss.split('#')[0]
        : undefined;
      const all = await read();
      const thread = (post: Record_ & { did: string }): object => ({
        $type: 'app.bsky.feed.defs#threadViewPost',
        post: view(post, all, viewer),
        replies: all.posts.filter(({ value }) => value.reply?.parent.uri === post.uri).map(thread),
      });
      const answer = (): object | undefined => {
        switch (url.pathname.split('/').at(-1)) {
          case 'app.bsky.actor.getProfile':
            return profile(url.searchParams.get('actor') ?? '');
          case 'app.bsky.actor.searchActorsTypeahead': {
            const query = url.searchParams.get('q') ?? '';
            return {
              actors: [...names]
                .filter(([, name]) => handleOf(name).startsWith(query))
                .map(([did]) => profile(did)),
            };
          }
          case 'com.atproto.identity.resolveHandle': {
            const [did] =
              [...names].find(([, name]) => handleOf(name) === url.searchParams.get('handle')) ?? [];
            return did ? { did } : undefined;
          }
          case 'app.bsky.feed.getPosts': {
            const uris = url.searchParams.getAll('uris');
            // It refuses them all for one that cannot be a post.
            if (!uris.every((uri) => /\/[2-7a-z]{13}$/.test(uri))) {
              return undefined;
            }
            return {
              posts: all.posts.filter(({ uri }) => uris.includes(uri)).map((post) => view(post, all, viewer)),
            };
          }
          case 'app.bsky.feed.getPostThread': {
            const root = all.posts.find(({ uri }) => uri === url.searchParams.get('uri'));
            return root && { thread: thread(root), threadgate: { record: { hiddenReplies: [...hidden] } } };
          }
        }
      };
      const body = answer();
      response.writeHead(body ? 200 : 400, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body ?? { error: 'NotFound' }));
    })().catch((error) => {
      response.writeHead(500);
      response.end(String(error));
    });
  });
  const appViewPort = await new Promise<number>((resolve) =>
    appView.listen(0, '127.0.0.1', () => {
      const address = appView.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    }),
  );
  const appViewUrl = `http://127.0.0.1:${appViewPort}`;

  let browser: Browser;
  [network, browser] = await Promise.all([
    TestNetworkNoAppView.create({
      pds: { bskyAppViewUrl: appViewUrl, bskyAppViewDid: 'did:web:api.bsky.app' },
    }),
    chromium.launch(),
  ]);

  const account = async (name: string) => {
    const { data } = await network.pds.getAgent().createAccount({
      handle: handleOf(name),
      email: `${name.toLowerCase()}@example.com`,
      password: PASSWORD,
    });
    dids.push(data.did);
    names.set(data.did, name);
    return data.did;
  };
  const agentOf = async (identifier: string) => {
    const agent = network.pds.getAgent();
    await agent.login({ identifier, password: PASSWORD });
    return agent;
  };
  const blocked = await account('Mallory');
  const worker = createTestHarness({
    workers: [
      {
        configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
        vars: { PLC_URL: network.plc.url, APPVIEW_URL: appViewUrl, BLOCKED: [blocked] },
      },
    ],
  });
  const { url } = await worker.listen();
  // The harness takes whichever port is free. Someone looking at the site needs one that stays.
  const pipe = createPipe((from) => {
    const to = connect(Number(url.port), url.hostname);
    from.on('error', () => to.destroy()).pipe(to);
    to.on('error', () => from.destroy()).pipe(from);
  });
  if (port) {
    await new Promise<void>((resolve) => pipe.listen(port, '127.0.0.1', resolve));
  }
  /** By number, as an atproto server lets no site named `localhost` sign anyone in. */
  const site = `http://127.0.0.1:${port ?? url.port}`;

  /** Runs the CLI. `onMessage` is given all that it has said on stderr so far. */
  const run = (args: ReadonlyArray<string>, onMessage?: (text: string) => void) =>
    new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
      const child = spawn(process.execPath, [BIN, ...args], {
        env: {
          ...process.env,
          XDG_CONFIG_HOME: home,
          AUTOCUE_PLC_URL: network.plc.url,
          AUTOCUE_VIEWER_URL: site,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (data) => (stdout += data));
      child.stderr.on('data', (data) => {
        stderr += data;
        onMessage?.(stderr);
      });
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });

  /** Fills in the account's own sign-in page. */
  const authorize = async (page: Page, answer: string) => {
    await page.locator('input[type=password]').fill(PASSWORD);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: answer }).click();
  };
  const signIn = async (did: string, answer = 'Authorize') => {
    const page = await browser.newPage();
    const address = Promise.withResolvers<string>();
    const done = run(['login', did, '--no-browser'], (text) => {
      const url = /http\S+(?=\n)/.exec(text)?.[0];
      if (url) {
        address.resolve(url);
      }
    });
    await page.goto(await address.promise);
    await authorize(page, answer);
    const result = await done;
    await page.close();
    return result;
  };

  return {
    account,
    agentOf,
    authorize,
    blocked,
    browser,
    closed,
    hidden,
    home,
    labels,
    run,
    signIn,
    site,
    takenDown,
    close: async () => {
      await Promise.all([worker.close(), browser.close(), network.close()]);
      appView.close();
      pipe.close();
      rmSync(home, { recursive: true, force: true });
    },
  };
};
export type World = Awaited<ReturnType<typeof makeWorld>>;
