using System.Text.Json.Serialization;

namespace Mateu.Dtos;

// ── Top-level wire envelope (mirrors io.mateu.dtos.UIIncrementDto) ──────────────
public record UIIncrementDto(
    IReadOnlyList<UICommandDto> Commands,
    IReadOnlyList<MessageDto> Messages,
    IReadOnlyList<UIFragmentDto> Fragments,
    IReadOnlyList<object> Banners,
    bool AppendBanners,
    object? AppData,
    object? AppState,
    // Version of the wire protocol this payload conforms to (e.g. "3.0"). Additive within a major
    // version; a consumer may read it to guard against a mismatched producer. Trailing optional
    // parameter so every existing positional construction keeps compiling.
    string WireVersion = "3.0")   // literal: a positional-record param default cannot reference the body const
{
    /// <summary>Current wire protocol version. Bumped only on a breaking (major) wire change;
    /// additions within a major are backward compatible and do not change it.</summary>
    public const string CurrentWireVersion = "3.0";

    /// <summary>The REST source catalogue entries this response's components name by <c>ref</c>. The
    /// whole catalogue rides the app metadata, which a page served with no app shell never receives,
    /// so each response also carries the entries IT references. Null (omitted) when it names none.
    /// (Mirrors io.mateu.dtos.UIIncrementDto.restSources.)</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<RestSourceEntryDto>? RestSources { get; init; }

    /// <summary>A remote view's cache declaration for its load answer, read by a host that embeds it
    /// (server-side micro frontend resolution). Omitted when the view declares none. (Mirrors
    /// io.mateu.dtos.UIIncrementDto.fragmentCache.)</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public FragmentCacheDto? FragmentCache { get; init; }

    public static UIIncrementDto Of(
        IEnumerable<UICommandDto>? commands = null,
        IEnumerable<MessageDto>? messages = null,
        IEnumerable<UIFragmentDto>? fragments = null,
        IEnumerable<object>? banners = null,
        bool appendBanners = false) =>
        new(commands?.ToList() ?? [], messages?.ToList() ?? [], fragments?.ToList() ?? [], banners?.ToList() ?? [], appendBanners, null, null);
}

/// <summary>The cache policy of a fragment (mirrors io.mateu.dtos.FragmentCacheDto): how long and by
/// what (<c>none</c>|<c>shared</c>|<c>user</c>|<c>key</c>) a host may keep it; <see cref="NotModified"/>
/// = "use the copy you hold for <see cref="Key"/>" (the fragments are left out).</summary>
public record FragmentCacheDto(int MaxAgeSeconds, string VaryBy)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Key { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool NotModified { get; init; }
}

public record UICommandDto(string TargetComponentId, string Type, object? Data)
{
    /// <summary>Closes the topmost open overlay (dialog or drawer).</summary>
    public static UICommandDto CloseModal() => new("ux_main", "CloseModal", null);

    /// <summary>Closes the topmost open overlay and emits <paramref name="eventName"/> (with
    /// <paramref name="detail"/> as its payload) through the custom-event bus, so the host page
    /// can react — refresh itself or receive the overlay's result (mirrors Java's
    /// UICommand.closeModal).</summary>
    public static UICommandDto CloseModal(string eventName, object? detail = null) =>
        new("ux_main", "CloseModal", new CustomEventDto(eventName, detail));

    /// <summary>Emits a named custom event from the current component (mirrors Java's
    /// UICommand.dispatchEvent) — @SubscribeTo counterparts react to it.</summary>
    public static UICommandDto DispatchEvent(string eventName, object? detail = null) =>
        new("ux_main", "DispatchEvent", new CustomEventDto(eventName, detail));

    /// <summary>Announces <paramref name="text"/> to screen readers through the page's POLITE live
    /// region — how to tell a non-sighted user what just happened when nothing takes focus
    /// ("3 rows imported", "Saved"). Nothing is drawn. (Mirrors Java's UICommand.announce.)</summary>
    public static UICommandDto Announce(string text) =>
        new("ux_main", "Announce", new AnnouncementDto(text, false));

    /// <summary>Like <see cref="Announce"/>, through the ASSERTIVE region (interrupts — errors only).
    /// (Mirrors Java's UICommand.announceAssertive.)</summary>
    public static UICommandDto AnnounceAssertive(string text) =>
        new("ux_main", "Announce", new AnnouncementDto(text, true));

