// Search outgoing loans by artwork, borrower or classification.
import { date, EmptyState, type SearchRequest, SmartSearchPage, ui } from "@mateu-io/server";

class Loan {
  id = "";
  artwork = "";
  classification = "";
  borrower = "";
  @date() returns = "";
}
class Filters {
  borrower = "";
  classification = "";
  @date() returns = "";
}
const rows = [
  ["L-101", "Water Lilies", "PAINTING", "SMK Copenhagen", "2027-01-15"],
  ["L-102", "The Thinker (cast)", "SCULPTURE", "Cleveland Museum", "2026-12-02"],
  ["L-103", "The Great Wave", "PRINT", "British Museum", "2027-03-30"],
  ["L-104", "Migrant Mother", "PHOTOGRAPH", "MoMA", "2026-11-20"],
  ["L-105", "Self-Portrait", "PAINTING", "Van Gogh Museum", "2027-06-01"],
  ["L-106", "Melencolia I", "PRINT", "Albertina", "2027-02-10"],

].map(([id, artwork, classification, borrower, returns]) =>
  Object.assign(new Loan(), { id, artwork, classification, borrower, returns }));

@ui("smart-search-page")
export class LoanFinder extends SmartSearchPage(Loan, { filters: Filters }) {
  override pageSubtitle() {
    return "Outgoing loans — search by artwork, borrower, classification or return date";
  }
  override preSearchContent() {
    return new EmptyState({ icon: "🔎", title: "Search to get started",
      description: "Press Enter on an empty box to list every loan." });
  }
  search(request: SearchRequest<Filters>) {
    const f = request.filters;
    const contains = (text: string, value = "") => text.toLowerCase().includes(value.toLowerCase());
    return rows.filter(r => contains(r.artwork + " " + r.borrower, request.searchText)
      && contains(r.borrower, f?.borrower) && contains(r.classification, f?.classification)
      && (!f?.returns || r.returns === f.returns));
  }
}
