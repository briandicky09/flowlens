import { Workspace, type WorkspaceSnapshot } from "./core";

export interface Session {
  project: WorkspaceSnapshot;
  tabs: string[];
  active: string | null;
  drafts: [string, string][];
}

export function restoreSession(session: Session) {
  const project = Workspace.restore(session.project);
  const { tabs, active, drafts } = session;
  if (!Array.isArray(tabs) || tabs.some(id => !project.get(id)) || new Set(tabs).size !== tabs.length
      || (active === null ? tabs.length !== 0 : !tabs.includes(active))
      || !Array.isArray(drafts) || drafts.some(pair => !Array.isArray(pair) || pair.length !== 2
        || !project.get(pair[0]) || typeof pair[1] !== "string")) {
    throw new Error("Invalid session");
  }
  return { project, tabs, active, drafts };
}

const key = location.pathname;
const store = "sessions";

function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("flowlens-workspace", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
    req.onerror = req.onblocked = () => reject(new Error("Storage unavailable"));
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}

/** Compare the revision in the same transaction as the write. A stale
 * browser tab must never silently overwrite another tab's newer project. */
export async function startSession(shared: boolean, snapshot: () => Session,
  restore: (value: ReturnType<typeof restoreSession>) => void) {
  const status = document.querySelector<HTMLElement>("#local-note")!;
  const action = document.querySelector<HTMLButtonElement>("#clear-session")!;
  function report(text: string, error = false) {
    status.textContent = text;
    status.classList.toggle("storage-error", error);
    document.querySelector<HTMLElement>("#storage-status")!.textContent = text;
  }
  if (shared) {
    action.hidden = true;
    report("Shared link · Temporary workspace. Export before reloading.");
    return;
  }
  let db: IDBDatabase;
  let revision: string | undefined;
  let paused = false;
  let conflict = false;
  let pending = Promise.resolve();
  let sequence = 0;

  function write(session?: Session) {
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      const table = tx.objectStore(store);
      const read = table.get(key);
      const next = session ? crypto.getRandomValues(new Uint32Array(4)).join("-") : undefined;
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => { revision = next; resolve(); };
      read.onsuccess = () => {
        if (read.result?.revision !== revision) {
          conflict = true;
          tx.abort();
          return;
        }
        try {
          if (session) table.put({ revision: next, session }, key);
          else table.delete(key);
        } catch {
          tx.abort();
        }
      };
    });
  }

  function failure() {
    report(conflict ? "Another tab changed the session. Export your work before reloading."
      : "Local save failed. Export your workspace before reloading.", true);
  }
  function changed() {
    if (paused || conflict) return;
    const ticket = ++sequence;
    report("Saving locally…");
    pending = pending.then(async () => {
      if (ticket !== sequence || paused || conflict) return;
      await write(snapshot());
      if (ticket === sequence) report("Saved locally in this browser · Share sends only this source.");
    }).catch(failure);
  }
  try {
    db = await connect();
    const saved = await new Promise<{ revision: string; session: Session } | undefined>((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (saved !== undefined) {
      revision = saved.revision;
      if (typeof revision !== "string") throw new Error("Invalid revision");
      restore(restoreSession(saved.session));
    }
    report(saved ? "Restored local workspace · Autosave on." : "Autosave on · Drafts stay in this browser until cleared.");
  } catch {
    action.hidden = true;
    report("Local session unavailable. Export your work before reloading.", true);
    return;
  }
  action.onclick = async () => {
    if (paused) {
      paused = false;
      action.textContent = "Clear local session";
      changed();
      return;
    }
    if (!confirm("Clear the saved session and pause autosave? Current documents stay open until reload.")) return;
    paused = true;
    action.disabled = true;
    ++sequence;
    try {
      await pending;
      await write();
      action.textContent = "Enable autosave";
      report("Local session cleared · Autosave paused. Export before reloading.");
    } catch {
      paused = false;
      failure();
    } finally { action.disabled = false; }
  };
  return changed;
}
