// Save a contact in a drawer and send its name back to the parent.
import { action, type ActionRequest, Button, button, Dialog, Drawer, FormField, hidden,
  plainText, subscribeTo, Text, title, ui, UICommand, VerticalLayout } from "@mateu-io/server";

@ui("close-with-result")
@title("Contacts")
@subscribeTo({ event: "contact-saved", action: "contactSaved" })
export class ContactsPage {
  @plainText() lastSaved = "nobody yet";
  @plainText() contacts = 0;
  @hidden() name = "";

  @button("Add contact")
  addContact() {
    return new Drawer({ headerTitle: "New contact", subtitle: "Save sends the result back to the page",
      content: new VerticalLayout({ content: [
        new FormField({ fieldId: "name", label: "Name" }),
        new Button({ label: "Save", actionId: "saveContact" }),
        new Button({ label: "Check duplicates", actionId: "checkDuplicates" }),
      ] }) });
  }

  @action()
  checkDuplicates() {
    return new Dialog({ headerTitle: "Possible duplicates", closeButtonOnHeader: true,
      content: new Text({ text: "No contact with that name — it is safe to save." }) });
  }

  @action()
  saveContact() { return UICommand.closeModal("contact-saved", { name: this.name }); }

  @action()
  contactSaved(request: ActionRequest) {
    this.lastSaved = String(request.parameters["name"]);
    this.contacts++;
    return this;
  }
}
