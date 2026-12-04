package com.example.bank;

import io.mateu.uidl.interfaces.CrudStore;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/** The payees, in memory. */
public class PayeeStore implements CrudStore<Payee> {

  public static final PayeeStore INSTANCE = new PayeeStore();

  private final Map<String, Payee> db = new ConcurrentHashMap<>();

  private PayeeStore() {
    save(new Payee("landlord", "Landlord", "ES91 2100 0418 4502 0005 1332"));
    save(new Payee("gym", "Gym", "ES79 2100 0813 6101 2345 6789"));
    save(new Payee("sister", "My sister", "ES66 0081 0200 2500 0123 4567"));
  }

  @Override
  public Optional<Payee> findById(String id) {
    return Optional.ofNullable(db.get(id));
  }

  @Override
  public String save(Payee payee) {
    db.put(payee.id(), payee);
    return payee.id();
  }

  @Override
  public List<Payee> findAll() {
    return db.values().stream().sorted((a, b) -> a.name().compareTo(b.name())).toList();
  }

  @Override
  public void deleteAllById(List<String> ids) {
    ids.forEach(db::remove);
  }
}
