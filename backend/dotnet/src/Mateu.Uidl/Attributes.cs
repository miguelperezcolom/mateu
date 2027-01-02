namespace Mateu.Uidl;

/// <summary>Marks a class as a routed Mateu view. Empty route = root. (C# analogue of Java's @UI.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class UIAttribute(string route = "") : Attribute
{
    public string Route { get; } = route;
}

/// <summary>A <c>&lt;meta&gt;</c> of the UI's index page; repeat it for several. Read from the class routed at the
/// mount, else the [App] class. (Mirrors Java's @Meta.)</summary>
[AttributeUsage(AttributeTargets.Class, AllowMultiple = true, Inherited = false)]
public sealed class MetaAttribute(string content) : Attribute
{
    public string Content { get; } = content;
    public string Name { get; init; } = "";
    public string HttpEquiv { get; init; } = "";
    public string Charset { get; init; } = "";
}

/// <summary>Page/window title for a view.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class TitleAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>An application-level context selector on the app header (the active hotel, the
/// company…): on an enum property its constants are the options, on a method the returned
/// (value, label) pairs are. The picked value is sent in the app state of every request under the
/// member's (camelCased) name.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Method | AttributeTargets.Class)]
public sealed class AppContextAttribute(string label = "") : Attribute
{
    public string Label { get; } = label;

    /// <summary>The option taken while the user has picked none: an enum member's name, or one of the options'
    /// values. None: the selector starts empty.</summary>
    public string DefaultValue { get; set; } = "";
}

/// <summary>Signature capture on a string property: a drawing canvas whose accepted strokes land
/// in the value as a PNG data URI (same self-contained contract as the uploadable image).</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class SignatureAttribute : Attribute;

/// <summary>Photo capture on a string property: the device camera, storing the shot in the value
/// as a JPEG data URI (file-input fallback opens the native camera on phones).</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class PhotoCaptureAttribute : Attribute;

/// <summary>Renders a string property as a generic file upload: a pick-file action showing the
/// chosen file's name plus a remove action (the generic sibling of the uploadable image). The
/// picked file is read client-side into a data URI (base64) stored as the field value, so the
/// file travels in the string itself and no upload endpoint is required — unless an
/// <see cref="IFileStorage"/> is registered: then the file is streamed to it and the value is a
/// <see cref="StoredFile"/> reference (<c>mateu-file:…</c>). Shorthand for the
/// "fileUpload" stereotype. (C# analogue of Java's @FileUpload.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class FileUploadAttribute(string accept = "") : Attribute
{
    /// <summary>Optional accept attribute for the file input (e.g. ".csv" or "application/pdf");
    /// travels in the field's generic attributes list under the "accept" key.</summary>
    public string Accept { get; } = accept;

    /// <summary>The largest file accepted, in bytes (0 = unset: the server default — 100 MB — when a
    /// <see cref="IFileStorage"/> is registered, 10 MB in the data-URI fallback). Travels as the
    /// <c>maxBytes</c> attribute. EXPERIMENTAL.</summary>
    public long MaxBytes { get; set; }

    /// <summary>Several files: the value is a list of references. Inferred for a <c>List&lt;string&gt;</c>
    /// property. Travels as the <c>multiple</c> attribute. EXPERIMENTAL.</summary>
    public bool Multiple { get; set; }

    /// <summary>The <see cref="IFileStorage.Name"/> of the store to upload to; blank = the default store
    /// (named <c>""</c>, or the only one registered). Travels as the <c>storage</c> attribute. EXPERIMENTAL.</summary>
    public string Storage { get; set; } = "";

    /// <summary>The reserved <see cref="Storage"/> name that never uses a store: the file always
    /// travels as a data URI in the value (for code that reads the bytes from the value itself, like
    /// the import wizard's CSV). EXPERIMENTAL.</summary>
    public const string Inline = "inline";
}

/// <summary>Chooses how a Wizard visualizes its progress: "bar" (default) or "steps" — connected
/// step bullets (the ProgressSteps component). (C# analogue of Java's @WizardProgress.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class WizardProgressAttribute(string style) : Attribute
{
    public string Style { get; } = style;
}

/// <summary>Chooses how a Wizard is laid out: "steps" (default — one step at a time),
/// "accumulative" (the current step editable under a read-only "Previous answers" recap of every
/// completed step) or "accordion" (one collapsible panel per step: the current one open and
/// editable, completed ones collapsed and read-only, upcoming ones disabled). (C# analogue of
/// Java's @WizardLayout.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class WizardLayoutAttribute : Attribute
{
    public WizardLayoutAttribute(string mode)
    {
        var normalized = (mode ?? "").Trim().ToLowerInvariant();
        if (normalized is not ("steps" or "accumulative" or "accordion"))
            throw new ArgumentException($"[WizardLayout]: '{mode}' is not steps, accumulative or accordion", nameof(mode));
        Mode = normalized;
    }

    /// <summary>steps | accumulative | accordion.</summary>
    public string Mode { get; }
}

/// <summary>Paints a horizontal divider line (&lt;hr&gt;) above the property, occupying the full
/// form width — for separating groups of contents inside a section or form without starting a new
/// section. The fluent counterpart is the Separator component.</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class SeparatorBeforeAttribute : Attribute;

/// <summary>Renders the property's VALUE as a text block instead of an input: a <c>Text</c>
/// component whose text is <c>${state.&lt;field&gt;}</c>, so it follows the state. Container is the
/// HTML element (default "p"), Size the font size (xl | l | m | s | xs; m applies nothing) and
/// NoMargins drops the block margins. (C# analogue of Java's @Text field annotation; the fluent
/// counterpart is the Text component.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class TextAttribute : Attribute
{
    public string Container { get; set; } = "p";
    public string Size { get; set; } = "m";
    public bool NoMargins { get; set; }
}

/// <summary>How many columns of its form row the field spans (Java's @Colspan). Without it a field
/// spans one column, except the intrinsically wide widgets (grid, textarea, rich text, html,
/// markdown), which span the whole row of a multi-column section.</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class ColspanAttribute(int value) : Attribute
{
    public int Value { get; } = value;
}

/// <summary>The purpose of a field about the user (Java's <c>@Autocomplete</c>; WCAG 1.3.5): an
/// HTML autocomplete token such as "email", "given-name", "tel", "postal-code" or "new-password",
/// or "off". An email field gets "email" without it. Travels as the field's <c>autocomplete</c>.</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class AutocompleteAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>The field's help text (Java's <c>@Help</c>): shown with the control and read as its
/// accessible description. Travels as the field's <c>description</c>.</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class HelpAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>Lower bound of a slider field (Java's <c>@SliderMin</c>; 0 by default).</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class SliderMinAttribute(int value) : Attribute
{
    public int Value { get; } = value;
}

/// <summary>Upper bound of a slider field (Java's <c>@SliderMax</c>; 100 by default).</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class SliderMaxAttribute(int value) : Attribute
{
    public int Value { get; } = value;
}

/// <summary>Renders a collection property (typically a list of strings) as a plain read-only
/// bulleted list (&lt;ul&gt;). Shorthand for the "bulletedList" stereotype; the fluent counterpart
/// is the BulletedList component.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class BulletedListAttribute : Attribute;

