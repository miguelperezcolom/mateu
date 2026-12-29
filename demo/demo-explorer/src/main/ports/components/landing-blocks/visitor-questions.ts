// The first answer starts expanded.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const Faq = fluent<ComponentProps & Omit<wire.FaqDto, "type">>("Faq");

@ui("visitor-questions")
export class VisitorQuestions {
  component() {
    return new Faq({
      items: [
        { question: "When do you open?", answer: "At 10:00", open: true },
        { question: "Is entry free?", answer: "On Sundays", open: false },
      ],
    });
  }
}
