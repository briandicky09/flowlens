import type { Workspace, WorkspaceEntry } from "./workspace";
import type { EntityOccurrence } from "./entity-index";

export function workspaceInsights(project: Workspace) {
  const formats = new Map<string, WorkspaceEntry[]>();
  const failed: WorkspaceEntry[] = [], partial: WorkspaceEntry[] = [];
  for (const entry of project.documents) {
    const { result } = entry;
    if (!result.ok) { failed.push(entry); continue; }
    if (result.warnings.length) partial.push(entry);
    const entries = formats.get(result.format) ?? [];
    entries.push(entry);
    formats.set(result.format, entries);
  }
  const key = project.matching.groupKeys();
  const groups = new Map<string, EntityOccurrence[]>();
  for (const item of project.entities.all()) {
    const id = key(item);
    const members = groups.get(id) ?? [];
    members.push(item);
    groups.set(id, members);
  }
  const confirmed: EntityOccurrence[][] = [], singles: EntityOccurrence[] = [];
  for (const members of groups.values()) {
    if (members.some(m => m.documentId !== members[0].documentId)) confirmed.push(members);
    else singles.push(...members);
  }
  const candidates = Array.from(project.matching.candidatePairs());
  return { formats, failed, partial, confirmed, singles, candidates };
}
