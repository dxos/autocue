import { Command } from 'effect/cli';

import { login, logout, publish, unpublish } from './commands/publish.ts';
import { record } from './commands/record.ts';
import { abort, open, perform, run, status, steps, stop } from './commands/session.ts';
import { doctor, init } from './commands/setup.ts';
import { compose, pack, preview, upload } from './commands/share.ts';
import { root } from './commands/shared.ts';
import { trim, voices } from './commands/trim.ts';

export const cli = root.pipe(
  Command.withSubcommands([
    { group: 'Set up', commands: [init, doctor] },
    { group: 'Record a flow', commands: [record, steps] },
    { group: 'Drive a session', commands: [open, perform, run, status, abort, stop] },
    { group: 'Edit', commands: [trim, voices, compose] },
    { group: 'Share', commands: [pack, preview, login, publish, unpublish, logout, upload] },
  ]),
);