/// <summary>On a [Stereotype("combobox")] property: the options are suggestions, so what is typed is a
/// value too; on a list of strings each text confirmed with Enter is one more element.</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class AllowCustomValueAttribute : Attribute;

/// <summary>On a list property: the rows it came with are all there are (no "+", no row creation).</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class NotCreatableAttribute : Attribute;

/// <summary>On a list property: its rows have no remove.</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class NotDeletableAttribute : Attribute;

/// <summary>Renders the property's dropdown as a TREE: the options carry children (supply them by
/// implementing IOptionsSupplier). With LeavesOnly only leaf nodes are selectable.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class TreeSelectAttribute(bool leavesOnly = false) : Attribute
{
    public bool LeavesOnly { get; } = leavesOnly;
}

/// <summary>On a numeric property of a Crud entity: the listing filter becomes a min–max RANGE
/// widget (the from/to bounds travel as &lt;field&gt;_from/&lt;field&gt;_to state keys) instead of
/// an equality input. Temporal properties are ranges by default; numerics opt in with this.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class RangeFilterAttribute : Attribute;

/// <summary>Aggregate computed over a listing column (see <see cref="AggregateAttribute"/>).
/// Emitted on the wire as the lowercase Java enum names: sum|avg|min|max|count.</summary>
public enum AggregateFunction { Sum, Avg, Min, Max, Count }

/// <summary>Aggregates a listing column over the WHOLE filtered result set (not just the visible
/// page): the listing shows a totals footer with the computed value, and when combined with
/// <see cref="GroupByAttribute"/> each group's subtotal row shows the per-group value too.
/// (C# analogue of Java's @Aggregate.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class AggregateAttribute(AggregateFunction function = AggregateFunction.Sum) : Attribute
{
    public AggregateFunction Function { get; } = function;
}

/// <summary>Marks a listing/CRUD row property as the rich "primary" column (coherence-plan #6): its
/// value is the cell title, with an optional secondary caption line (<see cref="Caption"/> — another
/// property's name) and an optional leading avatar/icon (<see cref="Leading"/>). Sets the column's
/// stereotype to "primary" and its captionPath/leadingPath. (C# analogue of Java's @PrimaryColumn.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class PrimaryColumnAttribute : Attribute
{
    public string? Caption { get; init; }
    public string? Leading { get; init; }
}

/// <summary>Groups the listing rows by this column: the column becomes the implicit primary sort
/// so rows of the same value are contiguous, and the grid renders a group subtotal row whenever
/// the value changes — showing the group value, its row count over the WHOLE filtered set, and
/// the per-group value of every [Aggregate] column. One [GroupBy] column per row class.
/// (C# analogue of Java's @GroupBy.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class GroupByAttribute : Attribute
{
    /// <summary>How the groups are shown: Header (a heading row per group, the default) or Span
    /// (one row per child item, the parent's columns drawn once). (Java's @GroupBy(display), 3.0.23.)</summary>
    public GroupDisplay Display { get; set; } = GroupDisplay.Header;

    /// <summary>With Span: the parent's columns (camelCase field ids) left blank on the rows that
    /// repeat the group; empty = the group column alone. (Java's @GroupBy(columns), 3.0.23.)</summary>
    public string[] Columns { get; set; } = [];
}

/// <summary>Marks the property of a listing ROW whose value tones the whole row — a reservation
/// due out, a room out of order, a charge in dispute. The value names the tone: success, warning,
/// danger (also error), info or neutral; for an enum its constant name (lower-cased) is used, so an
/// enum whose constants are those tones works as is; a Status value uses its type. Any other value
/// leaves the row untoned. One per row class — first declared wins. Travels as
/// CrudMetadataDto.RowStatusField. (C# analogue of Java's @RowStatus.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class RowStatusAttribute : Attribute;

/// <summary>How many selected rows an action needs (design §B selection sugar): compiled by the
/// server into the button's enabledWhen — <see cref="None"/> <c>selectionCount == 0</c>,
/// <see cref="One"/> <c>selectionCount == 1</c>, <see cref="Many"/> <c>selectionCount &gt;= 1</c>
/// (also rowsSelectedRequired). (Java's Selection.)</summary>
public enum Selection
{
    Any,
    None,
    One,
    Many,
}

/// <summary>A method exposed as a button at the bottom of the page.</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class ButtonAttribute(string? label = null) : Attribute
{
    public string? Label { get; } = label;
    /// <summary>The heading of the section this button belongs to inside its group's menu.</summary>
    public string? Section { get; init; }
    /// <summary>An expression (scope state, data, appState, appData, selection, selectionCount);
    /// falsy → disabled. Re-checked by the server before the method runs.</summary>
    public string? EnabledWhen { get; init; }
    /// <summary>An expression; falsy → the button is not drawn.</summary>
    public string? VisibleWhen { get; init; }
    /// <summary>The <c>${…}</c> text shown while the button is disabled; also the server's refusal.</summary>
    public string? DisabledReason { get; init; }
    /// <summary>The <c>${…}</c> question the client asks (OK/Cancel) before dispatching.</summary>
    public string? Confirm { get; init; }
    /// <summary>How many selected rows the button needs; compiled by the server into
    /// <see cref="EnabledWhen"/> (and, for <see cref="Uidl.Selection.Many"/>, rowsSelectedRequired).</summary>
    public Selection Selection { get; init; }
    /// <summary>Buttons sharing a non-blank group are collapsed into ONE dropdown labelled with the
    /// group name, at the first one's place (Java's @Button(group)). A <c>/</c> nests.</summary>
    public string? Group { get; init; }
    /// <summary>Position among its siblings, ascending — reflection does not keep declaration
    /// order (Java's @Button(order)).</summary>
    public int Order { get; init; }
    /// <summary>The grid property (its camelCase name, e.g. <c>"lines"</c>) whose BULK BAR this
    /// button joins instead of the page's button row: the bar shows above that grid once rows are
    /// selected, a list parameter of the method receives that grid's selected rows and the
    /// button's expressions see that grid's selection. Not validated — acting on child rows is no
    /// submit of the record. Blank: a page button. (Java's @Button(forGrid).) Experimental (bulk
    /// bar, since 3.0.23).</summary>
    public string? ForGrid { get; init; }
}

