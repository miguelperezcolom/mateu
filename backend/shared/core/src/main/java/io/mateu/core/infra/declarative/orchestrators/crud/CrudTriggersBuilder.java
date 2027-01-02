package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.domain.out.fragmentmapper.mappers.TriggerMapper.mapToTrigger;

import io.mateu.uidl.fluent.OnLoadTrigger;
import io.mateu.uidl.fluent.Trigger;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.List;

final class CrudTriggersBuilder {

  static List<Trigger> build(
      Crud<?, ?, ?, ?, ?, ?> crud, String viewName, HttpRequest httpRequest) {
    var triggers = new ArrayList<Trigger>();
    if (httpRequest.getAttribute("list") != null) {
      if (crud.listSearchesOnOpening()) {
        triggers.add(new OnLoadTrigger("search", 0, 1, null));
      }
      // a delete or a row/bulk action changed the rows: refresh in place (LISTING_CHANGED_EVENT)
      triggers.add(
          io.mateu.uidl.fluent.OnCustomEventTrigger.builder()
              .eventName(Crud.LISTING_CHANGED_EVENT)
              .actionId("search")
              .source(io.mateu.uidl.annotations.SubscriptionSource.DOCUMENT)
              .build());
      if (crud.editInDrawer()) {
        // the create/edit drawer closes emitting the saved event; the listing refreshes in place
        triggers.add(
            io.mateu.uidl.fluent.OnCustomEventTrigger.builder()
                .eventName(Crud.SAVED_IN_DRAWER_EVENT)
                .actionId("search")
                .source(io.mateu.uidl.annotations.SubscriptionSource.DOCUMENT)
                .build());
      }
    }
    for (io.mateu.uidl.annotations.Trigger annotation :
        crud.metadataSource().getAnnotationsByType(io.mateu.uidl.annotations.Trigger.class)) {
      triggers.add(mapToTrigger(annotation));
    }
    // the listing's own @SubscribeTo (a capability listing's class, through metadataSource): a
    // refresh on an event of the app's — before, only @Trigger was read here, so a listing that
    // subscribed to its own event (a Move dialog closing) never heard it
    for (io.mateu.uidl.annotations.SubscribeTo a :
        crud.metadataSource().getAnnotationsByType(io.mateu.uidl.annotations.SubscribeTo.class)) {
      triggers.add(
          io.mateu.uidl.fluent.OnCustomEventTrigger.builder()
              .actionId(a.action())
              .eventName(a.event())
              .condition(a.condition())
              .source(a.source())
              .from(a.from().isBlank() ? null : a.from())
              .build());
    }
    return triggers;
  }

  private CrudTriggersBuilder() {}
}
