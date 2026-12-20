/**
 * Strips a leading Mermaid YAML frontmatter block (`--- ... ---`) shared
 * across all diagram types. Not a YAML parser - the body is structurally
 * skipped, never interpreted, except for a single top-level `title:` line
 * (best-effort; state-parser feeds it into entityBinding).
 */

export interface Frontmatter {
  /** 1-based line number of the closing `---`, inclusive. */
  endLine: number;
  title?: string;
}

const TITLE_LINE = /^title:\s*(.+)$/;

export function parseFrontmatter(lines: string[]): Frontmatter | null {
  if (lines.length === 0 || lines[0].trim() !== "---") return null;
  let title: string | undefined;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "---") return { endLine: i + 1, title };
    if (title === undefined) {
      const m = line.match(TITLE_LINE);
      if (m) title = m[1].trim();
    }
  }
  return null; // unterminated - let normal parsing warn on the stray `---`
}