/// <summary>A method exposed as a button on the page header's TOOLBAR (Java's <c>@Toolbar</c>):
/// labelled <see cref="Label"/>, else its [Label], else the humanized method name; styled
/// <see cref="ButtonStyle"/> (primary | secondary | tertiary | tertiaryInline; null = the
/// renderer's default), coloured <see cref="ButtonColor"/> (normal | success | error | contrast…),
/// sized <see cref="ButtonSize"/> (small | large…), with <see cref="SeparatorBefore"/> drawing a
/// separator before it and <see cref="Order"/> placing it among its siblings (ascending).
/// Advertised as an action like a [Button], with client and server validation. Beside
/// [ListToolbarButton] it only DRESSES the bulk button (Java's @Toolbar next to
/// @ListToolbarButton): the button stays on the listing toolbar.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class ToolbarAttribute(string? label = null) : Attribute
{
    public string? Label { get; } = label;
    public string? ButtonStyle { get; init; }
    /// <summary>The colour role; null or "none" = the default colour (Java's buttonColor).</summary>
    public string? ButtonColor { get; init; }
    /// <summary>The size; null or "none" = the default size (Java's buttonSize).</summary>
    public string? ButtonSize { get; init; }
    /// <summary>Draws a separator before this button (Java's separatorBefore).</summary>
    public bool SeparatorBefore { get; init; }
    /// <summary>Position among its siblings, ascending — reflection does not keep declaration
    /// order (Java's order).</summary>
    public int Order { get; init; }
    /// <summary>Toolbar buttons sharing a non-blank group are collapsed into ONE dropdown labelled
    /// with the group name (Java's group). A <c>/</c> nests: <c>"Documents/Print"</c> is the
    /// submenu "Print" inside the group "Documents".</summary>
    public string? Group { get; init; }
    /// <summary>This button is its group's PRIMARY action: the group renders as a SPLIT button —
    /// this one runs from the button, the others behind its ▾ (Java's groupPrimary).</summary>
    public bool GroupPrimary { get; init; }
    /// <summary>The heading of the section this button belongs to inside its group's menu.</summary>
    public string? Section { get; init; }
    /// <summary>An expression (scope state, data, appState, appData, selection, selectionCount);
    /// falsy → disabled. Re-checked by the server before the method runs.</summary>
    public string? EnabledWhen { get; init; }
    /// <summary>An expression; falsy → the button is not drawn.</summary>
    public string? VisibleWhen { get; init; }
    /// <summary>The <c>${…}</c> text shown while the button is disabled; also the server's refusal.</summary>
    public string? DisabledReason { get; init; }
    /// <summary>The <c>${…}</c> question the client asks (OK/Cancel) before dispatching.</summary>
    public string? Confirm { get; init; }
    /// <summary>How many selected rows the button needs; compiled by the server into
    /// <see cref="EnabledWhen"/> (and, for <see cref="Uidl.Selection.Many"/>, rowsSelectedRequired).</summary>
    public Selection Selection { get; init; }
}

/// <summary>Declares a method as a server-side ACTION without rendering a button for it: the
/// target of an undoable toast (Message.Undoable's undo action id), of a returned RunAction flow
/// step, a drawer/dialog opener fired from client code… Only declared actions can be invoked
/// from the wire — a public method that is neither marked ([Action]/[Button]/[Fab],
/// [ListToolbarButton] for bulk row actions) nor advertised by the view (an [OnRowSelected]
/// value, a [SubscribeTo] action, an ActionId of its component tree) is NOT an action.
/// (C# analogue of Java's @Action.)</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class ActionAttribute : Attribute;

/// <summary>
/// Per-action transport knobs. Composes with [Button]/[Toolbar]/[Fab] on the same method — it
/// declares nothing about the UI, only how the CLIENT should call this action.
///
/// <para><c>TimeoutMillis</c>: how long to wait before giving up, in ms (0 = the client default,
/// 60s). One global ceiling cannot serve both a type-ahead lookup, which should give up in
/// seconds so the user can retype, and a report export, which may legitimately run for minutes.
/// </para>
///
/// <para><c>Idempotent</c>: re-running this action cannot apply the same change twice, so the
/// client may retry it by itself after a transient network failure. Only for genuine reads or
/// naturally idempotent writes — when a request times out the client does NOT know whether the
/// server processed it, so marking a create idempotent risks a silent duplicate.</para>
/// </summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class ActionOptionsAttribute : Attribute
{
    public int TimeoutMillis { get; init; }
    public bool Idempotent { get; init; }

    /// <summary>Runs without the busy veil / pending marker (Java's @Action(background)).</summary>
    public bool Background { get; init; }

    /// <summary>The client calls it over the SSE endpoint (Java's @Action(sse)); a method returning
    /// a LongTaskRun streams anyway.</summary>
    public bool Sse { get; init; }

    /// <summary>Asks the user to confirm before sending (Java's @Action(confirmationRequired)),
    /// with the optional texts below (blank = the renderer's own wording).</summary>
    public bool ConfirmationRequired { get; init; }
    public string? ConfirmationTitle { get; init; }
    public string? ConfirmationMessage { get; init; }
    public string? ConfirmationText { get; init; }
    public string? ConfirmationDenialText { get; init; }

    /// <summary>The client navigates to this URL instead of calling the server (Java's @Action(href)).</summary>
    public string? Href { get; init; }

    /// <summary>The client runs this script instead of calling the server (Java's @Action(js);
    /// renderers run it only where RunJS is enabled).</summary>
    public string? Js { get; init; }

    /// <summary>The client dispatches this DOM event (with <see cref="CustomEventDetail"/>) instead
    /// of calling the server (Java's @Action(customEventName, customEventDetail)).</summary>
    public string? CustomEventName { get; init; }
    public string? CustomEventDetail { get; init; }

    /// <summary>What the mobile app does when the action cannot reach the server (Java's
    /// @Action(offline)): <see cref="OfflinePolicy.Queue"/> keeps it in its send queue and sends it
    /// once when the connection is back, with an Idempotency-Key the server honours. Only for
    /// writes that still make sense later. Experimental (3.0 GA).</summary>
    public OfflinePolicy Offline { get; init; }

    /// <summary>What the pressed button says while the action runs (<c>"Saving…"</c>; Java's
    /// @Action(busyLabel)); the client always shows a spinner inside the busy button. Null or blank
    /// keeps the button's own label. Translated like the button labels (<c>${i18n.key}</c> works).
    /// No effect on background actions. Experimental (busy button, since 3.2).</summary>
    public string? BusyLabel { get; init; }

    /// <summary>The confirmation dialog's title when <see cref="ConfirmationTitle"/> is not set
    /// (Java's @Action(modalTitle)); translated like the button labels.</summary>
    public string? ModalTitle { get; init; }
}

/// <summary>What a client without connection does with an action (Java's OfflinePolicy).
/// Experimental (3.0 GA).</summary>
public enum OfflinePolicy
{
    /// <summary>Fails while offline, like any other request (the default).</summary>
    Fail,
    /// <summary>The app queues it and sends it once when the connection is back.</summary>
    Queue,
}

/// <summary>Makes a button call an arbitrary (non-Mateu) REST endpoint CLIENT-SIDE instead of
/// dispatching to the Mateu server: the renderer calls <see cref="Url"/> directly with the
/// interpolated <see cref="Body"/>, then applies the response — shows <see cref="SuccessMessage"/>
/// as a toast and, when <see cref="ResultPath"/> is set, merges the object at that path in the JSON
/// response into the form state (so bound fields refresh). Put it on a method that is ALSO a
/// [Button]/[Toolbar]. Url/Headers/Body support <c>${state.x}</c> interpolation. (C# analogue of
/// Java's @RestAction.)</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class RestActionAttribute(string url) : Attribute
{
    public string Url { get; } = url;

    /// <summary>The name of a REST source catalogue entry to take the endpoint from (sources.yaml /
    /// [RestSource] / IRestSourceCatalogSupplier); blank = inline (<see cref="Url"/>). Paths declared
    /// here still win over the entry's. Use the parameterless form: <c>[RestAction(Source = "countries")]</c>.</summary>
    public string Source { get; init; } = "";

    /// <summary>By reference: the endpoint comes from the catalogue entry named by <see cref="Source"/>.</summary>
    public RestActionAttribute() : this("") { }
    public string Method { get; init; } = "POST";

    /// <summary>Request headers as "Name: Value" strings (values interpolated).</summary>
    public string[] Headers { get; init; } = [];
    public string Body { get; init; } = "";

    /// <summary>A toast shown on a 2xx response (interpolated); blank shows none.</summary>
    public string SuccessMessage { get; init; } = "";

    /// <summary>A dot path to the object in the response to merge into the form state; blank merges
    /// nothing (fire-and-toast).</summary>
    public string ResultPath { get; init; } = "";

    /// <summary>Fetch through the Mateu SERVER (proxy mode): no CORS, and ${secret.X} auth is
    /// injected server-side from a secrets provider. Default false (client-direct).</summary>
    public bool Proxy { get; init; }
}