    /// <summary>Prints the current page with the browser's print dialog, leaving the app chrome out.
    /// EXPERIMENTAL. (Mirrors Java's UICommand.print.)</summary>
    public static UICommandDto Print() => new("ux_main", "Print", null);

    /// <summary>Changes the live header value <paramref name="id"/> (the business date…) in this tab
    /// and in the other tabs of the same browser; to reach every OTHER session too, publish it with
    /// LiveHeaderValues.Publish. EXPERIMENTAL. (Mirrors Java's UICommand.updateHeaderValue.)</summary>
    public static UICommandDto UpdateHeaderValue(string id, string? value) =>
        new("ux_main", "UpdateHeaderValue", new HeaderValueDto(id, null, value));

    /// <summary>Clears the dirty state (e.g. after a save). (Mirrors Java's UICommand.markAsClean.)</summary>
    public static UICommandDto MarkAsClean() => new("ux_main", "MarkAsClean", null);

    /// <summary>Navigates to <paramref name="route"/>. (Mirrors Java's UICommand.navigateTo.)</summary>
    public static UICommandDto NavigateTo(string route) => new("ux_main", "NavigateTo", route);
}

/// <summary>The payload of an Announce command: a text for assistive technology, read through the
/// polite live region, or the assertive one when <see cref="Assertive"/>. (Mirrors
/// io.mateu.uidl.data.Announcement.)</summary>
public record AnnouncementDto(string Text, bool Assertive);

/// <summary>A named custom event riding on a CloseModal/DispatchEvent command (mirrors
/// io.mateu.uidl.fluent.CustomEvent).</summary>
public record CustomEventDto(string EventName, object? Detail);

public record MessageDto(
    string Variant,
    // only a hint; null when the message declares none (Java's MessageDto.position)
    string? Position,
    string Title,
    string Text,
    int Duration,
    string? UndoLabel = null,
    string? UndoActionId = null,
    IReadOnlyDictionary<string, object?>? UndoParameters = null)
{
    private readonly int _duration = Duration;

    /// <summary>A STICKY message (an ERROR, unless it says otherwise) stays until dismissed
    /// (duration 0) — in every backend and renderer (Java's MessageDto mapping, Python's error
    /// boundary); the rest keep the duration they were given.</summary>
    public int Duration
    {
        get => Persistence == MessagePersistences.Sticky ? 0 : _duration;
        init => _duration = value;
    }

    /// <summary>How long the message stays: toast | sticky | inbox (an error is sticky unless it
    /// says otherwise). Position is only a HINT; this is the semantics. (Mirrors
    /// io.mateu.dtos.MessageDto.persistence.) EXPERIMENTAL.</summary>
    public string Persistence { get; init; } = Variant == "error" ? MessagePersistences.Sticky : MessagePersistences.Toast;

    /// <summary>What the user can do from the message; an undo given by the legacy Undo* members is
    /// one of them (style <c>undo</c>). (Mirrors io.mateu.dtos.MessageDto.actions.) EXPERIMENTAL.</summary>
    public IReadOnlyList<MessageActionDto> Actions { get; init; } = UndoActionId is null
        ? []
        : [new MessageActionDto(UndoLabel, UndoActionId, UndoParameters, null, "undo")];

    /// <summary>Deduplication key: a message with the same key replaces the one on screen (and the
    /// inbox entry). (Mirrors io.mateu.dtos.MessageDto.key.) EXPERIMENTAL.</summary>
    public string? Key { get; init; }
}

public record UIFragmentDto(
    string TargetComponentId,
    ComponentDto? Component,
    object? State,
    object? Data,
    string Action,
    string? ContainerId);

// ── Component tree (discriminated on "type") ───────────────────────────────────
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(ClientSideComponentDto), "ClientSide")]
[JsonDerivedType(typeof(ServerSideComponentDto), "ServerSide")]
public abstract record ComponentDto;

public record ClientSideComponentDto(
    ComponentMetadataDto Metadata,
    string? Id,
    IReadOnlyList<ComponentDto> Children,
    string? Style,
    string? CssClasses,
    string? Slot) : ComponentDto
{
    /// <summary>The sizing intent (coherence-plan #8): "hug" | "fill" | "fixed:&lt;len&gt;". Null =
    /// unset (default flow). Portable intent-as-data; the web maps it to flex on the component host.
    /// An init property (not positional) so the many Client(...) call-sites keep compiling.</summary>
    public string? Sizing { get; init; }
}

