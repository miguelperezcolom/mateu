package io.mateu.core.domain.act;

import io.mateu.uidl.data.AuditEntry;
import io.mateu.uidl.data.AuditFilters;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.Auditable;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;

class AuditHistoryListing implements Listing<AuditEntry>, Searchable, Filterable<AuditFilters> {

  // transient: a collaborator, not a nested form — walked as one it advertised bogus
  // nested-form-action-auditable-* ids on the history dialog
  private final transient Auditable auditable;

  AuditHistoryListing(Auditable auditable) {
    this.auditable = auditable;
  }

  @Override
  public ListingData<AuditEntry> search(SearchRequest request, HttpRequest httpRequest) {
    // the entries about a field the caller may not see are not theirs either
    return AuditedFields.visible(
        page -> auditable.history(request.searchText(), filters(request), page, httpRequest),
        AuditedFields.keptFrom(auditable, httpRequest),
        request.pageable(),
        auditable.getClass());
  }
}
