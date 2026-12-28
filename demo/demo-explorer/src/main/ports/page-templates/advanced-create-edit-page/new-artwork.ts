// Supply the state and actions for advanced-create-edit-page in routes.yaml.
import { action, Message } from "@mateu-io/server";

export class NewArtwork {
  title: string | null = null;
  artist: string | null = null;
  year: number | null = null;
  classification: string | null = null;
  medium: string | null = null;
  dimensions: string | null = null;
  creditLine: string | null = null;

  @action()
  save() {
    return Message.success("Saved “" + this.title + "” by " + this.artist);
  }
}
