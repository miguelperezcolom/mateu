// The document section uses a property list.
import { section, title, ui } from "@mateu-io/server";

@ui("check-in")
@title("Check-in")
export class CheckInSections {
  @section("Guest") firstName = "Ada";
  @section("Guest") lastName = "Lovelace";
  @section("Guest") email = "ada@example.com";
  @section("Document", { propertyList: true }) documentType = "Passport";
  @section("Document", { propertyList: true }) documentNumber = "X1234567";
  @section("Notes") notes = "";
}
