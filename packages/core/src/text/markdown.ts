// Text and sticky notes keep compact Markdown in `text` (the spec's "Teks kaya"). Until rich text
// arrives (M3), blocks are typed and drawn as plain text: what is typed is escaped on the way in,
// so it stays literal once Markdown is read, and markers already in a document are dropped on the
// way out, so only the words show.

/** A line that would be read as a list item: checklist, bullet or number. */
const LIST = /^(?:[\u2610\u2611]\s?|\u2022\s?|\d{1,3}\.\s)/;
/** A line that would be read as a heading. */
const HEADING = /^#{1,4} /;

/** Plain text as compact Markdown that reads back as the same text. */
export function plainToMarkdown(plain: string): string {
  return plain
    .split('\n')
    .map((line) => {
      const body = line.replace(/[\\*[\]=]/g, '\\$&').replace(/<(?=\/?(?:u|mark)\b)/g, '\\<');
      return LIST.test(body) || HEADING.test(body) ? `\\${body}` : body;
    })
    .join('\n');
}

/** The words of compact Markdown: escapes undone, markers (bold, links, highlights) dropped. */
export function markdownToPlain(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) => {
      if (line.startsWith('\\') && (LIST.test(line.slice(1)) || HEADING.test(line.slice(1)))) {
        return inline(line.slice(1));
      }
      return inline(line.replace(HEADING, ''));
    })
    .join('\n');
}

const TAG = /^<(?:\/?u|\/mark|mark(?: style="background:\s*#[0-9a-fA-F]{6}")?)>/;

function inline(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    const next = s[i + 1];
    if (c === '\\' && next !== undefined && '\\*[]<='.includes(next)) {
      out += next;
      i += 1;
    } else if ((c === '*' && next === '*') || (c === '=' && next === '=')) {
      i += 1;
    } else if (c === '<' && TAG.test(s.slice(i, i + 40))) {
      i += (TAG.exec(s.slice(i, i + 40)) as RegExpExecArray)[0].length - 1;
    } else if (c === '[') {
      // [label](url): only the label shows.
      const close = closingBracket(s, i + 1);
      const end = close > 0 && s[close + 1] === '(' ? s.indexOf(')', close + 2) : -1;
      if (end > close + 1) {
        out += inline(s.slice(i + 1, close));
        i = end;
      } else {
        out += c;
      }
    } else {
      out += c;
    }
  }
  return out;
}

function closingBracket(s: string, from: number): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') i += 1;
    else if (s[i] === '[') return -1;
    else if (s[i] === ']') return i;
  }
  return -1;
}
