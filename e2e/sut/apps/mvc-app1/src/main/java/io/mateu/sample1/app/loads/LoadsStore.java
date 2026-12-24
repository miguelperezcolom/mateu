package io.mateu.sample1.app.loads;

import io.mateu.uidl.interfaces.CrudStore;
import java.util.List;
import java.util.Optional;

class LoadsStore implements CrudStore<LoadsGuest> {

  @Override
  public Optional<LoadsGuest> findById(String id) {
    return Optional.of(new LoadsGuest());
  }

  @Override
  public String save(LoadsGuest guest) {
    return guest.id();
  }

  @Override
  public List<LoadsGuest> findAll() {
    return List.of(new LoadsGuest());
  }

  @Override
  public void deleteAllById(List<String> ids) {}
}
