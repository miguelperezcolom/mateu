package io.mateu.sample1.app.journeys;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.DetailFormCustomisation;
import io.mateu.uidl.data.FormPosition;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import java.util.ArrayList;
import java.util.List;

/** Rows with an object inside, edited in the form of the row: what is typed there is stored. */
@UI("/j/row-object")
@Title("Deliveries")
public class JRowObject {

  public static class Address {
    public String street;
    public String city;
  }

  public static class Delivery {
    public String concept;

    public Address address;
  }

  static final List<Delivery> STORED = new ArrayList<>();

  static {
    reset();
  }

  static void reset() {
    STORED.clear();
    STORED.add(delivery("Desk", "Mill Lane 1", "Palma"));
    STORED.add(delivery("Lamp", "Harbour Road 2", "Inca"));
  }

  static Delivery delivery(String concept, String street, String city) {
    var delivery = new Delivery();
    delivery.concept = concept;
    delivery.address = new Address();
    delivery.address.street = street;
    delivery.address.city = city;
    return delivery;
  }

  @Label("Deliveries")
  @DetailFormCustomisation(position = FormPosition.right)
  public List<Delivery> deliveries = new ArrayList<>(STORED);

  @Button
  public Message store() {
    STORED.clear();
    STORED.addAll(deliveries);
    return new Message("Stored");
  }
}