/// <summary>Loads a screen's initial data from an arbitrary (non-Mateu) REST endpoint, fetched
/// CLIENT-SIDE on entry: when the view mounts the renderer calls <see cref="Url"/> directly and
/// merges the object at <see cref="ResultPath"/> in the JSON response into the form state, so the
/// fields arrive populated. Reuses the [RestAction] machinery (a synthetic __restdata__ action +
/// an OnLoad trigger). Url/Headers/Body support <c>${state.x}</c> interpolation. (C# analogue of
/// Java's @RestData.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class RestDataAttribute(string url) : Attribute
{
    public string Url { get; } = url;

    /// <summary>The name of a REST source catalogue entry to take the endpoint from (sources.yaml /
    /// [RestSource] / IRestSourceCatalogSupplier); blank = inline (<see cref="Url"/>). Paths declared
    /// here still win over the entry's. Use the parameterless form: <c>[RestData(Source = "countries")]</c>.</summary>
    public string Source { get; init; } = "";

    /// <summary>By reference: the endpoint comes from the catalogue entry named by <see cref="Source"/>.</summary>
    public RestDataAttribute() : this("") { }
    public string Method { get; init; } = "GET";

    /// <summary>Request headers as "Name: Value" strings (values interpolated).</summary>
    public string[] Headers { get; init; } = [];
    public string Body { get; init; } = "";

    /// <summary>A dot path to the object in the response to merge into the form state; blank merges
    /// the whole response object.</summary>
    public string ResultPath { get; init; } = "";

    /// <summary>Fetch through the Mateu SERVER (proxy mode): no CORS, and ${secret.X} auth is
    /// injected server-side from a secrets provider. Default false (client-direct).</summary>
    public bool Proxy { get; init; }
}

/// <summary>An overridden display label for a field, method or enum member.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Method | AttributeTargets.Class | AttributeTargets.Field)]
public sealed class LabelAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>Marks a class as the application shell (header + menu). Its [MenuItem] methods are the menu.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class AppAttribute(string title) : Attribute
{
    public string Title { get; } = title;

    /// <summary>The base path this app is served at (coherence-plan #5): <c>[App("Shop", Route =
    /// "/shop")]</c> declares BOTH that the class is an app AND its route — the single attribute a
    /// newcomer reaches for, equivalent to <c>[UI("/shop")] [App("Shop")]</c>. Blank (the default)
    /// means the route is carried by a separate <c>[UI]</c> on the same class, exactly as before.
    /// When both are set, <c>[App].Route</c> wins.</summary>
    public string Route { get; set; } = "";

    /// <summary>Navigation chrome: "" = auto (Java's @App(AUTO) decision table: grouped menu →
    /// MENU_ON_TOP, more than 7 top-level entries → HAMBURGER_MENU, flat leaf menu → TABS), or an
    /// explicit value, which always wins — use the <see cref="AppVariant"/> constants
    /// (TABS | MENU_ON_TOP | MENU_ON_LEFT | HAMBURGER_MENU | HAMBURGER_SECTIONS | TILES | RAIL).</summary>
    public string Variant { get; set; } = "";

    /// <summary>Show the always-present "command center" FAB (the Ask-Oracle pattern): a floating
    /// button opening a full-screen palette that unifies navigation (the whole menu), global entity
    /// search (when the app implements IGlobalSearchSupplier), recent screens and the AI assistant.
    /// Opt-in; also toggled by ⌘K/Ctrl+K. (C# analogue of Java's @App(commandCenter=true).)</summary>
    public bool CommandCenter { get; set; }

    /// <summary>Render the app without its navigation chrome (header, menu/tabs) — content fills the
    /// viewport and the only way to move around is the command-center FAB. Implies CommandCenter.</summary>
    public bool Chromeless { get; set; }

    /// <summary>Keyboard ACCESS KEYS: holding Alt shows a key next to every visible button and tab
    /// (the declared shortcut when there is one, otherwise a letter of its label assigned
    /// automatically) and Alt+that letter activates it. Opt-in. (C# analogue of Java's
    /// @App(accessKeys=true).)</summary>
    public bool AccessKeys { get; set; }

    /// <summary>A light/dark switch on the app header (the choice is remembered in the browser).
    /// Opt-in. (C# analogue of Java's @App(themeToggle=true).)</summary>
    public bool ThemeToggle { get; set; }

    /// <summary>The colour scheme the app opens in until the user flips the theme toggle:
    /// <see cref="ColorScheme.System"/> (the default) follows the device. The user's stored choice
    /// always wins. (C# analogue of Java's @App(defaultColorScheme).)</summary>
    public ColorScheme DefaultColorScheme { get; set; } = ColorScheme.System;

    /// <summary>LIVE UPDATES: every browser keeps one event stream open (shared by its tabs) through
    /// which the server pushes header-value changes (<see cref="LiveHeaderValues.Publish"/>) to every
    /// session. Opt-in. (C# analogue of Java's @App(liveUpdates).) EXPERIMENTAL.</summary>
    public bool LiveUpdates { get; set; }

    /// <summary>RECORD PRESENCE: on a record page each signed-in user sees who else has the same
    /// record open — and who is EDITING it, with a warning — so two people do not overwrite each
    /// other. The changes travel on the app event stream (one per browser). In memory per process
    /// unless the app registers an <see cref="IPresenceStore"/>. Opt-in. (C# analogue of Java's
    /// @App(presence).) EXPERIMENTAL.</summary>
    public bool Presence { get; set; }

    /// <summary>WebMCP: in a browser that implements WebMCP (<c>document.modelContext</c>) the page offers
    /// the browser's AI agent tools to read the screen, fill in its fields, press its actions and
    /// navigate the menu, as the user. Opt-in and experimental. (C# analogue of Java's
    /// @App(webMcp = true).)</summary>
    public bool WebMcp { get; set; }

    /// <summary>OS-LEVEL NOTIFICATIONS: a new inbox entry and a background task that finished also
    /// raise an operating-system notification while the app is not in front (the Web Notifications
    /// API, local notifications on a phone). Permission is asked only from a user gesture in the
    /// bell / task center. Opt-in. (C# analogue of Java's @App(osNotifications).) EXPERIMENTAL.</summary>
    public bool OsNotifications { get; set; }

