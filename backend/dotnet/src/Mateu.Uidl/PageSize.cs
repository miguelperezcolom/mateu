namespace Mateu.Uidl;

/// <summary>The DEFAULT page size of a listing (a Crud, a capability listing, a selector): how many
/// rows a page holds until the user picks another size in the pager, in the URL (<c>?size=50</c>)
/// or through a saved view — the user's pick always wins over it. <see cref="IPageSizeSupplier"/>
/// is its programmatic twin and wins over it. Undeclared: the renderer's default (10). (C#
/// analogue of Java's @PageSize.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class PageSizeAttribute(int value) : Attribute
{
    /// <summary>Rows per page, greater than 0.</summary>
    public int Value { get; } = value;
}

/// <summary>Implemented by a listing to declare its DEFAULT page size programmatically — the twin
/// of <see cref="PageSizeAttribute"/>, and it wins over it. The user's own pick (the pager, the
/// URL, a saved view) still wins over both. Return 0 or less for "no opinion". (C# analogue of
/// Java's PageSizeSupplier.)</summary>
public interface IPageSizeSupplier
{
    /// <summary>The default number of rows per page; 0 or less defers to [PageSize] / the renderer.</summary>
    int PageSize();
}

/// <summary>The colour scheme an app opens in until the user flips the theme toggle
/// (<c>[App(DefaultColorScheme = ColorScheme.Dark)]</c>). <see cref="System"/> (the default) follows
/// the device. The user's stored choice always wins. (C# analogue of Java's ColorScheme.)</summary>
public enum ColorScheme
{
    /// <summary>Follow the device's preference.</summary>
    System,
    /// <summary>Open in the light scheme.</summary>
    Light,
    /// <summary>Open in the dark scheme.</summary>
    Dark,
}

/// <summary>On a listing (an <see cref="IListing{TRow}"/> or a <c>Crud&lt;T&gt;</c>): its toolbar
/// actions that need a selection are drawn in a BULK BAR shown above the rows while some are
/// selected ("3 selected · [actions] · Clear selection") instead of disabled in the toolbar —
/// CrudMetadataDto.bulkBar. (C# analogue of Java's <c>Listing.bulkBar()</c>.) Experimental (bulk
/// bar, since 3.0.23).</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class BulkBarAttribute : Attribute;

/// <summary>A listing that brings the next page when the user reaches the end of the rows, instead of a pager: for a
/// list that is read on and on (a mailbox, a feed). Search is called page by page either way. (Java's
/// <c>Listing.infiniteScrolling()</c>.) Experimental.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class InfiniteScrollingAttribute : Attribute;

/// <summary>A search-first listing: it opens empty and searches when the user asks, not as it opens. (Java's
/// <c>Listing.searchesOnOpening()</c> answering false.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class SearchFirstAttribute : Attribute;
