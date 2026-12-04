import { Fragment, type ReactNode } from "react";

/**
 * Lightweight, safe Markdown renderer for chat replies.
 * Builds React elements directly (no HTML injection) and supports the subset
 * the assistant is prompted to use: headings, paragraphs, bullet and numbered
 * lists, tables, code blocks, **bold**, *italic*, `code`, links and emails.
 */

type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: { text: string; level: number; marker: string }[] }
  | { type: "code"; text: string }
  | { type: "table"; rows: string[][] };

const FENCE = /^\s*```/;
const HEADING = /^\s*#{1,6}\s+(.+?)\s*#*\s*$/;
const BULLET = /^(\s*)[-*•+]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

// Groups: 1 code · 2 bold(3) · 4 italic(5) · 6 link(7 text, 8 url) · 9 bare url · 10 email
const INLINE =
  /(`[^`\n]+`)|(\*\*(.+?)\*\*)|(\*([^*\s](?:[^*]*?[^*\s])?)\*)|(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

const linkClass = "font-medium text-primary underline-offset-2 hover:underline [overflow-wrap:anywhere]";

const renderInline = (text: string, key = "i"): ReactNode[] => {
  const nodes: ReactNode[] = [];
  let last = 0;

  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    const k = `${key}-${index}`;
    const [, code, bold, boldText, italic, italicText, link, linkText, linkUrl, url, email] = match;

    if (code) {
      nodes.push(
        <code key={k} className="rounded-md bg-white/[0.07] px-1.5 py-0.5 font-mono text-[0.85em] text-orange-200">
          {code.slice(1, -1)}
        </code>
      );
    } else if (bold) {
      nodes.push(<strong key={k} className="font-semibold text-foreground">{renderInline(boldText, k)}</strong>);
    } else if (italic) {
      nodes.push(<em key={k}>{renderInline(italicText, k)}</em>);
    } else if (link || url) {
      nodes.push(
        <a key={k} href={linkUrl ?? url} target="_blank" rel="noopener noreferrer" className={linkClass}>
          {linkText ?? url}
        </a>
      );
    } else if (email) {
      nodes.push(<a key={k} href={`mailto:${email}`} className={linkClass}>{email}</a>);
    }
    last = index + match[0].length;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
};

const splitRow = (row: string) =>
  row.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());

const parseBlocks = (source: string): Block[] => {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;

  const lastBlock = () => blocks[blocks.length - 1];

  while (i < lines.length) {
    const line = lines[i];

    if (FENCE.test(line)) {
      const code: string[] = [];
      for (i++; i < lines.length && !FENCE.test(lines[i]); i++) code.push(lines[i]);
      blocks.push({ type: "code", text: code.join("\n") });
      i++;
      continue;
    }

    if (TABLE_ROW.test(line) && TABLE_DIVIDER.test(lines[i + 1] ?? "")) {
      const rows = [splitRow(line)];
      for (i += 2; i < lines.length && TABLE_ROW.test(lines[i]); i++) rows.push(splitRow(lines[i]));
      blocks.push({ type: "table", rows });
      continue;
    }

    i++;
    if (!line.trim() || RULE.test(line)) continue;

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ type: "heading", text: heading[1] });
      continue;
    }

    const bullet = line.match(BULLET);
    const numbered = line.match(NUMBERED);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      const indent = (bullet?.[1] ?? numbered?.[1] ?? "").length;
      const item = {
        text: bullet ? bullet[2] : numbered![3],
        marker: numbered ? `${numbered[2]}.` : "",
        level: Math.min(Math.floor(indent / 2), 2),
      };
      const prev = lastBlock();
      // Nested items stay inside their parent list, whatever their marker type
      if (prev?.type === "list" && (prev.ordered === ordered || item.level > 0)) prev.items.push(item);
      else blocks.push({ type: "list", ordered, items: [item] });
      continue;
    }

    const prev = lastBlock();
    // An indented line right after a list item continues that item
    if (prev?.type === "list" && /^\s{2,}/.test(line) && !/^\s*$/.test(lines[i - 2] ?? "")) {
      prev.items[prev.items.length - 1].text += ` ${line.trim()}`;
    } else if (prev?.type === "paragraph" && lines[i - 2]?.trim()) {
      prev.lines.push(line.trim());
    } else {
      blocks.push({ type: "paragraph", lines: [line.trim()] });
    }
  }

  return blocks;
};

const renderBlock = (block: Block, index: number): ReactNode => {
  const key = `b${index}`;

  switch (block.type) {
    case "heading":
      return (
        <h4 key={key} className="pt-1 font-display text-[15px] font-semibold text-foreground">
          {renderInline(block.text, key)}
        </h4>
      );

    case "paragraph":
      return (
        <p key={key}>
          {block.lines.map((line, n) => (
            <Fragment key={n}>
              {n > 0 && <br />}
              {renderInline(line, `${key}-${n}`)}
            </Fragment>
          ))}
        </p>
      );

    case "list": {
      const List = block.ordered ? "ol" : "ul";
      return (
        <List key={key} className="space-y-1.5">
          {block.items.map((item, n) => (
            <li key={n} className="flex gap-2.5" style={{ paddingLeft: `${item.level * 1.25}rem` }}>
              {item.marker ? (
                <span className="min-w-[1.1rem] shrink-0 font-semibold tabular-nums text-primary">{item.marker}</span>
              ) : (
                <span
                  className={`mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full ${item.level ? "border border-primary" : "bg-primary"}`}
                  aria-hidden
                />
              )}
              <span className="min-w-0 flex-1">{renderInline(item.text, `${key}-${n}`)}</span>
            </li>
          ))}
        </List>
      );
    }

    case "code":
      return (
        <pre key={key} className="overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-xs leading-relaxed text-orange-100">
          <code>{block.text}</code>
        </pre>
      );

    case "table": {
      const [head, ...body] = block.rows;
      return (
        <div key={key} className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-white/[0.04] text-foreground">
              <tr>{head.map((cell, n) => <th key={n} className="px-3 py-2 font-semibold">{renderInline(cell, `${key}-h${n}`)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {body.map((row, r) => (
                <tr key={r}>{row.map((cell, n) => <td key={n} className="px-3 py-2">{renderInline(cell, `${key}-${r}-${n}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
};

const ChatMarkdown = ({ content }: { content: string }) => (
  <div className="space-y-3 break-words">{parseBlocks(content).map(renderBlock)}</div>
);

export default ChatMarkdown;
