// Search, view, add and remove lending institutions.
import { Listing, type SearchRequest, title, ui } from "@mateu-io/server";

class Lender {
  id = "";
  name = "";
  city = "";
  activeLoans = 0;
}

const rows = [
  Object.assign(new Lender(), { id: "smk", name: "SMK — Statens Museum for Kunst", city: "Copenhagen", activeLoans: 3 }),
  Object.assign(new Lender(), { id: "orsay", name: "Musée d'Orsay", city: "Paris", activeLoans: 2 }),
  Object.assign(new Lender(), { id: "bm", name: "British Museum", city: "London", activeLoans: 1 }),
];

@ui("crud")
@title("Lending institutions")
export class LenderListing extends Listing(Lender, { searchable: true }) {
  search(request: SearchRequest) {
    const text = (request.searchText ?? "").toLowerCase();
    return rows.filter(l => (l.name + " " + l.city).toLowerCase().includes(text));
  }
  view(id: string) { return rows.find(l => l.id === id); }
  creationForm() { return new Lender(); }
  create(form: Lender) {
    form.id = form.name.toLowerCase().replace(/[^a-z]/g, "");
    rows.push(form);
    return form.id;
  }
  deleteAllById(ids: string[]) {
    rows.splice(0, rows.length, ...rows.filter(l => !ids.includes(l.id)));
  }
}
