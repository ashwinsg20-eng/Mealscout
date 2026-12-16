// A small, safe Markdown renderer for assistant replies. It builds React elements directly (never innerHTML),
// so model output cannot inject markup or scripts. Supports headings, paragraphs, bullet and numbered lists,
// bold, italic, inline code, fenced code, simple tables and http(s) links.
import { Fragment } from 'react';

const SAFE_URL = /^https?:\/\//i;

function inline(text, keyBase = '') {
  const out = [];
  // Order matters: code first (its content is literal), then links, bold, italic.
  const re = /(`[^`\n]+`)|\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*|_[^_\n]+_)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${keyBase}-${i++}`;
    if (m[1]) out.push(<code key={k} className="rounded bg-black/5 px-1 py-0.5 text-[0.9em] dark:bg-white/10">{m[1].slice(1, -1)}</code>);
    else if (m[2]) {
      out.push(
        SAFE_URL.test(m[3]) ? (
          <a key={k} href={m[3]} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-[#287A4D] underline underline-offset-2 dark:text-[#DCE7D5]">{m[2]}</a>
        ) : (
          <Fragment key={k}>{m[2]}</Fragment>
        ),
      );
    } else if (m[4]) out.push(<strong key={k} className="font-bold">{inline(m[4].slice(2, -2), k)}</strong>);
    else if (m[5]) out.push(<em key={k}>{m[5].slice(1, -1)}</em>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const isDivider = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

export default function Markdown({ text }) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = `b${i}`;
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (/^```/.test(line)) {
      const body = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      i += 1;
      blocks.push(<pre key={k} className="overflow-x-auto rounded-xl bg-black/5 p-3 text-xs dark:bg-white/10"><code>{body.join('\n')}</code></pre>);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      blocks.push(<p key={k} className={`font-extrabold text-ms-ink ${h[1].length <= 2 ? 'text-base' : 'text-[15px]'}`}>{inline(h[2], k)}</p>);
      i += 1;
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const head = cells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      blocks.push(
        <div key={k} className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead><tr>{head.map((c, j) => <th key={j} className="border-b border-ms-border px-2 py-1.5 font-bold">{inline(c, `${k}h${j}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j} className="border-b border-ms-border px-2 py-1.5 align-top">{inline(c, `${k}r${ri}c${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*([-*•])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/).test(lines[i])) {
        items.push(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/, ''));
        i += 1;
      }
      const Tag = ordered ? 'ol' : 'ul';
      blocks.push(
        <Tag key={k} className={`space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'} marker:text-ms-slate`}>
          {items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}
        </Tag>,
      );
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^```|^#{1,4}\s|^\s*([-*•])\s+|^\s*\d+[.)]\s+/.test(lines[i]) && !(isTableRow(lines[i]) && isDivider(lines[i + 1] || ''))) para.push(lines[i++]);
    blocks.push(
      <p key={k}>
        {para.map((p, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(p, `${k}-${j}`)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return <div className="space-y-2 break-words">{blocks}</div>;
}