public record ServerSideComponentDto(
    string Id,
    string ServerSideType,
    string Route,
    IReadOnlyList<ComponentDto> Children,
    object InitialData,
    IReadOnlyList<ActionDto> Actions,
    IReadOnlyList<object> Triggers,
    string? Style,
    string? CssClasses,
    string? Slot) : ComponentDto
{
    public string? EmitsName { get; init; }
    public bool ConfirmOnNavigationIfDirty { get; init; }

    /// <summary>How the page's content column is sized (the first parameter of the Redwood page
    /// templates): "fixed"|"fullWidth"|"edgeToEdge"; null = no opinion — the renderer infers the
    /// width from the page content. From [PageWidth] on the view class, else the IPageWidthSupplier
    /// hook. (Mirrors io.mateu.dtos.ServerSideComponentDto.pageWidth.)</summary>
    public string? PageWidth { get; init; }

    /// <summary>The page's coarse template type (the Redwood page-template families):
    /// "landing"|"collection"|"detail"|"form"|"process"|"dashboard" — never null, every page gets
    /// a type (default "form"). From [PageTemplate] on the view class when present, else inferred
    /// from the ModelView's shape. (Mirrors io.mateu.dtos.ServerSideComponentDto.pageType.)</summary>
    public string? PageType { get; init; }

    /// <summary>Client-side rules ([Hidden]/[Disabled] fields, IRuleSupplier): the renderer's
    /// no-eval engine re-evaluates them on every state change.</summary>
    public IReadOnlyList<RuleDto> Rules { get; init; } = [];

    /// <summary>Client-side field validations derived from the bean-validation constraints
    /// ([Required]/[Range]…), re-evaluated on every state change (mirrors io.mateu.dtos.ValidationDto).</summary>
    public IReadOnlyList<ValidationDto> Validations { get; init; } = [];

    /// <summary>The view is declared [StaticView]: its full response never varies, so the client
    /// caches it for the session and skips the round-trip on return visits (mirrors
    /// io.mateu.dtos.ServerSideComponentDto.staticView). A developer promise; false unless declared.</summary>
    public bool StaticView { get; init; }

    /// <summary>Stable content hash (ETag) of this component's structure (phase b of the client
    /// structure cache). The client stores it next to the cached structure and echoes it back as
    /// RunActionRqDto.KnownStructureHash; when it still matches, the server omits the component and
    /// the client reuses its cache. (Mirrors io.mateu.dtos.ServerSideComponentDto.structureHash.)</summary>
    public string? StructureHash { get; init; }

    /// <summary>The data the component renders with (a lookup's &lt;field&gt;-label, its selected
    /// option…): only an island delivered INSIDE another page's answer (an EmbeddedView) has it — it
    /// has no fragment of its own. Omitted elsewhere. (Mirrors io.mateu.dtos.ServerSideComponentDto.data.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public object? Data { get; init; }
}

/// <summary>A client-side field validation (mirrors io.mateu.dtos.ValidationDto): Condition is a
/// JS-ish predicate over the live state; when it is falsy the field is invalid and Message shows.</summary>
public record ValidationDto(string Condition, string FieldId, string Message);

/// <summary>A client-side rule (mirrors io.mateu.dtos.RuleDto): when Filter evaluates truthy the
/// renderer applies Action — e.g. SetDataValue of FieldAttribute (hidden, disabled, required…) to
/// the value of Expression, both evaluated against the live state.</summary>
public record RuleDto(
    string Filter,
    string Action,
    string? FieldName,
    string? FieldAttribute,
    object? Value,
    string? Expression,
    string Result,
    string? ActionId);

