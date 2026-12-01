package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.Attribute;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.Deletable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;

/** The attributes (columns) of one data extension. */
@Title("Attributes")
public class AttributesList
    implements Listing<AttributesList.Row>,
        Creatable<AttributesList.NewAttribute, String>,
        Deletable<String> {

  public record Row(
      @Hidden String id,
      @Label("") String key,
      String name,
      @Label("Default value") String defaultValue,
      String length,
      String nullable) {

    static Row of(Attribute a) {
      return new Row(
          a.id(),
          a.primaryKey() ? "🔑" : "",
          a.name(),
          a.defaultValue(),
          a.length() == 0 ? "" : String.valueOf(a.length()),
          a.nullable() ? "Yes" : "No");
    }
  }

  public record NewAttribute(
      @NotEmpty String name, @Label("Default value") String defaultValue, int length, boolean nullable) {}

  @Hidden String extension;

  String extension(HttpRequest httpRequest) {
    if (extension == null && httpRequest != null && httpRequest.runActionRq() != null) {
      var route = httpRequest.runActionRq().route();
      var marker = "/de/";
      if (route != null && route.contains(marker)) {
        extension = route.substring(route.indexOf(marker) + marker.length()).split("[/?]")[0];
      }
    }
    return extension;
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    return ListingData.from(
        List.copyOf(Catalog.attributes(extension(httpRequest))).stream().map(Row::of).toList());
  }

  @Override
  public NewAttribute creationForm(HttpRequest httpRequest) {
    return new NewAttribute("", "", 250, true);
  }

  @Override
  public String create(HttpRequest httpRequest) {
    var form = httpRequest.getComponentState(NewAttribute.class);
    var id = "at" + System.nanoTime();
    Catalog.attributes(extension(httpRequest))
        .add(new Attribute(id, form.name(), form.defaultValue(), form.length(), form.nullable(), false));
    return id;
  }

  @Override
  public void deleteAllById(List<String> selectedIds, HttpRequest httpRequest) {
    Catalog.attributes(extension(httpRequest)).removeIf(a -> selectedIds.contains(a.id()));
  }
}
