package io.mateu.sample1.app.loads;

import io.mateu.uidl.interfaces.CrudStore;
import java.util.List;
import java.util.Optional;

class LoadsStore implements CrudStore<LoadsGuest> {

  static LoadsGuest stored() {
    var guest = new LoadsGuest();
    guest.id = "1";
    return guest;
  }

  @Override
  public Optional<LoadsGuest> findById(String id) {
    return "1".equals(id) ? Optional.of(stored()) : Optional.empty();
  }

  @Override
  public String save(LoadsGuest guest) {
    return guest.id();
  }

  @Override
  public List<LoadsGuest> findAll() {
    return List.of(stored());
  }

  @Override
  public void deleteAllById(List<String> ids) {}
}
