package io.mateu.demo.fieldservice;

import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** An in-memory store, kept in insertion order (a real app talks to its database here). */
public class MapStore<T extends Identifiable> implements CrudStore<T> {

  private final Map<String, T> rows = new LinkedHashMap<>();

  @Override
  public synchronized Optional<T> findById(String id) {
    return Optional.ofNullable(rows.get(id));
  }

  @Override
  public synchronized String save(T entity) {
    rows.put(entity.id(), entity);
    return entity.id();
  }

  @Override
  public synchronized List<T> findAll() {
    return new ArrayList<>(rows.values());
  }

  @Override
  public synchronized void deleteAllById(List<String> ids) {
    ids.forEach(rows::remove);
  }
}
