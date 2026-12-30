// Compare a business rule with an unexpected error.
import { UserFacingException, button, title, ui } from "@mateu-io/server";

@ui("error-boundary")
@title("When things go wrong")
export class Failures {

  @button()
  aRuleOfTheBusiness() {
    throw new UserFacingException("This customer cannot order more until they pay.", "Credit limit reached");
  }

  @button()
  aBug() { throw new Error("Missing customer acme"); }
}