    /// <summary>The notification bell without an INotificationsSupplier: it lists what the
    /// IInboxStore keeps for the caller (the inbox Messages of its answers). Opt-in. (C# analogue
    /// of Java's @App(inbox).) EXPERIMENTAL.</summary>
    public bool Inbox { get; set; }

    /// <summary>IDLE-SESSION WARNING: after this many minutes without activity (any tab) a modal
    /// counts down <see cref="IdleWarningSeconds"/>; "Stay signed in" runs the app-level
    /// <c>_keep-alive</c> action (<see cref="IKeepAliveHandler"/>), "Sign out" goes to
    /// <see cref="IdleSignOutUrl"/>. 0 (the default): off. EXPERIMENTAL.</summary>
    public int IdleTimeoutMinutes { get; set; }

    /// <summary>How long the idle warning counts down. Default 60 seconds.</summary>
    public int IdleWarningSeconds { get; set; } = 60;

    /// <summary>Where "Sign out" goes (a full page load); blank = the app's route, else "/".</summary>
    public string IdleSignOutUrl { get; set; } = "";

    /// <summary>"Open on mobile": an app header action that shows a QR code of this app (and the
    /// current route) for the generic Mateu mobile app, or — on a phone — an "Open in the Mateu app"
    /// link. Opt-in. EXPERIMENTAL (mobile app, 3.0 beta). (C# analogue of Java's
    /// @App(mobileQr=true).)</summary>
    public bool MobileQr { get; set; }

    /// <summary>Extra capability tokens this app REQUIRES from its host renderer, beyond the ones
    /// derived from the app's own metadata — for anything the derivation cannot see. They are added
    /// to AppMetadataDto.RequiredCapabilities (sorted + deduped) so a host can check it PROVIDES
    /// them all. (C# analogue of Java's @App(requires = {...}).)</summary>
    public string[] Requires { get; set; } = [];

    /// <summary>How the content area is arranged: "SINGLE_SLOT" (the default) or "SPLIT" (two
    /// panes). (C# analogue of Java's @App(layout).)</summary>
    public string Layout { get; set; } = "SINGLE_SLOT";

    /// <summary>The app's accent colour (a CSS colour) for the shell's chrome; blank = the theme's.
    /// (C# analogue of Java's @App(accentColor).)</summary>
    public string AccentColor { get; set; } = "";

    /// <summary>The page width of every page of this app that declares none ([PageWidth] /
    /// IPageWidthSupplier): applied between a page's own declaration and the renderer's inference —
    /// declared page &gt; app default &gt; inferred. Auto (the default) keeps the inference.
    /// (C# analogue of Java's @App(pageWidth), since 3.0.22.)</summary>
    public PageWidthStyle PageWidth { get; set; } = PageWidthStyle.Auto;

    /// <summary>How dense every screen of the app is drawn: Compact condenses forms, listings and
    /// the shell's chrome like a page's [Compact] does for one page; Default keeps the design
    /// system's spacing. (C# analogue of Java's @App(density), since 3.0.23.)</summary>
    public Density Density { get; set; } = Density.Default;

    /// <summary>Offers the user a "Compact view" switch next to the theme toggle; their choice is
    /// kept on the device. (C# analogue of Java's @App(densityToggle), since 3.0.23.)</summary>
    public bool DensityToggle { get; set; }

    /// <summary>The AI assistant's entry label and icon; blank = the renderer's. (C# analogue of
    /// Java's @App(askLabel, askIcon).)</summary>
    public string AskLabel { get; set; } = "";

    public string AskIcon { get; set; } = "";

    /// <summary>Inline CSS / CSS classes of the app shell (Java's @Style / @CssClasses on the app class).</summary>
    public string Style { get; set; } = "";

    public string CssClasses { get; set; } = "";

    /// <summary>How the app offers the way back up: <see cref="Uidl.BackLink.Breadcrumbs"/> (the
    /// default, the automatic trail) or <see cref="Uidl.BackLink.Parent"/> — ONE "← Parent" link to
    /// the nearest route above the app's that resolves to a screen, labelled with that screen's
    /// [Title] (else its last segment humanized), and no breadcrumb trail: the OCI-console style
    /// for a record master opened from a listing. (C# analogue of Java's @App(backLink).)</summary>
    public BackLink BackLink { get; set; } = BackLink.Breadcrumbs;
}

/// <summary>How a screen offers the way back up (<c>[App(BackLink = …)]</c>, <c>AppShell.BackLink</c>,
/// a YAML shell's <c>backLink:</c>). The C# mirror of Java's <c>BackLink</c> enum.</summary>
public enum BackLink
{
    /// <summary>The automatic breadcrumb trail (the default).</summary>
    Breadcrumbs,

    /// <summary>A "← Parent" link to the nearest route above this one that resolves to a screen,
    /// labelled with that screen's title; the pages inside this app show no breadcrumb trail.</summary>
    Parent,
}

/// <summary>The app header's logo (a URL). (C# analogue of Java's @Logo.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class LogoAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>The browser tab's icon (a URL): on the app class, the app's; on a view class, the
/// page's while it is shown. (C# analogue of Java's @FavIcon.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class FavIconAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>A component shown in the app header (slot <c>widgets</c>): on a public property of the
/// [App] class whose value is an <see cref="IComponent"/>. An <see cref="IWidgetSupplier"/> app
/// class wins over these. (C# analogue of Java's @Widget.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class WidgetAttribute : Attribute;

/// <summary>Implemented by the [App] class to compute the app header's widgets per request (slot
/// <c>widgets</c>); wins over [Widget] properties. (C# analogue of Java's WidgetSupplier.)</summary>
public interface IWidgetSupplier
{
    IReadOnlyList<IComponent> Widgets();
}

/// <summary>The app's navigation drawer starts closed. (C# analogue of Java's @DrawerClosed.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class DrawerClosedAttribute : Attribute;

/// <summary>Turns the automatic breadcrumb trail off: on the [UI] app class, for every page of the
/// app; on a page class, for that page (a home, a welcome, a wizard). A trail the page declares
/// ([Breadcrumb] / IBreadcrumbsSupplier) still shows. (C# analogue of Java's @NoBreadcrumbs.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class NoBreadcrumbsAttribute : Attribute;

/// <summary>One crumb of the breadcrumb trail a page DECLARES above its content, in declaration
/// order (repeat the attribute for each). (C# analogue of Java's @Breadcrumbs({@Breadcrumb(label,
/// url)}); an IBreadcrumbsSupplier on the page wins over it.)</summary>
[AttributeUsage(AttributeTargets.Class, AllowMultiple = true)]
public sealed class BreadcrumbAttribute(string label, string url) : Attribute
{
    public string Label { get; } = label;
    public string Url { get; } = url;
}

/// <summary>Implemented by a page to supply the breadcrumb trail shown above its content (wins over
/// [Breadcrumb]); null = declares none. (C# analogue of Java's BreadcrumbsSupplier.)</summary>
public interface IBreadcrumbsSupplier
{
    IReadOnlyList<Breadcrumb>? Breadcrumbs();
}

