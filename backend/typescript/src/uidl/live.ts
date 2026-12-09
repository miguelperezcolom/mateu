// In-process bus pushing header-value changes to every open session (Java's / Python's
// LiveHeaderValues). Apps opt in with `@app({ liveUpdates: true })`: each browser keeps one event
// stream (`_live-updates` over /mateu/v3/sse) and repaints the header on a publish. In-process: a
// publish reaches the sessions connected to THIS server (publish on every node in a cluster). The
// last value of each id is kept so a session connecting later catches up (EXPERIMENTAL).

type Listener = (id: string, value: string) => void;

const current = new Map<string, string>();
const listeners: Listener[] = [];

export const LiveHeaderValues = {
  /** Pushes a new value of the header value `id` to every open session. */
  publish(id: string, value: string | null | undefined): void {
    if (!id || !id.trim()) throw new Error("a header value needs an id");
    const text = value ?? "";
    current.set(id, text);
    for (const l of [...listeners]) {
      try {
        l(id, text);
      } catch {
        /* one broken stream must not stop the others */
      }
    }
  },
  /** The last value published for each id. */
  current(): Record<string, string> {
    return Object.fromEntries(current);
  },
  /** Listens to every publish; returns the unsubscribe. */
  subscribe(listener: Listener): () => void {
    listeners.push(listener);
    return () => {
      const i = listeners.indexOf(listener);
      if (i >= 0) listeners.splice(i, 1);
    };
  },
  /** Forgets every published value (tests). */
  reset(): void {
    current.clear();
  },
};

/** An app class implementing it is called on the idle warning's "Stay signed in" (`_keep-alive`). */
export interface KeepAliveHandler {
  keepAlive(): void;
}
