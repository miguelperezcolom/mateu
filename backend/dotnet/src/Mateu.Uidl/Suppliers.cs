namespace Mateu.Uidl;

// The supplier interfaces closed for zero gaps (2026-12-06): each the code twin of a page or field
// attribute, answered per request — and each WINNING over the attribute it mirrors, as in Java.
// Pinned by the conformance cases page-suppliers, page-title and field-suppliers.

/// <summary>The BROWSER TAB title of a page (not its heading — that is [Title]). A
/// <see cref="IPageTitleSupplier"/> wins over it; without either the tab shows the humanized class
/// name. (C# analogue of Java's <c>@PageTitle</c>.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class PageTitleAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>Computes the page heading per request; wins over [Title]. (Java's <c>TitleSupplier</c>.)</summary>
public interface ITitleSupplier
{
    string? Title();
}

/// <summary>Computes the page subtitle per request; wins over [Subtitle]. (Java's <c>SubtitleSupplier</c>.)</summary>
public interface ISubtitleSupplier
{
    string? Subtitle();
}

/// <summary>Computes the browser-tab title per request; wins over [PageTitle]. (Java's
/// <c>PageTitleSupplier</c>.)</summary>
public interface IPageTitleSupplier
{
    string? PageTitle();
}

/// <summary>Supplies the page banners in code; wins over [Banner] methods. (Java's <c>BannerSupplier</c>.)</summary>
public interface IBannerSupplier
{
    IReadOnlyList<PageBanner> Banners();
}

/// <summary>Supplies the header-strip badges in code; wins over [HeaderBadge] properties. A badge
/// with a blank text is skipped. (Java's <c>HeaderBadgesSupplier</c>.)</summary>
public interface IHeaderBadgesSupplier
{
    IReadOnlyList<Badge> HeaderBadges();
}

/// <summary>Supplies the header toolbar in code (fluent <see cref="Button"/>s, groups included);
/// wins over [Toolbar] methods. (Java's <c>ToolbarSupplier</c>.)</summary>
public interface IToolbarSupplier
{
    IReadOnlyList<Button> Toolbar();
}

/// <summary>Supplies the page's action buttons in code; wins over [Button] methods. (Java's
/// <c>ButtonsSupplier</c>.)</summary>
public interface IButtonsSupplier
{
    IReadOnlyList<Button> Buttons();
}

/// <summary>The UI commands a page answers with every render (announce, mark dirty, navigate…),
/// after its window title. (Java's <c>CommandSupplier</c>.)</summary>
public interface ICommandSupplier
{
    IReadOnlyList<Mateu.Dtos.UICommandDto> Commands();
}

/// <summary>A field's label per request (by property name); null or empty = its own. (Java's
/// <c>LabelSupplier</c>.)</summary>
public interface ILabelSupplier
{
    string? Label(string memberName);
}

/// <summary>A field's help text per request; null or empty = its [Help]. (Java's
/// <c>DescriptionSupplier</c>.)</summary>
public interface IDescriptionSupplier
{
    string? Description(string memberName);
}

/// <summary>A field's inline style per request; null or empty = its [Style]. (Java's
/// <c>StyleSupplier</c>.)</summary>
public interface IStyleSupplier
{
    string? Style(string memberName);
}

/// <summary>A field's stereotype per request (a wire name such as <c>"textarea"</c>); null = its
/// own. (Java's <c>StereotypeSupplier</c>.)</summary>
public interface IStereotypeSupplier
{
    string? Stereotype(string memberName);
}

/// <summary>A field's column span per request; a value &gt; 0 wins over [Colspan]. (Java's
/// <c>ColspanSupplier</c>.)</summary>
public interface IColspanSupplier
{
    int Colspan(string memberName);
}

/// <summary>Disables fields (a client rule) and [Toolbar]/[Button] methods per request. (Java's
/// <c>DisabledSupplier</c>.)</summary>
public interface IDisabledSupplier
{
    bool IsDisabled(string memberName);
}

/// <summary>Makes fields required per request, next to [Required]. (Java's <c>RequiredSupplier</c>.)</summary>
public interface IRequiredSupplier
{
    bool IsRequired(string memberName);
}

/// <summary>Makes fields read-only per request, next to [ReadOnly]. (Java's <c>ReadOnlySupplier</c>.)</summary>
public interface IReadOnlySupplier
{
    bool IsReadOnly(string memberName);
}

/// <summary>Hides fields and [Toolbar]/[Button] methods per request: a hidden field leaves the
/// layout but keeps its state. (Java's <c>VisibilitySupplier</c>.)</summary>
public interface IVisibilitySupplier
{
    bool IsHidden(string memberName);
}

/// <summary>Runs right after the view's state was bound from the request, to derive or load more
/// data (resolve lookups, load a record) — BEFORE <see cref="IPostHydrationHandler.OnHydrated"/>.
/// (Java's <c>Hydratable</c>.)</summary>
public interface IHydratable
{
    void Hydrate();
}

/// <summary>Runs once the view's state was bound from the request (derived fields,
/// normalisation), before it is rendered or an action runs. (Java's <c>PostHydrationHandler</c>.)</summary>
public interface IPostHydrationHandler
{
    void OnHydrated();
}
