// Check the format on the form and reserve admin on the server.
import { Message, UserFacingException, button, integer, max, min, pattern, required, title, ui } from "@mateu-io/server";

@ui("sign-up")
@title("Sign up")
export class SignUpForm {
  @required() @pattern("^[a-z0-9_]{3,16}$") userName = "";
  @required() email = "";
  @integer() @required() @min(18) @max(120) age = 0;

  @button()
  signUp() {
    if (this.userName === "admin") {
      throw new UserFacingException("Pick another one.", "That user name is taken");
    }
    return new Message("Welcome, " + this.userName + "!");
  }
}
