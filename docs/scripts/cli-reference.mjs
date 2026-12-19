// Writes the commands page from the CLI's own help, so that it cannot say anything else.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../../packages/cli/dist/bin.js', import.meta.url));
const help = (...command) =>
  execFileSync(process.execPath, [bin, ...command, '--help'], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });

/** The sections of a help text, by heading. */
const sections = (text) =>
  Object.fromEntries(
    text
      .split(/^(?=[A-Z][A-Z ]+$)/m)
      .filter((part) => part.trim())
      .map((part) => {
        const [heading, ...lines] = part.trimEnd().split('\n');
        return [heading, lines.map((line) => line.replace(/^ {2}/, '')).join('\n')];
      }),
  );
const block = (text, language = 'text') => `\`\`\`${language}\n${text.trimEnd()}\n\`\`\``;

/** `--port integer    Port to serve on` as rows of a table. */
const table = (heading, text) =>
  [
    `| ${heading} | What it does |`,
    '| --- | --- |',
    ...text.split('\n').map((line) => {
      const [name, ...rest] = line.trim().split(/ {2,}/);
      return `| \`${name}\` | ${rest.join(' ').replaceAll('|', '\\|')} |`;
    }),
  ].join('\n');

const root = help();
// Commands are listed as `  name    What it does`, under the name of their group and a colon.
const groups = root
  .split(/^(?=\S.*:$)/m)
  .slice(1)
  .map((part) => {
    const [title, ...lines] = part.split('\n');
    return {
      title: title.slice(0, -1),
      commands: lines.flatMap((line) => /^ {2}([a-z]+) {2,}\S/.exec(line)?.[1] ?? []),
    };
  });
if (groups.flatMap(({ commands }) => commands).length < 10) {
  throw new Error('the help text has changed shape, and no commands were found in it');
}

const command = (name) => {
  const { DESCRIPTION, USAGE, ARGUMENTS, FLAGS, EXAMPLES } = sections(help(name));
  return [
    `### ${name}`,
    `${DESCRIPTION.trim()}.`,
    block(USAGE),
    ...(ARGUMENTS ? [table('Argument', ARGUMENTS)] : []),
    ...(FLAGS ? [table('Flag', FLAGS)] : []),
    ...(EXAMPLES ? [block(EXAMPLES, 'bash')] : []),
  ].join('\n\n');
};

const shared = sections(help('record'))['INHERITED FLAGS'];
writeFileSync(
  new URL('../src/content/docs/reference/commands.md', import.meta.url),
  [
    '---\ntitle: Commands\ndescription: Every command and flag.\neditUrl: false\n---',
    'This page is made from the output of `autocue <command> --help`.',
    'Every command takes these flags:',
    table('Flag', shared),
    ...groups.map(({ title, commands }) => [`## ${title}`, ...commands.map(command)].join('\n\n')),
    '## Completions',
    '`autocue --completions zsh` prints a completion script for your shell. It knows `bash`, `zsh`, `fish` and `powershell`.',
  ].join('\n\n') + '\n',
);
