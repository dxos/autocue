import { assert, describe, test } from 'vitest';

import { parseSpec } from './Spec.ts';

const markdown = `# Todo

## Planning

- Add a task
  with the keyboard
- Finish a task, then filter

### Later

1. Nothing like a chapter

## Other

- Add a task
`;

const gherkin = `Feature: Todo

  Scenario: Planning
    Given an empty list
    When I add a task
    Then the list has one task

  Scenario: Sharing
    Given a list
`;

describe('Spec', () => {
  test('a Markdown section runs to the next heading of its level, and its items are steps', () => {
    const spec = parseSpec('SPEC.md', markdown, 'planning', ['Finish a task', 'Add a task']);
    assert.strictEqual(spec?.line, 3);
    assert.strictEqual(spec?.lines.at(-1), '1. Nothing like a chapter');
    assert.deepStrictEqual(spec?.steps, [
      { name: 'Add a task', start: 2, end: 3, chapter: 1 },
      { name: 'Finish a task, then filter', start: 4, end: 4, chapter: 0 },
      { name: 'Nothing like a chapter', start: 8, end: 8 },
    ]);
  });

  test('a Gherkin scenario ends at the next one', () => {
    const spec = parseSpec('todo.feature', gherkin, 'Planning', ['I add a task']);
    assert.deepStrictEqual(
      spec?.steps.map(({ name, chapter }) => [name, chapter]),
      [
        ['an empty list', undefined],
        ['I add a task', 0],
        ['the list has one task', undefined],
      ],
    );
    assert.strictEqual(spec?.lines.length, 4);
  });

  test('a chapter shows one step, even when two say the same', () => {
    const spec = parseSpec('SPEC.md', markdown, undefined, ['Add a task']);
    assert.deepStrictEqual(spec?.steps.filter(({ chapter }) => chapter === 0).length, 1);
  });

  test('a missing section is missing, and any other file is shown whole', () => {
    assert.isUndefined(parseSpec('SPEC.md', markdown, 'Nowhere', []));
    assert.deepStrictEqual(parseSpec('notes.txt', 'a\nb\n', undefined, []), {
      line: 1,
      lines: ['a', 'b'],
      steps: [],
    });
  });
});
