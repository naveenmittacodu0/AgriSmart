export type AnswerInline = { text: string; bold?: boolean; href?: string };

export type AnswerBlock =
  | { kind: 'paragraph' | 'heading'; content: AnswerInline[] }
  | { kind: 'item'; marker: string; content: AnswerInline[] }
  | { kind: 'tableRow'; cells: { label: AnswerInline[]; content: AnswerInline[] }[] };

export function safeAnswerLink(raw: string) {
  if (raw.length > 2048 || /[\s\\<>"'\p{Cc}\p{Cf}]|%(?:0[0-9a-f]|1[0-9a-f]|7f)/iu.test(raw)) return null;
  const match = /^https:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(?:[/?#].*)?$/i.exec(raw);
  if (!match) return null;
  const [, host, port] = match;
  const labels = host.split('.');
  if (labels.length < 2 || !/^[a-z]{2,63}$/i.test(labels.at(-1) ?? '')
    || !labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
    || (port && (+port < 1 || +port > 65535))) return null;
  return raw;
}

function readInline(source: string, bold = false): AnswerInline[] {
  const fragments: AnswerInline[] = [];
  const tokens = /(\\[\\*_#[\]()|])|\*\*([^\n]+?)\*\*|__([^\n]+?)__|\[([^[\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:[ \t]+"[^"\n]*")?\)/g;
  let cursor = 0;
  const append = (text: string) => {
    if (text) fragments.push({ text: text.replace(/\\([\\*_#[\]()|])/g, '$1'), bold });
  };
  for (const match of source.matchAll(tokens)) {
    append(source.slice(cursor, match.index));
    const [, escaped, stars, underscores, label, url] = match;
    if (escaped) {
      append(escaped);
    } else if (label !== undefined) {
      const href = safeAnswerLink(url);
      fragments.push(...readInline(label, bold).map((part) => ({ ...part, href: href ?? undefined })));
    } else {
      fragments.push(...readInline(stars ?? underscores, true));
    }
    cursor = match.index + match[0].length;
  }
  append(source.slice(cursor));
  return fragments;
}

function tableCells(line: string) {
  const source = line.trim();
  const cells = [''];
  let separators = 0;
  for (let index = 0; index < source.length; index++) {
    if (source[index] === '\\' && source[index + 1] === '|') {
      cells[cells.length - 1] += '|';
      index++;
    } else if (source[index] === '|') {
      cells.push('');
      separators++;
    } else {
      cells[cells.length - 1] += source[index];
    }
  }
  if (!separators) return [];
  if (source.startsWith('|')) cells.shift();
  if (source.endsWith('|') && cells.at(-1) === '') cells.pop();
  return cells.map((cell) => cell.trim());
}

export function parseAnswerMarkdown(source: string): AnswerBlock[] {
  const lines = source.replace(/\r\n?/g, '\n')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->|<\/?[a-z][^\n>]*>/gi, '')
    .split('\n');
  const blocks: AnswerBlock[] = [];
  let paragraph: string[] = [];

  function flushParagraph() {
    if (!paragraph.length) return;
    blocks.push({ kind: 'paragraph', content: readInline(paragraph.join('\n')) });
    paragraph = [];
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line) {
      flushParagraph();
      continue;
    }
    const heading = /^#{1,6}[ \t]+(.+)$/.exec(line);
    const item = /^([-+*]|\d{1,6}[.)])[ \t]+(.+)$/.exec(line);
    if (heading || item) {
      flushParagraph();
      if (heading) {
        blocks.push({ kind: 'heading', content: readInline(heading[1].replace(/[ \t]+#+$/, '')) });
      } else if (item) {
        const marker = /^[0-9]/.test(item[1]) ? item[1] : '•';
        blocks.push({ kind: 'item', marker, content: readInline(item[2]) });
      }
      continue;
    }

    const headers = tableCells(line);
    const divider = headers.length > 1 ? tableCells(lines[index + 1] ?? '') : [];
    if (headers.length > 1 && divider.length === headers.length && divider.every((cell) => /^:?-{3,}:?$/.test(cell))) {
      let row = tableCells(lines[index + 2] ?? '');
      if (row.length === headers.length) {
        flushParagraph();
        const labels = headers.map((header) => readInline(header, true));
        index++;
        while (row.length === headers.length) {
          blocks.push({
            kind: 'tableRow',
            cells: row.map((cell, column) => ({ label: labels[column], content: readInline(cell) })),
          });
          index++;
          row = tableCells(lines[index + 1] ?? '');
        }
        continue;
      }
    }
    paragraph.push(line);
  }
  flushParagraph();
  return blocks;
}

function plainInline(content: AnswerInline[], includeLinks: boolean) {
  return content.map((part, index) => {
    const endOfLink = includeLinks && part.href && content[index + 1]?.href !== part.href;
    return part.text + (endOfLink ? ' (' + part.href + ')' : '');
  }).join('');
}

export function plainAnswer(blocks: AnswerBlock[], includeLinks = true) {
  return blocks.map((block) => {
    if (block.kind === 'tableRow') {
      return block.cells.map(({ label, content }) =>
        [plainInline(label, includeLinks), plainInline(content, includeLinks)].filter(Boolean).join(': ')).join('\n');
    }
    const prefix = block.kind === 'item' && (includeLinks || block.marker !== '•') ? block.marker + ' ' : '';
    return prefix + plainInline(block.content, includeLinks);
  }).join('\n\n');
}

export function spokenAnswer(source: string) {
  return plainAnswer(parseAnswerMarkdown(source), false)
    .replace(/^\s*```[^\n]*$|^\s*>[ \t]?/gm, '')
    .replace(/`([^`\n]+)`|(?<!\w)\*([^*\n]+)\*|(?<!\w)_([^_\n]+)_(?!\w)/g,
      (_marker, code, italic, underscore) => code ?? italic ?? underscore)
    .trim();
}
