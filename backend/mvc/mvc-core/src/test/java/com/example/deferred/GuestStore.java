package com.example.deferred;

import io.mateu.uidl.interfaces.CrudStore;
import java.util.List;
import java.util.Optional;

class GuestStore implements CrudStore<Guest> {

  static Guest stored() {
    var guest = new Guest();
    guest.id = "G-1";
    return guest;
  }

  @Override
  public Optional<Guest> findById(String id) {
    return "G-1".equals(id) ? Optional.of(stored()) : Optional.empty();
  }

  @Override
  public String save(Guest guest) {
    DeferredApp.SAVED.add("store");
    return "G-1";
  }

  @Override
  public List<Guest> findAll() {
    return List.of(stored());
  }

  @Override
  public void deleteAllById(List<String> ids) {}
}
