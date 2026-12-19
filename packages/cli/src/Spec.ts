import type { SpecStep } from './Manifest.ts';

/**
 * Finds the part of a specification that a demo shows, and which chapter shows each of its steps. Reads Markdown, where
 * a section is under a heading and its list items are steps, and Gherkin, where a section is a scenario. Any other file
 * is shown whole.
 */

export type ParsedSpec = { line: number; lines: ReadonlyArray<string>; steps: ReadonlyArray<SpecStep> };

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

type Section = { name: string; start: number; end: number };

const markdownSections = (lines: ReadonlyArray<string>): ReadonlyArray<Section> => {
  let fenced = false;
  const headings = lines.flatMap((line, start) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
    }
    const heading = fenced ? undefined : /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    return heading?.[1] && heading[2] ? [{ level: heading[1].length, name: heading[2], start }] : [];
  });
  return headings.map(({ level, name, start }, index) => ({
    name,
    start,
    end: headings.slice(index + 1).find((next) => next.level <= level)?.start ?? lines.length,
  }));
};

const SCENARIO = /^\s*(?:Scenario(?: Outline| Template)?|Example|Background|Feature|Rule)\s*:\s*(.*)$/;

const gherkinSections = (lines: ReadonlyArray<string>): ReadonlyArray<Section> => {
  const headers = lines.flatMap((line, start) => {
    const match = SCENARIO.exec(line);
    return match ? [{ name: match[1] ?? '', start }] : [];
  });
  return headers.map(({ name, start }, index) => ({
    name,
    start,
    end: headers[index + 1]?.start ?? lines.length,
  }));
};

const stepStarts = (lines: ReadonlyArray<string>, gherkin: boolean) => {
  const pattern = gherkin
    ? /^\s*(?:Given|When|Then|And|But|\*)\s+(.+)$/
    : /^(?:[-*+]|\d+[.)])\s+(?:\[[ x]\]\s+)?(.+)$/i;
  return lines.flatMap((line, start) => {
    const match = pattern.exec(line);
    return match?.[1] ? [{ name: match[1].trim(), start }] : [];
  });
};

/** Pairs steps and chapters that say the same thing, or of which one contains the other. Each chapter is used once. */
const matchChapters = (names: ReadonlyArray<string>, chapters: ReadonlyArray<string>) => {
  const used = new Set<number>();
  return names.map((name) => {
    const step = words(name);
    const free = (test: (chapter: string) => boolean) =>
      chapters.findIndex(
        (chapter, index) => !used.has(index) && words(chapter) !== '' && test(words(chapter)),
      );
    const same = free((chapter) => chapter === step);
    const found = same >= 0 ? same : free((chapter) => step.includes(chapter) || chapter.includes(step));
    if (found < 0) {
      return undefined;
    }
    used.add(found);
    return found;
  });
};

/** Undefined when the file has no such section. */
export const parseSpec = (
  file: string,
  source: string,
  section: string | undefined,
  chapters: ReadonlyArray<string>,
): ParsedSpec | undefined => {
  const all = source.split(/\r?\n/);
  const gherkin = file.endsWith('.feature');
  const markdown = /\.(md|mdx|markdown)$/.test(file);
  const sections = gherkin ? gherkinSections(all) : markdown ? markdownSections(all) : [];
  const wanted =
    section === undefined ? undefined : sections.find(({ name }) => words(name) === words(section));
  if (section !== undefined && !wanted) {
    return undefined;
  }
  const start = wanted?.start ?? 0;
  const lines = all.slice(start, wanted?.end);
  while (lines.length > 0 && lines.at(-1)?.trim() === '') {
    lines.pop();
  }
  const starts = gherkin || markdown ? stepStarts(lines, gherkin) : [];
  const matches = matchChapters(
    starts.map(({ name }) => name),
    chapters,
  );
  return {
    line: start + 1,
    lines,
    steps: starts.map(({ name, start }, index) => {
      // To the next step, less the blank lines and headings between them.
      let end = start;
      for (let line = start + 1; line < (starts[index + 1]?.start ?? lines.length); line++) {
        const text = lines[line] ?? '';
        if (/^#{1,6}\s/.test(text)) {
          break;
        }
        if (/^\s+\S/.test(text)) {
          end = line;
        }
      }
      const chapter = matches[index];
      return { name, start, end, ...(chapter === undefined ? {} : { chapter }) };
    }),
  };
};
