package io.mateu.core.infra.security.bff;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;

/** The default {@link BffSessionStore}: this JVM's memory (one instance only). */
public final class InMemoryBffSessionStore implements BffSessionStore {

  static final long PENDING_TTL_MS = 10 * 60 * 1000L;
  private static final int MAX_PENDING = 10_000;

  // in the order they started (guarded by itself): the oldest are the first to go
  private final Map<String, BffPendingLogin> pending = new java.util.LinkedHashMap<>();
  private final Map<String, BffSession> families = new ConcurrentHashMap<>();
  // every handle a family has had → the family (retired ones too: presenting one is a reuse)
  private final Map<String, String> handles = new ConcurrentHashMap<>();
  private final Map<String, java.util.Set<String>> issued = new ConcurrentHashMap<>();
  private final LongSupplier clock;

  public InMemoryBffSessionStore() {
    this(System::currentTimeMillis);
  }

  InMemoryBffSessionStore(LongSupplier clock) {
    this.clock = clock;
  }

  @Override
  public void savePending(String state, BffPendingLogin login) {
    var now = clock.getAsLong();
    synchronized (pending) {
      pending.values().removeIf(p -> now - p.createdAt() > PENDING_TTL_MS);
      // a flood of abandoned logins must not grow the heap without bound — and must not lock
      // everyone out either: the OLDEST make room. Refusing the new one, as this did, let anyone
      // who started 10 000 sign-ins (a plain GET) answer "expired" to every real one for the next
      // ten minutes; now a sign-in is lost only if 10 000 others start while the user is at the
      // identity provider
      var oldest = pending.keySet().iterator();
      while (pending.size() >= MAX_PENDING && oldest.hasNext()) {
        oldest.next();
        oldest.remove();
      }
      pending.put(state, login);
    }
  }

  @Override
  public BffPendingLogin takePending(String state) {
    if (state == null) {
      return null;
    }
    BffPendingLogin login;
    synchronized (pending) {
      login = pending.remove(state);
    }
    return login == null || clock.getAsLong() - login.createdAt() > PENDING_TTL_MS ? null : login;
  }

  @Override
  public synchronized void save(BffSession session) {
    families.put(session.familyId(), session);
    var mine = issued.computeIfAbsent(session.familyId(), k -> ConcurrentHashMap.newKeySet());
    for (var handle : new String[] {session.currentHandle(), session.previousHandle()}) {
      if (handle != null) {
        handles.put(handle, session.familyId());
        mine.add(handle);
      }
    }
    purgeExpired();
  }

  @Override
  public BffSession byHandle(String handleHash) {
    if (handleHash == null) {
      return null;
    }
    var family = handles.get(handleHash);
    var session = family == null ? null : families.get(family);
    if (session == null) {
      return null;
    }
    if (session.expiresAt() < clock.getAsLong()) {
      delete(session.familyId());
      return null;
    }
    return session;
  }

  @Override
  public synchronized void delete(String familyId) {
    families.remove(familyId);
    var mine = issued.remove(familyId);
    if (mine != null) {
      mine.forEach(handle -> handles.remove(handle, familyId));
    }
  }

  int size() {
    return families.size();
  }

  private void purgeExpired() {
    var now = clock.getAsLong();
    families.values().stream()
        .filter(s -> s.expiresAt() < now)
        .map(BffSession::familyId)
        .toList()
        .forEach(this::delete);
  }
}