/// <summary>Implemented by a page to give a tone to its key figures ([Kpi]) and its tabs, so what
/// needs attention stands out. A tab in Warning or Danger shows a warning sign beside its count, or
/// on its own. (C# analogue of Java's ToneSupplier.)</summary>
public interface IToneSupplier
{
    /// <summary>The tone of a key figure (the name of its property or method) or of a tab (asked
    /// by its key, then by its label); null or None for none.</summary>
    StatusType? ToneOf(string name);
}

/// <summary>What the UI manifest (<c>GET {base}/mateu/v3/manifest</c>) tells the generic Mateu
/// mobile app about this app: its name, short name, icon and theme colour (defaults: the [App]
/// title, the title again, none, none), the minimum app version, and — when both the issuer and the
/// client id are set — the OIDC identity provider the host app trusts. Mateu never validates a token:
/// the manifest only tells the client where to log in. Every value is overridden by its environment
/// variable (MATEU_MOBILE_NAME, MATEU_MOBILE_SHORT_NAME, MATEU_MOBILE_ICON, MATEU_MOBILE_THEME_COLOR,
/// MATEU_MOBILE_MIN_APP_VERSION, MATEU_MOBILE_OIDC_ISSUER, MATEU_MOBILE_OIDC_CLIENT_ID,
/// MATEU_MOBILE_OIDC_SCOPES), which suits values that vary per environment. Blank = unset.
/// EXPERIMENTAL (mobile app, 3.0 beta). (C# analogue of Java's @MobileApp.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class MobileAppAttribute : Attribute
{
    /// <summary>The app's name on the phone; blank = the [App] title.</summary>
    public string Name { get; set; } = "";

    /// <summary>A short name for small places (home list, switcher); blank = the name.</summary>
    public string ShortName { get; set; } = "";

    /// <summary>The icon: an absolute URL, a data URI, or a path the client resolves against the
    /// manifest URL. Blank = none.</summary>
    public string Icon { get; set; } = "";

    /// <summary>A CSS colour, e.g. "#1f6feb". Blank = none.</summary>
    public string ThemeColor { get; set; } = "";

    /// <summary>The oldest Mateu app version that can open this UI; blank = "1.0.0".</summary>
    public string MinAppVersion { get; set; } = "";

    /// <summary>The OIDC issuer URL the host app trusts.</summary>
    public string OidcIssuer { get; set; } = "";

    /// <summary>The OIDC client id the mobile app logs in as.</summary>
    public string OidcClientId { get; set; } = "";

    /// <summary>The scopes to request; empty = openid + profile.</summary>
    public string[] Scopes { get; set; } = [];
}

/// <summary>AI chat on the app: a floating button opens a chat panel that streams its answers
/// from the given Server-Sent-Events endpoint. The endpoint is yours to implement — the panel
/// POSTs {message, sessionId, menuContext?} with Accept: text/event-stream and renders the
/// "data:" chunks as the streamed reply. (C# analogue of Java's @AI.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class AIAttribute(string sse) : Attribute
{
    /// <summary>URL of the SSE chat endpoint.</summary>
    public string Sse { get; } = sse;

    /// <summary>The text of the chat panel's Follow mode button while it is OFF (the toggle that
    /// decides whether the view follows the assistant or stays where the user is). Empty = the
    /// renderer's own, in the user's language ("Follow", "Seguir"). (Java's <c>@AI(followLabel)</c>.)
    /// Experimental (since 3.0).</summary>
    public string FollowLabel { get; set; } = "";

    /// <summary>The text of the Follow mode button while it is ON (its default state). Empty = the
    /// renderer's own ("Following", "Siguiendo"). (Java's <c>@AI(followingLabel)</c>.)
    /// Experimental (since 3.0).</summary>
    public string FollowingLabel { get; set; } = "";

    /// <summary>Path (or absolute url) where the agent keeps the user's conversations, e.g.
    /// "/ai/api/conversations": the chat panel then offers New conversation and a History of the
    /// user's conversations, and shows an agent's declared state. Empty = none. (Java's
    /// <c>@AI(conversations)</c>.) Experimental (since 3.1).</summary>
    public string Conversations { get; set; } = "";
}

/// <summary>A menu entry on an [App] class: a parameterless method returning the target view instance.</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class MenuItemAttribute(string? label = null) : Attribute
{
    public string? Label { get; } = label;

    /// <summary>Folder this entry nests under (entries sharing a Group become its submenu);
    /// empty = a top-level leaf entry.</summary>
    public string Group { get; set; } = "";

    /// <summary>The entry's text when it shows as a card (its group is a [MenuGroup] with
    /// Display = "cards").</summary>
    public string Description { get; set; } = "";

    /// <summary>The entry's icon (e.g. "vaadin:calendar"), shown on its card.</summary>
    public string Icon { get; set; } = "";

    /// <summary>The entry's image (a URL or a data URI), shown on its card.</summary>
    public string Image { get; set; } = "";
}

/// <summary>The look of a menu folder declared through [MenuItem(Group = …)], on the [App] class.
/// Display = "cards" opens the folder as a panel of CARDS (title, description, icon/image, and
/// each entry's own children as the card's actions) instead of the usual list — like the product
/// menus of a docs site. Description/Icon/Image style the folder itself when it is a card of an
/// enclosing cards group ("Bookings/Reservations" addresses a nested folder).
/// (C# analogue of Java's @Menu(display, description, image) + @Icon on a group field.)</summary>
/// <summary>How a menu group shows its entries (the values of [MenuGroup(Display = …)]).
/// (Mirrors Java's io.mateu.uidl.data.MenuDisplay.)</summary>
public static class MenuDisplay
{
    public const string List = "list";
    public const string Cards = "cards";
}

[AttributeUsage(AttributeTargets.Class, AllowMultiple = true)]
public sealed class MenuGroupAttribute(string group) : Attribute
{
    /// <summary>The folder path, as used in [MenuItem(Group = …)].</summary>
    public string Group { get; } = group;

    /// <summary>"cards" opens the folder as a card panel; empty = the usual list.</summary>
    public string Display { get; set; } = "";

    public string Description { get; set; } = "";
    public string Icon { get; set; } = "";
    public string Image { get; set; } = "";
}

/// <summary>A FEDERATED menu entry on the [App] class: the option points at another Mateu backend
/// by base URL — the frontend fetches the remote app's menu itself and mounts its views, so
/// several services compose into one shell at runtime. With Explode the remote menu's entries are
/// inlined at this level instead of nesting under the label.
/// (C# analogue of Java's RemoteMenu.)</summary>
[AttributeUsage(AttributeTargets.Class, AllowMultiple = true)]
public sealed class RemoteMenuAttribute(string label, string baseUrl) : Attribute
{
    public string Label { get; } = label;
    public string BaseUrl { get; } = baseUrl;

    /// <summary>Route inside the remote backend ("" = its root app).</summary>
    public string Route { get; set; } = "";

    /// <summary>Inline the remote entries at this level instead of nesting under Label.</summary>
    public bool Explode { get; set; }

    /// <summary>The section's own path in this shell (Java's <c>@Menu</c> field name, e.g.
    /// <c>"/workflow"</c>): the route prefix the remote's screens live under, sent as the option's
    /// <c>routePrefix</c> so the renderer knows the active section and the first breadcrumb before the
    /// remote answers. Blank (the default) = no prefix is claimed.</summary>
    public string Path { get; set; } = "";
}

