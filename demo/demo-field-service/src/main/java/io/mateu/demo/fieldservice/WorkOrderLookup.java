package io.mateu.demo.fieldservice;

import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;

/** The work orders an inspection may belong to (online; offline the work-orders copy answers). */
public class WorkOrderLookup implements LookupOptionsSupplier, LookupLabelSupplier {

  @Override
  public ListingData<Option> search(
      String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
    var text = searchText == null ? "" : searchText.toLowerCase();
    return ListingData.of(
        Stores.WORK_ORDERS.findAll().stream()
            .filter(w -> w.getTitle().toLowerCase().contains(text))
            .map(w -> new Option(w.getId(), w.getTitle() + " · " + w.getCustomer()))
            .toList());
  }

  @Override
  public String label(String fieldName, Object id, HttpRequest httpRequest) {
    return id == null
        ? null
        : Stores.WORK_ORDERS
            .findById(String.valueOf(id))
            .map(w -> w.getTitle() + " · " + w.getCustomer())
            .orElse(String.valueOf(id));
  }
}
