// Corpus fixtures for the CollectionDetail archetype and the long tail of fluent components, kept
// apart from fixtures.ts. Same semantics and class names as the Java, .NET and Python fixtures.
import * as fl from "../../src/index.js";
import { title, ui, type ComponentTreeSupplier } from "../../src/index.js";

/**
 * The calendar's year and rolling views (calendar-views, 3.4): a calendar on the rolling view (seven
 * days from a fixed anchor, a 14-day past window, its views and the drill-down action) and a bare one
 * on the year view. Fixed dates: nothing depends on today.
 */
@ui("/conformance/calendar-views")
@title("Restrictions")
class CalendarViewsPage implements ComponentTreeSupplier {
  style(): string | null {
    return null;
  }
  component() {
    return new fl.Form({
      title: "Restrictions",
      content: [
        new fl.Calendar({
          month: "2027-03-10",
          view: fl.CalendarView.rolling,
          views: [fl.CalendarView.rolling, fl.CalendarView.past, fl.CalendarView.year, fl.CalendarView.month],
          events: [{ id: "min-stay", title: "Min stay 2", date: "2027-03-12", actionId: "openRestriction" }],
          days: [{ date: "2027-03-12", label: "Min 2", tone: "warning" }],
          dayActionId: "openDay",
          rollingDays: 7,
          pastDays: 14,
          viewActionId: "switchCalendarView",
        }),
        new fl.Calendar({ month: "2027-01-01", view: fl.CalendarView.year }),
      ],
    });
  }
}

@ui("/conformance/more-components")
@title("More components")
class MoreComponentsPage implements ComponentTreeSupplier {
  style(): string | null {
    return null;
  }

  component() {
    const t = (text: string) => new fl.Text({ text });
    return new fl.VerticalLayout({
      content: [
        new fl.BoardLayout({ id: "board", rows: [new fl.BoardLayoutRow({ content: [new fl.BoardLayoutItem({ content: t("Sales"), boardCols: 2 }), new fl.BoardLayoutItem({ content: t("Stock"), boardCols: 1 })] })] }),
        new fl.CarouselLayout({ id: "carousel", content: [t("Slide 1"), t("Slide 2")], auto: true, duration: 4000, dots: true, loop: true }),
        new fl.Container({ content: t("Contained") }),
        new fl.FullWidth({ content: t("Wide") }),
        new fl.Scroller({ content: t("Scrolled"), style: "height: 10rem" }),
        new fl.FormItem({ id: "item", content: [t("Field")] }),
        new fl.FormSubSection({ title: "Address", content: [t("Street")] }),
        new fl.MasterDetailLayout({ id: "md", master: t("Master"), detail: t("Detail"), orientation: "horizontal" }),
        new fl.ContextMenu({ menu: [{ label: "Orders", path: "/orders" }], wrapped: t("Right click me"), activateOnLeftClick: true }),
        new fl.Directory({ menu: [{ label: "Sales", path: "/sales", submenu: [{ label: "Orders", path: "/sales/orders" }] }] }),
        new fl.MenuBar({ options: [{ label: "Home", path: "/home" }, { label: "Help", path: "/help" }] }),
        new fl.Grid({
          id: "grid",
          content: [
            new fl.GridColumn({ id: "name", label: "Name", dataType: "string" }),
            new fl.GridGroupColumn({
              id: "occupancy",
              label: "Occupancy",
              columns: [new fl.GridColumn({ id: "adults", label: "Adults", dataType: "integer" }), new fl.GridColumn({ id: "children", label: "Children", dataType: "integer" })],
            }),
          ],
          page: { content: [{ name: "Ada", adults: 2, children: 1 }], totalElements: 1 },
          rowStripes: true,
          tree: true,
          expanded: true,
        }),
        new fl.Chat({ sseUrl: "/chat/sse" }),
        new fl.MessageList({ id: "messages", items: [{ text: "Hello", userName: "Ada" }] }),
        new fl.MessageInput({ id: "input", actionId: "send" }),
        new fl.NotFound({ title: "Not here", message: "That page does not exist", backRoute: "/", backLabel: "Home" }),
        new fl.VirtualList({ page: { content: [t("Row 1"), t("Row 2")], totalElements: 2 } }),
        new fl.CookieConsent({ message: "We use cookies", dismiss: "OK", position: "Bottom" }),
        new fl.FormEditor({ value: "{}" }),
        new fl.Workflow({ value: "<bpmn/>" }),
      ],
    });
  }
}

type Hotel = [id: string, name: string, city: string, rooms: number];

@ui("/conformance/collection-detail")
@title("Hotels")
class HotelCollection extends fl.CollectionDetail<Hotel> {
  static readonly HOTELS: Hotel[] = [
    ["h1", "Mirador Palace", "Palma", 350],
    ["h2", "Mirador Plaza", "Madrid", 500],
    ["h3", "Mirador Playa", "Cancún", 420],
  ];

  rows() {
    return HotelCollection.HOTELS;
  }
  idOf(row: Hotel) {
    return row[0];
  }
  titleOf(row: Hotel) {
    return row[1];
  }
  override captionOf(row: Hotel) {
    return row[2];
  }
  override badgesOf(row: Hotel) {
    return [{ label: `${row[3]} rooms`, color: "normal" }];
  }
  detail(row: Hotel) {
    return new fl.Text({ text: row[1] });
  }
}

type Node = [id: string, title: string, caption: string | null, children: Node[]];

@ui("/conformance/collection-detail-tree")
@title("Catalogue")
class CatalogueTree extends fl.CollectionDetail<Node> {
  static readonly CATALOGUE: Node[] = [
    [
      "rooms",
      "Rooms",
      null,
      [
        ["double", "Double room", null, []],
        ["suites", "Suites", null, [["junior", "Junior suite", null, []], ["royal", "Royal suite", "Sea view", []]]],
      ],
    ],
    ["spa", "Spa", null, [["massage", "Massage", null, []]]],
  ];

  rows() {
    return CatalogueTree.CATALOGUE;
  }
  override childrenOf(row: Node) {
    return row[3];
  }
  override selectable(row: Node) {
    return row[3].length === 0;
  }
  idOf(row: Node) {
    return row[0];
  }
  titleOf(row: Node) {
    return row[1];
  }
  override captionOf(row: Node) {
    return row[2];
  }
  detail(row: Node) {
    return new fl.Text({ text: row[1] });
  }
}

export const moreCases: Record<string, Function> = {
  "more-components": MoreComponentsPage,
  "calendar-views": CalendarViewsPage,
  "collection-detail": HotelCollection,
  "collection-detail-tree": CatalogueTree,
  "collection-detail-tree-view": CatalogueTree,
};
