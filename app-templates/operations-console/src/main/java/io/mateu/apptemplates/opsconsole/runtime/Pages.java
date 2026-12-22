package io.mateu.apptemplates.opsconsole.runtime;

import io.mateu.apptemplates.common.backend.BatchResult;
import io.mateu.apptemplates.common.backend.PageResult;
import io.mateu.apptemplates.common.backend.Queries;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.UICommand;
import java.util.List;
import java.util.function.Function;

/** What the console's search pages share: default sort, row mapping, and the answer to a batch. */
final class Pages {

  private Pages() {}

  static Query query(SearchRequest request, String defaultSort) {
    var query = Queries.of(request);
    if (query.sort() == null) {
      query = new Query(query.q(), query.page(), query.size(), defaultSort, true, query.filters(), query.params());
    }
    return query;
  }

  static <T, R> ListingData<R> listing(PageResult<T> page, Function<T, R> row, Query query) {
    return Queries.listing(new PageResult<>(page.items().stream().map(row).toList(), page.total()), query);
  }

  /** A batch's message — warning when some failed — and the list searched again. */
  static List<Object> afterBatch(BatchResult result, String verb) {
    var text = result.summary(verb);
    return List.of(
        result.failed().isEmpty() ? Message.success(text) : Message.warning(text), UICommand.runAction("search"));
  }

  static List<Object> afterAction(String message) {
    return List.of(Message.success(message), UICommand.runAction("search"));
  }
}
