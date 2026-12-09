package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;

/**
 * A listing that asks for a BULK BAR (design/backoffice-components.md §4): its selection action is
 * drawn above the rows while some are selected, instead of waiting disabled in the toolbar.
 */
@Title("Order lines")
public class OrderLines implements Listing<OrderLine> {

  @Override
  public ListingData<OrderLine> search(SearchRequest request, HttpRequest httpRequest) {
    return ListingData.of(new OrderRecord().lines);
  }

  @Override
  public boolean bulkBar() {
    return true;
  }

  @ListToolbarButton(selection = ActionSelection.MANY)
  @Label("Archive")
  public Message archive(List<OrderLine> selection) {
    return new Message(selection.size() + " lines archived");
  }
}
