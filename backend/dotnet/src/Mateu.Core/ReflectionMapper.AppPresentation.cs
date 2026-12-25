using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// The app shell's presentation members (Java's AppMapper: layout, accentColor, askLabel/askIcon,
// logo, favicon, drawerClosed, noBreadcrumbs, style, cssClasses and the app-level FABs).
internal sealed partial class ReflectionMapper
{
    private static AppMetadataDto WithAppPresentation(AppMetadataDto meta, Type appType, AppAttribute app) => meta with
    {
        Layout = string.Equals(app.Layout, "SPLIT", StringComparison.OrdinalIgnoreCase) ? "SPLIT" : "SINGLE_SLOT",
        AccentColor = AppText(app.AccentColor),
        PageWidth = PageWidthWireName(app.PageWidth),
        Density = DensityWireName(app.Density),
        DensityToggle = app.DensityToggle,
        AskLabel = AppText(app.AskLabel),
        AskIcon = AppText(app.AskIcon),
        Logo = AppText(appType.Find<LogoAttribute>()?.Value),
        Favicon = AppText(appType.Find<FavIconAttribute>()?.Value),
        DrawerClosed = appType.Find<DrawerClosedAttribute>() is not null,
        NoBreadcrumbs = appType.Find<NoBreadcrumbsAttribute>() is not null,
        // [App(Style)] / [App(CssClasses)], else the class's own [Style] / [CssClasses] (Java's @Style /
        // @CssClasses on the app class)
        Style = AppText(app.Style) ?? AppText(appType.Find<StyleAttribute>()?.Value),
        CssClasses = AppText(app.CssClasses) ?? AppText(appType.Find<CssClassesAttribute>()?.Value),
        Fabs = AppFabs(appType),
    };

    /// <summary>A page width's wire name (Java's PageWidthResolver.toWireName); Auto = null.</summary>
    internal static string? PageWidthWireName(PageWidthStyle? style) => style switch
    {
        PageWidthStyle.Fixed => "fixed",
        PageWidthStyle.FullWidth => "fullWidth",
        PageWidthStyle.EdgeToEdge => "edgeToEdge",
        _ => null,
    };

    /// <summary>A YAML shell's <c>pageWidth:</c> — the enum name (FULL_WIDTH) or the wire name
    /// (fullWidth); anything else = none (Java's YamlAppLoader.pageWidthOf).</summary>
    internal static string? PageWidthFromText(string? raw) => raw?.Trim() switch
    {
        "fixed" or "FIXED" => "fixed",
        "fullWidth" or "FULL_WIDTH" => "fullWidth",
        "edgeToEdge" or "EDGE_TO_EDGE" => "edgeToEdge",
        _ => null,
    };

    /// <summary>A density's wire name: "compact", else null (Java's AppMapper.getDensity).</summary>
    internal static string? DensityWireName(Density? density) => density switch
    {
        Density.Compact => "compact",
        Density.Dense => "dense",
        _ => null,
    };

    /// <summary>A YAML shell's <c>density:</c> — "compact" or "dense" in any case, anything else
    /// the ordinary density (Java's YamlAppLoader.densityOf).</summary>
    internal static string? DensityFromText(string? raw) => raw?.Trim().ToLowerInvariant() switch
    {
        "compact" => "compact",
        "dense" => "dense",
        _ => null,
    };

    private static string? AppText(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    /// <summary>[Fab] methods of the app class (Java's AppMapper.getAppFabs): id = action id = the
    /// method's name, label = its [Label] else the humanized name, sorted by order.</summary>
    private static List<FabDto> AppFabs(Type appType) =>
        appType.GetMethods(BindingFlags.Public | BindingFlags.Instance).InDeclarationOrder()
            .Where(m => m.Find<FabAttribute>() is not null && ActionGuard.Authorized(m.Find<EyesOnlyAttribute>()))
            .OrderBy(m => m.Find<FabAttribute>()!.Order)
            .Select(m =>
            {
                var fab = m.Find<FabAttribute>()!;
                return new FabDto(fab.Icon, Naming.CamelCase(m.Name))
                {
                    Id = Naming.CamelCase(m.Name),
                    Label = fab.Label ?? m.Find<LabelAttribute>()?.Value ?? Naming.Humanize(m.Name),
                    ButtonStyle = fab.ButtonStyle,
                };
            })
            .ToList();
}
