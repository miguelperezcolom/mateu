// Choose a museum to see its figures and recent news.
import { BulletedList, Card, type ComponentProps, fluent, GeneralOverview, Text, ui, VerticalLayout, type wire } from "@mateu-io/server";

const EntityHeader = fluent<ComponentProps & Omit<wire.EntityHeaderDto, "type">>("EntityHeader");
const museums = [
  { id: "met", name: "The Met", city: "New York", status: "Open", works: 1820, visitors: "26,400",
    news: ["New wing for arms and armour", "Monet loan returned from SMK"] },
  { id: "smk", name: "SMK", city: "Copenhagen", status: "Open", works: 640, visitors: "9,800",
    news: ["Water Lilies on loan until January"] },
  { id: "cma", name: "Cleveland Museum of Art", city: "Cleveland", status: "Partly closed", works: 910, visitors: "12,010",
    news: ["Gallery 6 closed for installation", "Open access images updated"] },
];
type Museum = typeof museums[number];

@ui("general-overview")
export class MuseumOverview extends GeneralOverview<Museum> {
  switcherOptions(): [string, string][] { return museums.map(m => [m.id, m.name]); }
  load(id: string) { return museums.find(m => m.id === id); }
  overview(m: Museum) {
    return new VerticalLayout({ spacing: true, content: [
      new EntityHeader({
        title: m.name, subtitle: m.city, badges: [{ label: m.status, color: m.status === "Open" ? "success" : "warning" }],
        facts: [{ label: "Works", value: String(m.works) }],
        metricLabel: "Visitors this month", metricValue: m.visitors,
      }),
      new Card({ title: "About", content: new Text({ text: m.name + " lends and borrows through the network." }) }),
    ] });
  }
  override info(m: Museum) {
    return new Card({ title: "Recent news", content: new BulletedList({ items: m.news }) });
  }
}
