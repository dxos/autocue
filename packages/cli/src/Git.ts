import { Effect } from 'effect';

import { exec } from './Exec.ts';

/** What git prints, or undefined when it fails: not a repository, no such file, no git. */
const git = (cwd: string, ...args: ReadonlyArray<string>) =>
  exec('git', args, { cwd }).pipe(
    Effect.map(({ stdout, code }) => (code === 0 ? stdout.toString('utf8').trimEnd() : undefined)),
    Effect.orElseSucceed(() => undefined),
  );

/** A remote as a page to open: `git@host:owner/repo.git` becomes `https://host/owner/repo`, without any credentials. */
export const remoteUrl = (remote: string): string | undefined => {
  const scp = /^(?:[^@/]+@)?([^:/]+):(?!\/)(.+?)(?:\.git)?\/?$/.exec(remote);
  if (scp) {
    return `https://${scp[1]}/${scp[2]}`;
  }
  const url = URL.parse(remote);
  return url && /^(https?|ssh|git):$/.test(url.protocol)
    ? `https://${url.hostname}${url.pathname.replace(/\.git$/, '').replace(/\/$/, '')}`
    : undefined;
};

export type Checkout = {
  root: string;
  repository?: string | undefined;
  branch?: string | undefined;
  commit: string;
};

/** Whether anyone can read a repository. It asks as a git client that is signed in to nothing, which every host answers. */
export const isPublic = Effect.fn('isPublic')(function* (repository: string | undefined) {
  if (!repository?.startsWith('https://')) {
    return false;
  }
  const url = `${repository.replace(/(\.git)?\/?$/, '.git')}/info/refs?service=git-upload-pack`;
  return yield* Effect.tryPromise((signal) => fetch(url, { signal })).pipe(
    Effect.timeout('10 seconds'),
    Effect.map(
      ({ ok, headers }) =>
        // Some hosts answer with a page to sign in on.
        ok && headers.get('content-type') === 'application/x-git-upload-pack-advertisement',
    ),
    // What cannot be checked is kept back.
    Effect.orElseSucceed(() => false),
  );
});

/** The commit the directory has checked out, or undefined outside a repository or before its first commit. */
export const readCheckout = Effect.fn('readCheckout')(function* (directory: string) {
  const [root, commit] = [
    yield* git(directory, 'rev-parse', '--show-toplevel'),
    yield* git(directory, 'rev-parse', 'HEAD'),
  ];
  if (!root || !commit) {
    return undefined;
  }
  const remote = yield* git(directory, 'remote', 'get-url', 'origin');
  const checkout: Checkout = {
    root,
    commit,
    branch: (yield* git(directory, 'branch', '--show-current')) || undefined,
    repository: remote === undefined ? undefined : remoteUrl(remote),
  };
  return checkout;
});

/** A file as it was at a commit, or undefined when it was not there. `file` is relative to the root. */
export const fileAt = (checkout: Pick<Checkout, 'root' | 'commit'>, file: string) =>
  exec('git', ['show', `${checkout.commit}:${file}`], { cwd: checkout.root }).pipe(
    Effect.map(({ stdout, code }) => (code === 0 ? stdout.toString('utf8') : undefined)),
    Effect.orElseSucceed(() => undefined),
  );

/** Whether a commit has been pushed to `origin`, so that someone else can check it out. */
export const isPushed = ({ root, commit }: Pick<Checkout, 'root' | 'commit'>) =>
  Effect.map(git(root, 'for-each-ref', '--count=1', `--contains=${commit}`, 'refs/remotes/origin'), Boolean);

/** Where a hosting site shows a file at a commit. Undefined for a host whose addresses are not known. */
export const sourceUrl = (repository: string | undefined, commit: string | undefined, file: string) => {
  const host = repository && URL.parse(repository)?.hostname;
  const blob = host === 'github.com' ? 'blob' : host === 'gitlab.com' ? '-/blob' : undefined;
  return blob && commit
    ? `${repository}/${blob}/${commit}/${file.split('/').map(encodeURIComponent).join('/')}`
    : undefined;
};
