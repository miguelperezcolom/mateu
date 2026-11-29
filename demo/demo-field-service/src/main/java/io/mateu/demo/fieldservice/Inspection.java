package io.mateu.demo.fieldservice;

import io.mateu.uidl.annotations.FileUpload;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDate;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * What a technician records on site — written offline and uploaded later (an UP dataset). The work
 * order it belongs to is a lookup the {@code work-orders} dataset answers on the device.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Inspection implements Identifiable {

  @Hidden String id;

  @NotEmpty
  @Lookup(search = WorkOrderLookup.class, label = WorkOrderLookup.class)
  String workOrderId;

  LocalDate inspectedOn;

  @NotEmpty String readings;

  @Stereotype(FieldStereotype.textarea)
  String notes;

  /** A photo of the installation: taken offline, uploaded at the next sync (PhotoStorage). */
  @FileUpload(accept = "image/*", maxBytes = 10_000_000)
  String photo;

  @Override
  public String id() {
    return id;
  }

  @Override
  public String toString() {
    return readings != null ? readings : "New inspection";
  }
}
