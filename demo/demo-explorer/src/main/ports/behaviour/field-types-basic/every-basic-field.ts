// Compare inferred widgets with explicit stereotypes.
import { Message, button, date, dateTime, password, sliderMax, sliderMin, stereotype, time, title, ui } from "@mateu-io/server";

@ui("every-basic-field")
@title("Every basic field")
export class EveryBasicField {
  text = "Hello";
  integer = 42;
  decimal = 3.14;
  flag = true;
  @date() date = "2026-11-08";
  @time() time = "09:30";
  @dateTime() dateTime = "2026-11-08T09:30";
  @stereotype("email") email = "ada@example.com";
  @password() password = "secret";
  @stereotype("textarea") notes = "";
  @stereotype("toggle") active = true;
  @stereotype("stars") rating = 4;
  @stereotype("slider") @sliderMin(0) @sliderMax(100) volume = 30;

  @button()
  show() {
    return new Message("integer=" + this.integer + " date=" + this.date +
      " rating=" + this.rating + " volume=" + this.volume);
  }
}