/// <summary>Groups the following fields under a titled section (card) in a form.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class, AllowMultiple = false)]
public sealed class SectionAttribute(string caption) : Attribute
{
    public string Caption { get; } = caption;

    /// <summary>Assigns the section to a [Zone] column ([Zone]s on the class lay sections out
    /// side by side); unrecognised zones fall into a trailing flexible column.</summary>
    public string Zone { get; set; } = "";

    /// <summary>When true the section renders as a property list: every data field becomes a
    /// read-only row (plain-text value, label left / value right, divider between rows) stacked
    /// in a single column. (C# analogue of Java's @Section(propertyList=true).)</summary>
    public bool PropertyList { get; set; }

    /// <summary>When true the section is not framed: no card wrapper and no padding — its content
    /// sits bare on the page. For bands whose content brings its own chrome. (C# analogue of
    /// Java's @Section(frameless=true).)</summary>
    public bool Frameless { get; set; }

    /// <summary>Section affordance (the Redwood section edit action): the name of an action method
    /// of the form that edits this section — an "Edit" button on the section's title row. Empty =
    /// none. (Java's @Section(editAction).)</summary>
    public string EditAction { get; set; } = "";

    /// <summary>Section affordance: the name of an action method that adds an item to this section —
    /// an "Add" button on the title row. Empty = none. (Java's @Section(addAction).)</summary>
    public string AddAction { get; set; } = "";

    /// <summary>Section affordance: the name of an action method that shows the rest of what this
    /// section summarises — a "View more" button under its content. Empty = none. (Java's
    /// @Section(viewMoreAction).)</summary>
    public string ViewMoreAction { get; set; } = "";

    /// <summary>The section's card is PINNED (position: sticky) while the rest of the form scrolls —
    /// several sticky sections stack under the page header. (Java's @Section(sticky).)</summary>
    public bool Sticky { get; set; }

    /// <summary>The section's own column count; 0 (the default) = the form's ([FormLayout] or the
    /// inferred one). An explicit 1 stacks this section even on a two-column form. (Java's
    /// @Section(columns).)</summary>
    public int Columns { get; set; }

    /// <summary>The section's width when it is drawn as a panel beside others (a
    /// <see cref="FoldoutDetailAttribute">[FoldoutDetail]</see> class's foldout panels).
    /// <see cref="PanelWidth.Auto"/>, the default, sizes it by its content; the others fix it.
    /// (Java's @Section(panelWidth).)</summary>
    public PanelWidth PanelWidth { get; set; } = PanelWidth.Auto;

    /// <summary>Inline CSS of the section's content. (Java's @Section(style).)</summary>
    public string Style { get; set; } = "";

    /// <summary>A DENSE read-only header: every data field of the section becomes a property CELL
    /// (label above value, plain-text value) laid out in <see cref="Columns"/> columns (4 when
    /// unset) — the header of a master–detail record. Grid and component fields stay as they are.
    /// Wins over <see cref="PropertyList"/>. (Java's @Section(dense).) Experimental (dense header,
    /// since 3.0.23).</summary>
    public bool Dense { get; set; }
}

/// <summary>A named column of a multi-column form. Declare several on the class (order matters)
/// and assign each [Section(Zone = ...)] to one — the sections lay out side by side, each zone a
/// vertical column of its section cards. Width like "64%" fixes the column; empty shares the
/// remaining space. (C# analogue of Java's @Zones/@Zone.)</summary>
[AttributeUsage(AttributeTargets.Class, AllowMultiple = true)]
public sealed class ZoneAttribute(string name, string width = "") : Attribute
{
    public string Name { get; } = name;
    public string Width { get; } = width;
}

/// <summary>How wide a section is when it is drawn as a panel beside others — a
/// <see cref="FoldoutDetailAttribute">[FoldoutDetail]</see>'s foldout panels. <c>Auto</c> sizes it by
/// its content: narrow for a few short fields, medium for a longer form, wide for a list, a table or
/// a component. (C# analogue of Java's PanelWidth.)</summary>
public enum PanelWidth
{
    Auto,
    Narrow,
    Medium,
    Wide,
}

/// <summary>Renders the READ-ONLY view of a record of this class (a crud's view page, an editable
/// view in view mode) as a foldout: an overview with the sections named in <see cref="Overview"/>
/// (default: the first section with something to show, drawn as a property list) plus one lateral
/// panel per remaining [Section]. A field with no value (null, blank, an empty collection) is left
/// out, and so is a section left with nothing to show. Editing and creating keep the regular form.
/// (C# analogue of Java's @FoldoutDetail.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class FoldoutDetailAttribute : Attribute
{
    /// <summary>The [Section] captions whose fields make the overview, in this order. Empty = the
    /// first section with something to show.</summary>
    public string[] Overview { get; set; } = [];

    /// <summary>Section captions whose panels start folded (closed); every other panel starts open.</summary>
    public string[] Folded { get; set; } = [];

    /// <summary>Where the overview sits: "vertical" (default, on the left with the panels to its
    /// right) or "horizontal" (across the top).</summary>
    public string Orientation { get; set; } = "vertical";
}

/// <summary>On a <see cref="Crud{T}"/>: the record list and the create/edit form are visible at
/// the same time — the form opens in a NON-MODAL drawer docked beside the listing (the list stays
/// usable), the creation form has no Cancel and saving refreshes the listing in place. Implies
/// <see cref="Crud{T}.EditInDrawer"/>. The port idiom of Java's @SplitCrud (Java splits its crud
/// mediator's content area; the ports have no mediator).</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class SplitCrudAttribute : Attribute;

/// <summary>Lays the form's section cards out side by side in one horizontal row (equal shares)
/// instead of stacking them. [Zone] columns take precedence when both are declared.
/// (C# analogue of Java's @FoldedLayout.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class FoldedLayoutAttribute : Attribute;

/// <summary>Where a form's field labels sit. Selected with <see cref="FormLayoutAttribute.LabelsAside"/>.
/// (C# analogue of Java's LabelsAsideMode.)</summary>
public enum LabelsAsideMode
{
    /// <summary>Infer from the form's shape (default): labels-aside only for dense single-column
    /// forms of short-labelled, single-line widgets; anything else keeps labels on top.</summary>
    Auto,

    /// <summary>Force labels aside (to the left of the field) — the dense backoffice data-entry idiom.</summary>
    Aside,

    /// <summary>Force labels on top of the field.</summary>
    Top,
}

/// <summary>Form layout options for a view class: the responsive grid's column count and where
/// the field labels sit. (C# analogue of Java's @FormLayout.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class FormLayoutAttribute : Attribute
{
    /// <summary>Maximum columns of the responsive form grid. 0 (the default) = unset: Mateu decides
    /// from the form's size — ONE column up to 6 visible fields, TWO from 7 on (like Java's
    /// columns()). Any explicit value ≥ 1 wins; <c>Columns = 2</c> keeps the two-column look of a
    /// small form.</summary>
    public int Columns { get; set; }

    /// <summary>Where the field labels sit. Default <see cref="LabelsAsideMode.Auto"/>: Mateu
    /// infers it from the form's shape (labels-aside only for dense single-column forms of
    /// short-labelled, single-line widgets; see LabelsAsideInference). An explicit
    /// <see cref="LabelsAsideMode.Aside"/>/<see cref="LabelsAsideMode.Top"/> always wins over the
    /// inference.</summary>
    public LabelsAsideMode LabelsAside { get; set; } = LabelsAsideMode.Auto;
}

