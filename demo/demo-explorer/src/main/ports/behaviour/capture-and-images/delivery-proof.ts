// The action reports the length of each captured data URI.
import { title, ui, button, fileUpload, Message, photoCapture, signature } from "@mateu-io/server";

@ui("delivery-proof")
@title("Proof of delivery")
export class DeliveryProof {
  receivedBy = "";
  @signature() signature = "";
  @photoCapture() photo = "";
  @fileUpload() datasheet = "";

  @button()
  confirm() {
    const ink = Math.floor(this.signature.length / 1024);
    const image = Math.floor(this.photo.length / 1024);
    return Message.success(`Signature: ${ink} KB · photo: ${image} KB`);
  }
}
