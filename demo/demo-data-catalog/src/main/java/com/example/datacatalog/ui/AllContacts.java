package com.example.datacatalog.ui;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.util.List;

@Title("All Contacts")
public class AllContacts implements Listing<AllContacts.Contact>, Searchable {

  public record Contact(String contactKey, String email, String country, String source) {}

  static final List<Contact> CONTACTS =
      List.of(
          new Contact("0031X00001", "ana.garcia@example.com", "ES", "CRM"),
          new Contact("0031X00002", "j.smith@example.org", "UK", "Web form"),
          new Contact("0031X00003", "m.rossi@example.net", "IT", "Import"),
          new Contact("0031X00004", "l.martin@example.com", "FR", "CRM"),
          new Contact("0031X00005", "k.weber@example.de", "DE", "Mobile app"));

  @Override
  public ListingData<Contact> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase();
    return ListingData.from(
        CONTACTS.stream().filter(c -> c.toString().toLowerCase().contains(text)).toList());
  }
}
