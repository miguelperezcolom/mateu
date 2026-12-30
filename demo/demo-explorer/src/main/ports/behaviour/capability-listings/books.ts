// Filter books by author and page count before viewing, creating or deleting records.
import { Listing, type SearchRequest, title, ui } from "@mateu-io/server";

class Book {
  id = "";
  title = "";
  author = "";
  pages = 0;
}

class BookFilters {
  author = "";
  minPages = 0;
  maxPages = 0;
}

const rows = Array.from({ length: 50 }, (_, i) => Object.assign(new Book(), {
  id: "B-" + (100 + i), title: "Book " + i, author: "Author " + (i % 10), pages: 120 + i * 53 % 900,
}));

@ui("books")
@title("Books")
export class Books extends Listing(Book, { searchable: true, filters: BookFilters }) {
  search(request: SearchRequest<BookFilters>) {
    const text = (request.searchText ?? "").toLowerCase();
    const f = request.filters;
    return rows.filter(b => (b.title + " " + b.author).toLowerCase().includes(text)
      && b.author.toLowerCase().includes((f?.author ?? "").toLowerCase())
      && (!f?.minPages || b.pages >= f.minPages) && (!f?.maxPages || b.pages <= f.maxPages));
  }
  view(id: string) { return rows.find(l => l.id === id); }
  creationForm() { return new Book(); }
  create(form: Book) {
    form.id = "B-" + (100 + rows.length);
    rows.push(form);
    return form.id;
  }
  deleteAllById(ids: string[]) {
    rows.splice(0, rows.length, ...rows.filter(l => !ids.includes(l.id)));
  }
}
