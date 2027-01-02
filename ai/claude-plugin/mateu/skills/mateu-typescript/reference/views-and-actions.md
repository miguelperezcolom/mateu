# Views and actions (TypeScript)

## Fields

Fields appear in declaration order. Markers: `@required()`, `@min()`, `@max()`, `@length()`,
`@pattern()` (checked in the browser and again in the server), `@label()`, `@help()`,
`@section("…")`, `@tab("…")`, `@stereotype()`, `@money()`, `@password()`, `@multiline()`,
`@readOnly()`, `@plainText()`, `@hidden(expr)`, `@disabled()`, `@inline()`.

- Free text in a combobox: `@stereotype("combobox") @allowCustomValue() subject = "";`
- A list whose rows are fixed: `@listOf(Row) @notCreatable() @notDeletable() guests: Row[] = [];`
- Page: `@title`, `@subtitle`, `@banner`, `@autoSave`, `@trigger`, `@subscribeTo`, `@compact`, `@toc`.

## Actions

A method gets one argument, the `ActionRequest` (parameters, component state, the clicked or selected
rows), and may return:

| Return | Effect |
|---|---|
| `Message.success("…")` | toast |
| `Message.invalid("email", "Already used")` | a field is wrong and only the server can tell: it says so in its place |
| `"/route"` | navigate |
| `UICommand.focus("amount")` | move the focus to a field |
| `Drawer` / `Dialog` | opens over the page |
| `this` | re-render with the new state |
| an array of the above | all of them, in order |

```ts
import { Message, UICommand, button, title, ui } from "@mateu-io/server";

@ui("/till")
@title("Till")
export class Till {
  product = "Coffee";
  amount = 1;

  @button() addLine() {
    return [Message.success("Line added"), UICommand.focus("amount")];
  }
}
```