// Field names mirror io.mateu.dtos.ActionDto (confirmationRequired/rowsSelectedRequired/bubble):
// the frontend blocks a rowsSelectedRequired action while the grid selection is empty, and
// bubble lets the event reach the enclosing crud component.
public record ActionDto(
    string Id,
    bool ValidationRequired = true,
    bool ConfirmationRequired = false,
    bool RowsSelectedRequired = false,
    bool Bubble = false)
{
    /// <summary>Client-side request ceiling in ms for this action; 0 keeps the client default
    /// (60s). One global timeout cannot serve both a type-ahead lookup and a report export.
    /// </summary>
    public int TimeoutMillis { get; init; }

    /// <summary>The keyboard shortcut that runs this action (<c>ctrl+s</c>): the web client scans
    /// the component's ACTIONS for it, not the buttons (mirrors io.mateu.dtos.ActionDto.shortcut).
    /// </summary>
    public string? Shortcut { get; init; }

    /// <summary>Declares that re-sending this action cannot apply the same change twice, so the
    /// client may retry it by itself after a transient network failure. Only for genuine reads or
    /// naturally idempotent writes: after a timeout the client cannot know whether the server
    /// processed the request.</summary>
    public bool Idempotent { get; init; }

    /// <summary>The action answers a STREAM (a LongTask's progress): the client calls it over the
    /// SSE endpoint (mirrors io.mateu.dtos.ActionDto.sse).</summary>
    public bool Sse { get; init; }

    /// <summary>Makes this action call an arbitrary (non-Mateu) REST endpoint CLIENT-SIDE instead of
    /// dispatching to the Mateu server ([RestAction]); null for normal actions (mirrors
    /// io.mateu.dtos.ActionDto.restAction).</summary>
    public RestActionDto? RestAction { get; init; }

    /// <summary>The fields the client validates before sending the action (comma-separated), when
    /// only some must be valid — a grid row editor's Save validates the row's constrained fields,
    /// not the whole form (mirrors io.mateu.dtos.ActionDto.fieldsToValidate).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? FieldsToValidate { get; init; }
    /// <summary>A declared client-side flow lowered to the wire commands the client applies with no
    /// server round trip (an action-catalogue entry's steps); null for a normal server-dispatched
    /// action (mirrors io.mateu.dtos.ActionDto.commands).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<UICommandDto>? Commands { get; init; }

    /// <summary>Runs without the busy veil (mirrors io.mateu.dtos.ActionDto.background).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool Background { get; init; }

    /// <summary>The confirmation dialog's texts (mirrors io.mateu.dtos.ActionDto.confirmationTexts).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ConfirmationTextsDto? ConfirmationTexts { get; init; }

    /// <summary>A URL the client goes to instead of calling the server (mirrors ActionDto.href).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Href { get; init; }

    /// <summary>A script the client runs instead of calling the server (mirrors ActionDto.js).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Js { get; init; }

    /// <summary>A DOM event the client dispatches instead of calling the server (mirrors ActionDto.customEvent).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public CustomEventDto? CustomEvent { get; init; }

    /// <summary><c>"queue"</c> when the native app may keep the action in its offline send queue
    /// and send it later with an Idempotency-Key; null = fail while offline (mirrors
    /// io.mateu.dtos.ActionDto.offline). Experimental.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Offline { get; init; }

    /// <summary>What the pressed button says while the action runs (a spinner is always shown
    /// inside it); null keeps the button's own label (mirrors io.mateu.dtos.ActionDto.busyLabel).
    /// Experimental.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? BusyLabel { get; init; }
}

/// <summary>Mirrors io.mateu.dtos.ConfirmationTextsDto.</summary>
public record ConfirmationTextsDto(string? Title, string? Message, string? ConfirmationText, string? DenialText);

/// <summary>Descriptor for a button that calls an arbitrary (non-Mateu) REST endpoint CLIENT-SIDE
/// (mirrors io.mateu.dtos.RestActionDto): the renderer fetches <c>Source</c> directly, shows
/// <c>SuccessMessage</c> as a toast on a 2xx response and — when <c>ResultPath</c> is set — merges
/// the object at that path in the JSON response into the form state.</summary>
public record RestActionDto(RestDataSourceDto Source, string? SuccessMessage, string? ResultPath)
{
    /// <summary>Where the client navigates after a successful call — a TEMPLATE (<c>people/${state.id}</c>)
    /// resolved after the response merges into the state (mirrors io.mateu.dtos.RestActionDto.successRoute).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? SuccessRoute { get; init; }

    /// <summary>The call runs once per selected listing row (mirrors RestActionDto.forEachSelectedRow).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool ForEachSelectedRow { get; init; }
}

/// <summary>A trigger that fires <c>ActionId</c> when a named custom event is received (mirrors
/// io.mateu.dtos.OnCustomEventTriggerDto). The event travels as <c>eventName</c>, the member every
/// renderer reads; the constructor's <c>Event</c> is not serialised (until 3.0-alpha.426 the
/// port sent only <c>event</c>, which no renderer reads, so its subscriptions listened to
/// nothing).</summary>
public record CustomTriggerDto([property: System.Text.Json.Serialization.JsonIgnore] string Event, string ActionId)
{
    public string Type { get; init; } = "OnCustomEvent";

