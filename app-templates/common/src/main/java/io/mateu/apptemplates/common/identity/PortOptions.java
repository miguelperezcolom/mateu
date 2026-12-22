package io.mateu.apptemplates.common.identity;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;

/**
 * Options and labels of a reference field ({@code type: ref} in the contract) read from the
 * referenced resource's port — search-as-you-type over the backend, labels from {@code toString()}.
 */
public abstract class PortOptions<T extends Identifiable>
    implements LookupOptionsSupplier, LookupLabelSupplier {

  private final Backend backend;
  private final String resource;
  private final Class<T> type;

  protected PortOptions(Backend backend, String resource, Class<T> type) {
    this.backend = backend;
    this.resource = resource;
    this.type = type;
  }

  @Override
  public ListingData<Option> search(
      String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
    var size = pageable != null && pageable.size() > 0 ? pageable.size() : 50;
    var page = backend.port(resource, type).list(Query.page(0, size).withText(searchText));
    return ListingData.of(page.items().stream().map(i -> new Option(i.id(), i.toString())).toList());
  }

  @Override
  public String label(String fieldName, Object id, HttpRequest httpRequest) {
    if (id == null || String.valueOf(id).isBlank()) {
      return null;
    }
    return backend.port(resource, type)
        .get(String.valueOf(id))
        .map(Object::toString)
        .orElse(String.valueOf(id));
  }
}
