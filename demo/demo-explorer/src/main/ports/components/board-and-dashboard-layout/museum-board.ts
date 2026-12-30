// One row contains two board items.
import { BoardLayout, BoardLayoutRow, BoardLayoutItem, Text, ui } from "@mateu-io/server";

@ui("museum-board")
export class MuseumBoard {
  component() {
    return new BoardLayout({
      rows: [new BoardLayoutRow({
        content: [
          new BoardLayoutItem({ content: new Text({ text: "Admissions" }), boardCols: 1 }),
          new BoardLayoutItem({ content: new Text({ text: "Loans" }), boardCols: 1 }),
        ],
      })],
    });
  }
}
