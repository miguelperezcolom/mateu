package io.mateu.explorer.examples.behaviour.fieldtypesbasic;

import io.mateu.uidl.annotations.AllowCustomValue;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.OptionsSupplier;
import java.util.List;

/** {@code @AllowCustomValue}: the combobox offers its options and also accepts what is typed. */
@Title("A combobox that takes what is typed")
public class TypedValue implements OptionsSupplier {

  @Stereotype(FieldStereotype.combobox)
  @AllowCustomValue
  String subject = "";

  @Override
  public List<Option> options(String fieldName, HttpRequest httpRequest) {
    return List.of(new Option("Booking confirmation"), new Option("Late arrival"));
  }

  @Button
  Message show() {
    return Message.success("Subject: " + subject);
  }
}
