package io.mateu.demo.fieldservice;

import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Version;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * A job at a customer's site. Its key is a UUID, so a phone can create one offline and the server
 * keeps that key; {@code @Version} lets the server tell a change made from an old copy (a conflict).
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class WorkOrder implements Identifiable {

  @Hidden String id;
  @NotEmpty String title;
  @NotEmpty String customer;
  String address;
  @NotNull WorkOrderStatus status;
  Priority priority;
  LocalDate dueDate;
  String technician;

  @Stereotype(FieldStereotype.textarea)
  String notes;

  @Hidden @Version int version;

  @Override
  public String id() {
    return id;
  }

  @Override
  public String toString() {
    return title != null ? title : "New work order";
  }
}