/// <summary>A subtitle shown under the page title.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class SubtitleAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>The small line of text shown ABOVE the page title (the Oracle Redwood overlineText
/// header element) — a category, a parent context or a step marker. (Mirrors Java's
/// <c>@Overline</c>.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class OverlineAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>What the header shows while the title is still empty (the Oracle Redwood
/// pageTitlePlaceholder header element) — the create-mode affordance, e.g. "New booking…". A
/// placeholder, not a default: it never overrides a title. (Mirrors Java's
/// <c>@TitlePlaceholder</c>.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class TitlePlaceholderAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

public enum BannerTheme { Info, Success, Warning, Danger }

/// <summary>An action-returned page banner: return one, or a list, from an action/toolbar method.</summary>
public sealed record PageBanner(BannerTheme Theme = BannerTheme.Info, string? Title = null, string? Description = null)
{
    /// <summary>Shows a dismiss button.</summary>
    public bool Closeable { get; init; }

    /// <summary>Auto-dismisses after this many seconds; 0 = never.</summary>
    public int TimeoutSeconds { get; init; }
}

/// <summary>Action-returned page banners with an explicit mode (Java's <c>PageBanners</c>):
/// <see cref="Replace"/> swaps the banners earlier actions showed (what a bare <see cref="PageBanner"/>
/// or a list of them does), <see cref="Append"/> adds to them. Travels alone or inside a list with
/// the new state (<c>new object[] { this, PageBanners.Append(...) }</c>).</summary>
public sealed record PageBanners(IReadOnlyList<PageBanner> Banners, bool Appending)
{
    /// <summary>Replaces the banners earlier actions showed.</summary>
    public static PageBanners Replace(params PageBanner[] banners) => new(banners, false);

    /// <summary>Accumulates over the banners earlier actions showed.</summary>
    public static PageBanners Append(params PageBanner[] banners) => new(banners, true);
}

/// <summary>A page banner. Put on a method returning the description (string), or a void method.</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class, AllowMultiple = true)]
public sealed class BannerAttribute(BannerTheme theme = BannerTheme.Info, string? title = null) : Attribute
{
    public BannerTheme Theme { get; } = theme;
    public string? Title { get; } = title;

    /// <summary>Shows a dismiss button (mirrors Java's @Banner(closeable)).</summary>
    public bool Closeable { get; init; }

    /// <summary>Dismisses itself after this many seconds; 0 = never (mirrors Java's
    /// @Banner(timeoutSeconds)).</summary>
    public int TimeoutSeconds { get; init; }
}

/// <summary>A status chip in the page header strip (Java's @BadgeInHeader). On a string property
/// the value is the chip text (null/blank = no chip); on a bool property the chip shows only while
/// it is true, reading <see cref="Label"/> (default: the property's [Label] or humanized name).
/// The property is shown in the header only, never in the form body.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class HeaderBadgeAttribute(string color = "normal") : Attribute
{
    public string Color { get; } = color;

    /// <summary>The chip text of a bool property while it is true; null/blank = the property's
    /// label.</summary>
    public string? Label { get; init; }
}

/// <summary>Assigns a property to a wizard step (1-based).</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class StepAttribute(int step) : Attribute
{
    public int Step { get; } = step;
}

/// <summary>An action of a form field (Java's <c>@FieldAction</c>): a button drawn with the field
/// that runs a method of the class declaring it, like any other action (it may answer a message,
/// commands, a drawer, the view…). Repeatable, and usable on any field.
///
/// <para>The method may take a <see cref="FieldActionEvent"/> — which field it was pressed on, the
/// value it held and where the action came from — and/or the <c>RunActionRqDto</c>. Naming it here
/// declares it as an action, so it needs no other marker. Its id on the wire is
/// <c>fieldaction-&lt;field&gt;-&lt;method&gt;</c> (both camelCase).</para>
/// <code>
/// [FieldAction(nameof(Review), Label = "Review")]
/// public string Description { get; set; } = "";
///
/// public object Review(FieldActionEvent e) => Message.Success($"Reviewing {e.Value}");
/// </code>
/// Experimental (since 3.1).</summary>
[AttributeUsage(AttributeTargets.Property, AllowMultiple = true)]
public sealed class FieldActionAttribute(string method) : Attribute
{
    /// <summary>Name of the method to run, on the class declaring the property.</summary>
    public string Method { get; } = method;

    /// <summary>The button's label; the method's name, humanized, when empty.</summary>
    public string Label { get; set; } = "";

    /// <summary>The button's icon (e.g. <c>vaadin:globe</c>); none when empty.</summary>
    public string Icon { get; set; } = "";
}

/// <summary>What a <see cref="FieldActionAttribute"/> method is told (Java's
/// <c>FieldActionEvent</c>): the field it was pressed on, the value the field held in the browser
/// (a string, number, bool, list or map — as sent), the language on screen (a multilingual field;
/// null otherwise) and where the action came from (<see cref="Mateu.Dtos.ActionOriginDto.Trigger"/>
/// is <c>unknown</c> when the client did not say).
///
/// <para>The value and the origin are CLIENT DATA: never an input to authorisation.</para>
/// Experimental (since 3.1).</summary>
public sealed record FieldActionEvent(string? FieldId, object? Value, string? Language, Mateu.Dtos.ActionOriginDto Origin);

/// <summary>A text written in several languages (Java's <c>@Multilingual</c>): on a
/// <c>Dictionary&lt;string, string&gt;</c> property (language code → text), drawn as ONE field with a
/// language switch, a "show all" view and — while the app registers an <see cref="ITextTranslator"/> —
/// a Translate action and an "auto" switch. The languages are <see cref="Languages"/>, else the app's
/// (<see cref="ILanguagesSupplier"/> service, else <c>MateuOptions.Languages</c> /
/// <c>MATEU_LANGUAGES</c>), else English. [Required] requires the FIRST language. Experimental (since 3.1).
/// <code>
/// [Multilingual(Languages = ["es", "en", "de"])]
/// [Required]
/// public Dictionary&lt;string, string&gt; Description { get; set; } = new();
/// </code></summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class MultilingualAttribute : Attribute
{
    /// <summary>The language codes, the first one the main one.</summary>
    public string[] Languages { get; set; } = [];

    /// <summary>A text area per language instead of a one-line input.</summary>
    public bool Multiline { get; set; }

    /// <summary>Whether the field offers machine translation while a translator is registered.</summary>
    public bool Translatable { get; set; } = true;

    /// <summary>Whether the "auto" switch starts on.</summary>
    public bool AutoTranslate { get; set; }
}

/// <summary>On a <see cref="Crud{T}"/>: how its record page behaves. <see cref="EditInPlace"/>
/// opens the record already editable on its own route (Save + Reload, unsaved changes guarded)
/// instead of a read-only view with Edit. (Mirrors Java's @RecordPage.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class RecordPageAttribute : Attribute
{
    /// <summary>The record page is the editor.</summary>
    public bool EditInPlace { get; init; }
}
