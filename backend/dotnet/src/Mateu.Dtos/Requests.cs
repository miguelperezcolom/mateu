using System.Text.Json.Serialization;

namespace Mateu.Dtos;

/// <summary>Navigation link on a form field (mirrors io.mateu.dtos.NavLinkDto). Href/title travel
/// as raw <c>${...}</c> templates — the renderer interpolates them against the live state.</summary>
public record NavLinkDto(string Href, string? Icon, string? Title, string? Target);

/// <summary>An option: its value keeps its type (a number stays a number, as Java's OptionDto.value is
/// an Object) and its label.</summary>
public record OptionDto(object Value, string Label)
{
    /// <summary>Sub-options of a hierarchical option set (tree selects); empty on flat lists.</summary>
    public IReadOnlyList<OptionDto> Children { get; init; } = [];

    /// <summary>A rich option's extras (Java's OptionDto); omitted when none.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Description { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Image { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? ImageStyle { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Icon { get; init; }
}

// A button (ButtonDto in Java) — a flat record carrying its own "type":"Button".
public record ButtonDto(string Label, string ActionId)
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? IconOnLeft { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? IconOnRight { get; init; }

    public string Type { get; init; } = "Button";
    public bool Disabled { get; init; }
    public string? ButtonStyle { get; init; }
    public string? Shortcut { get; init; }
    /// <summary>The button's colour theme ("error" for a crud's Delete, as in Java); omitted when
    /// none.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Color { get; init; }
    /// <summary>The button's size (Java's ButtonDto.size); omitted when none.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Size { get; init; }
    /// <summary>Draws a separator before the button (Java's ButtonDto.separatorBefore); omitted
    /// when false.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool SeparatorBefore { get; init; }
    // A bulk action (a [ListToolbarButton]): the renderer disables the button while no row is
    // selected. On the BUTTON so no renderer has to look the advertised action up by id (mirrors
    // Java's ButtonDto.rowsSelectedRequired). Omitted when false, so other buttons' wire is unchanged.
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool RowsSelectedRequired { get; init; }
    /// <summary>A route the button NAVIGATES to on the client (Java's ButtonDto.route — a toolbar
    /// button whose actionable is a RouteLink). Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Route { get; init; }
    /// <summary>The buttons behind this one's ▾: a dropdown group (no action of its own) or a SPLIT
    /// button (<see cref="Split"/>). Omitted when null (Java's ButtonDto.children).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ButtonDto>? Children { get; init; }
    /// <summary>A SPLIT button: it runs its own action and its ▾ opens <see cref="Children"/>
    /// (Java's ButtonDto.split). Omitted when false.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Split { get; init; }
    /// <summary>The heading of the section this item belongs to inside its menu: consecutive
    /// siblings with the same non-blank section form one (Java's ButtonDto.section). Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Section { get; init; }
    /// <summary>An expression; falsy → the item is disabled (re-checked by the server before the
    /// action runs). Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? EnabledWhen { get; init; }
    /// <summary>An expression; falsy → the item is not drawn. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? VisibleWhen { get; init; }
    /// <summary>The <c>${…}</c> text shown while the item is disabled. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? DisabledReason { get; init; }
    /// <summary>The <c>${…}</c> question the client asks (OK/Cancel) before dispatching. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Confirm { get; init; }
}

// ── ModelView bindable contract (mirrors io.mateu.dtos.ModelViewContractDto) ────
// The bindable surface of a ModelView — its fields (a FormField id must name one) and actions (a
// Button actionId must name one) — delivered over the wire via the reserved "__contract__" sync
// action, on the response's appData under "_contract". The visual-builder tooling validates a
// YAML/visual layout against it.
public record ModelViewContractDto(
    string ModelView,
    IReadOnlyList<ModelViewContractDto.Field> Fields,
    IReadOnlyList<ModelViewContractDto.Action> Actions)
{
    public record Field(string Id, string? DataType, string? Stereotype, string? Label, bool Required, bool ReadOnly);

    public record Action(string Id);
}

// ── Where an action came from (mirrors io.mateu.dtos.ActionOriginDto) ────────────
public record ActionOriginDto(string? Kind = null, string? ControlId = null, string? FieldId = null)
{
    /// <summary>The trigger kind, normalised: one of click, shortcut, trigger, event, agent,
    /// system — anything else (or nothing) is <c>unknown</c>.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public string Trigger => Kind?.Trim().ToLowerInvariant() is "click" or "shortcut" or "trigger" or "event"
        or "agent" or "system" ? Kind.Trim().ToLowerInvariant() : "unknown";
}

// ── Inbound request (mirrors io.mateu.dtos.RunActionRqDto) ──────────────────────
public record RunActionRqDto
{
    public Dictionary<string, object?> ComponentState { get; init; } = new();
    public Dictionary<string, object?> AppState { get; init; } = new();
    public Dictionary<string, object?> Parameters { get; init; } = new();
    public string? InitiatorComponentId { get; init; }
    public string? ConsumedRoute { get; init; }
    public string? ActionId { get; init; }
    public string? Route { get; init; }
    public string? ServerSideType { get; init; }
    public string? ServerSideComponentRoute { get; init; }

    /// <summary>The structure hash (ETag) the client already holds for this route (phase b of the
    /// client structure cache). When it matches the hash of the structure the server would send,
    /// the server omits the component and replies with only state/data. Null = full structure.
    /// (Mirrors io.mateu.dtos.RunActionRqDto.knownStructureHash.)</summary>
    public string? KnownStructureHash { get; init; }

    /// <summary>The chrome of the EMBEDDED micro frontend that sends this request (<c>NONE</c> |
    /// <c>COMPACT</c> | <c>PAGE</c>); null/blank = a top-level request. An embedded island is a block
    /// of another page, so its answers carry no window commands (SetWindowTitle, SetFavicon,
    /// PushStateToHistory). EXPERIMENTAL. (Mirrors io.mateu.dtos.RunActionRqDto.embeddedChrome.)</summary>
    public string? EmbeddedChrome { get; init; }

    /// <summary>Where the request came from, as the client tells it: how it was set off
    /// (<c>click</c> | <c>shortcut</c> | <c>trigger</c> | <c>event</c> | <c>agent</c> | <c>system</c>),
    /// the control that fired it and the field it belongs to. Null for older clients. Client data:
    /// informative, never an authorisation input. EXPERIMENTAL. (Mirrors
    /// io.mateu.dtos.RunActionRqDto.origin.)</summary>
    public ActionOriginDto? Origin { get; init; }

    /// <summary>Whether the request comes from an embedded micro frontend.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool Embedded => !string.IsNullOrWhiteSpace(EmbeddedChrome);
}
