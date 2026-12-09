// Record presence storage (Java's io.mateu.uidl.interfaces.PresenceStore, Python's
// mateu_ui.uidl.presence_store; EXPERIMENTAL).
//
// `@app({ presence: true })`: on a record page each signed-in user sees who else has the same record
// open, and who is EDITING it. Mateu ships UI only, so the store is an INTERFACE the app may
// implement (`presenceStore`, e.g. over Redis for a cluster). Mateu's default, InMemoryPresenceStore,
// keeps it in memory, per process, bounded. A `scope` is one app, a `record` one record page within
// it — opaque strings Mateu builds; a store never mixes scopes.

/** One open copy of a record page. */
export interface PresenceMember {
  /** The authenticated principal, never a value from the browser. */
  principal: string;
  name: string;
  tab: string | null;
  /** Whether it EDITS (holds unsaved changes). */
  editing: boolean;
  since: Date;
  lastSeen: Date;
}

/** Where record presence is kept. */
export interface PresenceStore {
  /** Records (or refreshes) one open copy keyed by principal + tab; false when refused. */
  touch(scope: string, record: string, member: PresenceMember): boolean;
  /** That tab closed the record (or left it). */
  leave(scope: string, record: string, principal: string, tab: string | null): void;
  /** The copies last seen after `seenAfter`, the oldest first. */
  members(scope: string, record: string, seenAfter: Date | null): PresenceMember[];
  /** Forgets every copy last seen before `seenBefore` (telling the listeners). */
  expire?(seenBefore: Date): void;
  /** Listens to every change (scope, record); returns the unsubscribe. */
  onChange?(listener: (scope: string, record: string) => void): () => void;
}

/** Mateu's default store: in memory, per process, bounded — beyond a bound a touch is refused. */
export class InMemoryPresenceStore implements PresenceStore {
  static MAX_RECORDS = 10_000;
  static MAX_MEMBERS_PER_RECORD = 50;
  static MAX_COPIES_PER_PRINCIPAL = 50;

  private readonly records = new Map<string, Map<string, PresenceMember>>();
  private readonly copies = new Map<string, number>();
  private readonly listeners: ((scope: string, record: string) => void)[] = [];

  private static key(scope: string, record: string): string {
    return scope + "\u0000" + record;
  }

  touch(scope: string, record: string, member: PresenceMember): boolean {
    if (scope === null || scope === undefined || record === null || record === undefined || !member?.principal) return false;
    const rk = InMemoryPresenceStore.key(scope, record);
    let members = this.records.get(rk);
    const key = member.principal + "\u0000" + (member.tab ?? "");
    const previous = members?.get(key);
    if (!previous) {
      if (!members && this.records.size >= InMemoryPresenceStore.MAX_RECORDS) return false;
      if (members && members.size >= InMemoryPresenceStore.MAX_MEMBERS_PER_RECORD) return false;
      if ((this.copies.get(member.principal) ?? 0) >= InMemoryPresenceStore.MAX_COPIES_PER_PRINCIPAL) return false;
      if (!members) {
        members = new Map();
        this.records.set(rk, members);
      }
      this.copies.set(member.principal, (this.copies.get(member.principal) ?? 0) + 1);
    }
    members!.set(key, previous ? { ...member, since: previous.since } : member);
    const changed = !previous || previous.editing !== member.editing || previous.name !== member.name;
    if (changed) this.notify(scope, record);
    return true;
  }

  leave(scope: string, record: string, principal: string, tab: string | null): void {
    const rk = InMemoryPresenceStore.key(scope, record);
    const members = this.records.get(rk);
    const removed = !!members?.delete(principal + "\u0000" + (tab ?? ""));
    if (!removed) return;
    this.release(principal);
    if (!members!.size) this.records.delete(rk);
    this.notify(scope, record);
  }

  members(scope: string, record: string, seenAfter: Date | null): PresenceMember[] {
    const members = this.records.get(InMemoryPresenceStore.key(scope, record));
    return [...(members?.values() ?? [])].filter((m) => !seenAfter || m.lastSeen > seenAfter).sort((a, b) => a.since.getTime() - b.since.getTime());
  }

  expire(seenBefore: Date): void {
    const changed: string[] = [];
    for (const [rk, members] of this.records) {
      let any = false;
      for (const [k, m] of members) {
        if (m.lastSeen < seenBefore) {
          members.delete(k);
          this.release(m.principal);
          any = true;
        }
      }
      if (any) changed.push(rk);
      if (!members.size) this.records.delete(rk);
    }
    for (const rk of changed) {
      const [scope, record] = rk.split("\u0000") as [string, string];
      this.notify(scope, record);
    }
  }

  onChange(listener: (scope: string, record: string) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  /** How many records have someone on them (tests). */
  size(): number {
    return this.records.size;
  }

  private release(principal: string): void {
    const n = this.copies.get(principal) ?? 0;
    if (n <= 1) this.copies.delete(principal);
    else this.copies.set(principal, n - 1);
  }

  private notify(scope: string, record: string): void {
    for (const l of [...this.listeners]) {
      try {
        l(scope, record);
      } catch {
        /* one broken stream must not stop the others */
      }
    }
  }
}
