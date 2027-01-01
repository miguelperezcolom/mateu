using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// The app shell authored IN CODE (IAppSupplier → AppShell) beyond title/menu/variant/home: every
// member Java's fluent AppShell carries, lowered through the SAME helpers as a YAML
// `type: AppShell` (YamlAppShell.ShortcutOf/IdleSessionOf/ContextSelectorOf/HeaderActionOf), and
// the header widgets (IWidgetSupplier / [Widget] properties — Java's WidgetSupplier / @Widget).
// A member the code shell leaves null keeps what the [App] class says (Java's AppMapper).
internal sealed partial class ReflectionMapper
{
    private static AppMetadataDto WithCodeShell(AppMetadataDto meta, AppShell? shell, string appRoute)
    {
        if (shell is null) return meta;
        var chromeless = shell.Chromeless ?? meta.Chromeless;
        var commandCenter = shell.CommandCenter is null && shell.Chromeless is null
            ? meta.CommandCenterEnabled
            : shell.CommandCenter == true || shell.Chromeless == true;
        var ai = shell.Ai;
        meta = meta with
        {
            HomeBaseUrl = Blank(shell.HomeBaseUrl) ?? meta.HomeBaseUrl,
            HomeServerSideType = Blank(shell.HomeServerSideType) ?? meta.HomeServerSideType,
            HomeUriPrefix = Blank(shell.HomeUriPrefix) ?? meta.HomeUriPrefix,
            HomeConsumedRoute = Blank(shell.HomeConsumedRoute) ?? meta.HomeConsumedRoute,
            Layout = shell.Layout is null ? meta.Layout
                : string.Equals(shell.Layout.Trim(), "SPLIT", StringComparison.OrdinalIgnoreCase) ? "SPLIT" : "SINGLE_SLOT",
            Logo = Blank(shell.Logo) ?? meta.Logo,
            Favicon = Blank(shell.Favicon) ?? meta.Favicon,
            DrawerClosed = shell.DrawerClosed ?? meta.DrawerClosed,
            Style = Blank(shell.Style) ?? meta.Style,
            CssClasses = Blank(shell.CssClasses) ?? meta.CssClasses,
            AccentColor = Blank(shell.AccentColor) ?? meta.AccentColor,
            ThemeToggle = shell.ThemeToggle ?? meta.ThemeToggle,
            CommandCenterEnabled = commandCenter,
            Chromeless = chromeless,
            AccessKeys = shell.AccessKeys ?? meta.AccessKeys,
            MobileQr = shell.MobileQr ?? meta.MobileQr,
            LiveUpdates = shell.LiveUpdates ?? meta.LiveUpdates,
            Presence = shell.Presence ?? meta.Presence,
            SseUrl = ai is null ? meta.SseUrl : Blank(ai.Sse),
            McpUrl = ai is null ? meta.McpUrl : Blank(ai.Mcp),
            UploadUrl = ai is null ? meta.UploadUrl : Blank(ai.Upload),
            FollowLabel = ai is null ? meta.FollowLabel : Blank(ai.FollowLabel),
            FollowingLabel = ai is null ? meta.FollowingLabel : Blank(ai.FollowingLabel),
            IdleSession = shell.IdleTimeoutMinutes is { } minutes
                ? YamlAppShell.IdleSessionOf(minutes, shell.IdleWarningSeconds ?? 60, shell.IdleSignOutUrl, appRoute)
                : meta.IdleSession,
            // the shell's own entries first, then the ones the app class adds (Java's AppMapper)
            Shortcuts = [.. (shell.Shortcuts ?? [])
                .Select(s => YamlAppShell.ShortcutOf(s.Key, s.Route, s.ActionId, s.Label, s.Code, appRoute))
                .OfType<AppShortcutDto>(), .. meta.Shortcuts],
            HeaderValues = [.. (shell.HeaderValues ?? []).Where(v => Blank(v.Id) is not null)
                .Select(v => new HeaderValueDto(v.Id.Trim(), Blank(v.Label), v.Value)), .. meta.HeaderValues],
            ContextSelectors = [.. (shell.ContextSelectors ?? []).Where(s => Blank(s.FieldName) is not null)
                .Select(s => YamlAppShell.ContextSelectorOf(s.FieldName, Blank(s.Label),
                    (s.Options ?? []).Select(o => new OptionDto(o.Value, o.Label)).ToList(),
                    s.OptionsSource is null ? null : SourceOf(s.OptionsSource), s.DefaultValue)), .. meta.ContextSelectors],
            ContextActions = [.. (shell.HeaderActions ?? []).Select(a => CodeHeaderAction(a, appRoute)), .. meta.ContextActions],
        };
        if (shell.Notifications?.Source is { } notifications)
            meta = meta with
            {
                NotificationsEnabled = true,
                NotificationsSource = SourceOf(notifications),
                NotificationsReadSource = shell.Notifications.MarkRead is null ? null : SourceOf(shell.Notifications.MarkRead),
            };
        if (shell.GlobalSearch?.Source is { } search)
            meta = meta with { GlobalSearchEnabled = true, GlobalSearchSource = SourceOf(search) };
        if (shell.Actions is { Count: > 0 } actions)
            meta = meta with { Actions = [.. actions.Select(ActionRegistry.ToDto)] };
        return meta;
    }

    /// <summary>A code shell's source as declared, never its design-time samples.</summary>
    private static RestDataSourceDto SourceOf(RestDataSource source) =>
        MateuCatalogs.ToDto(source with { Sample = null });

    private static AppHeaderActionDto CodeHeaderAction(AppHeaderAction action, string appRoute) =>
        YamlAppShell.HeaderActionOf(action.ActionId, action.Label, action.Icon, action.Route,
            (action.Children ?? []).Select(c => CodeHeaderAction(c, appRoute)).ToList(), appRoute) with
        {
            Section = Blank(action.Section),
            SeparatorBefore = action.SeparatorBefore,
            Disabled = action.Disabled,
            DisabledReason = Blank(action.DisabledReason),
            Confirm = Blank(action.Confirm),
            EnabledWhen = Blank(action.EnabledWhen),
            VisibleWhen = Blank(action.VisibleWhen),
        };

    /// <summary>The app header's widgets (slot <c>widgets</c>): the code shell's, then an
    /// IWidgetSupplier's — which wins over [Widget] properties, as Java's WidgetSupplier wins over
    /// its @Widget fields.</summary>
    private static List<ComponentDto> AppWidgets(Type appType, AppShell? shell)
    {
        var components = new List<IComponent>(shell?.Widgets ?? []);
        if (typeof(IWidgetSupplier).IsAssignableFrom(appType))
        {
            if (Activator.CreateInstance(appType) is IWidgetSupplier supplier)
                components.AddRange(supplier.Widgets() ?? []);
        }
        else if (appType.GetProperties(BindingFlags.Public | BindingFlags.Instance)
                     .Where(p => p.Find<WidgetAttribute>() is not null && ReadableValues.MayRead(p)).ToList() is { Count: > 0 } fields
                 && Activator.CreateInstance(appType) is { } instance)
        {
            components.AddRange(fields.Select(p => p.GetValue(instance)).OfType<IComponent>());
        }
        return components.Select(c => (ComponentDto)(ComponentMapper.Map(c) with { Slot = "widgets" })).ToList();
    }
}