    /// <summary>The event listened to.</summary>
    public string EventName => Event;

    /// <summary>Where the subscription listens: DOCUMENT (the global bus, [SubscribeTo]'s default),
    /// COMPONENT (the bus filtered by <see cref="From"/>) or SELF (only events bubbling up from
    /// the component's descendants).</summary>
    public string Source { get; init; } = "DOCUMENT";

    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? From { get; init; }

    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Condition { get; init; }
}

/// <summary>Runs <c>ActionId</c> when the view loads — once, or every <c>TimeoutMillis</c> up to
/// <c>Times</c> times (0 = unbounded): the periodic refresh (mirrors io.mateu.dtos.OnLoadTriggerDto).</summary>
public record OnLoadTriggerDto(string ActionId, int TimeoutMillis, int Times, string? Condition, bool Background)
{
    public string Type { get; init; } = "OnLoad";
}

/// <summary>Runs <c>ActionId</c> after <c>CalledActionId</c> succeeds — after <c>TimeoutMillis</c>
/// when set: chained actions and polls (mirrors io.mateu.dtos.OnSuccessTriggerDto).</summary>
public record OnSuccessTriggerDto(string ActionId, string? CalledActionId, string? Condition, int TimeoutMillis, bool Background)
{
    public string Type { get; init; } = "OnSuccess";
}

/// <summary>Runs <c>ActionId</c> after <c>CalledActionId</c> fails (mirrors io.mateu.dtos.OnErrorTriggerDto).</summary>
public record OnErrorTriggerDto(string ActionId, string? CalledActionId, string? Condition)
{
    public string Type { get; init; } = "OnError";
}

/// <summary>Runs <c>ActionId</c> when the field <c>PropertyName</c> (any field when blank) changes
/// (mirrors io.mateu.dtos.OnValueChangeTriggerDto).</summary>
public record OnValueChangeTriggerDto(string ActionId, string? PropertyName, string? Condition)
{
    public string Type { get; init; } = "OnValueChange";
}

/// <summary>What a <c>StepUpRequired</c> command carries: the action did not run and runs once the
/// request is repeated with a proof (see Java's StepUpChallengeDto).</summary>
/// <param name="Challenge">opaque, signed by the server, bound to the caller, the view, the action and
/// the payload; expires in a few minutes</param>
/// <param name="Method">the provider's method (totp, password…)</param>
/// <param name="Input">code | password | text | credentials | redirect</param>
/// <param name="Prompt">text to show above the field; null = the renderer's own</param>
/// <param name="ActionId">the action waiting for the proof</param>
/// <param name="Digits">the length of a numeric code answer (numeric keypad, one-time-code); null = not
/// a fixed-length code (3.4)</param>
/// <param name="Enrolment">the caller has not set the verifier up yet: draw the QR code, ask for the
/// first code; null otherwise (3.4)</param>
/// <param name="Url">input <c>redirect</c>: where to send the user to confirm (open it in a popup and
/// send back what the callback posts); null otherwise (3.4)</param>
public record StepUpChallengeDto(string Challenge, string Method, string Input, string? Prompt, string ActionId,
    int? Digits, StepUpEnrolmentDto? Enrolment, string? Url)
{
    /// <summary>The 3.0 shape: no digits, no enrolment, no redirect.</summary>
    public StepUpChallengeDto(string Challenge, string Method, string Input, string? Prompt, string ActionId)
        : this(Challenge, Method, Input, Prompt, ActionId, null, null, null) { }
}

/// <summary>Setting an authenticator app up, in a <see cref="StepUpChallengeDto"/>: shown once, to the
/// signed-in user, before anything is stored as theirs (3.4; see Java's StepUpEnrolmentDto).</summary>
/// <param name="Uri">the <c>otpauth://</c> URI — a link to it opens the authenticator on a phone</param>
/// <param name="Secret">the same secret in Base32, for typing it by hand</param>
/// <param name="Qr">the QR code of <paramref name="Uri"/> as an SVG <c>data:</c> URL — draw it in an
/// <c>&lt;img&gt;</c></param>
public record StepUpEnrolmentDto(string Uri, string Secret, string? Qr)
{
    // never the secret in a log line that prints the record (or the challenge carrying it)
    public override string ToString() => "StepUpEnrolmentDto[…]";
}
