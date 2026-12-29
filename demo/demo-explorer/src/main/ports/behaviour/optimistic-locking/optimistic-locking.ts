// Compare versions before saving and reject stale edits.
import { Crud, title, ui, version, UserFacingException } from "@mateu-io/server";

class Article {
  id = "";
  title = "";
  stock = 0;
  @version() version = 0;
}

const rows = Array.from({ length: 50 }, (_, i) => Object.assign(new Article(), {
  id: "A-" + (1 + i), title: "Article " + (1 + i), stock: i * 9 % 40, version: 1,
}));

@ui("articles")
@title("Articles")
export class ArticlesCrud extends Crud(Article) {
  fetch(search: string) {
    return rows.filter(r => Object.values(r).join(" ").toLowerCase().includes(search.toLowerCase()));
  }
  get(id: string) { return rows.find(r => r.id === id); }
  save(row: Article) {
    if (!row.id) row.id = crypto.randomUUID();
    const i = rows.findIndex(r => r.id === row.id);
    if (i >= 0 && rows[i]!.version !== row.version) {
      throw new UserFacingException("Another user changed this article. Reload it before saving.");
    }
    row.version++;
    if (i < 0) rows.push(row);
    else rows[i] = row;
  }
  delete(id: string) {
    const i = rows.findIndex(r => r.id === id);
    if (i >= 0) rows.splice(i, 1);
  }
}
