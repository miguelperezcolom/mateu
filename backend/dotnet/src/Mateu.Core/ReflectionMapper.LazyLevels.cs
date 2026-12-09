using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Lazy tabs (<c>[Tab(Load = TabLoad.OnOpen)]</c>, design/backoffice-components.md A5): a
/// tab built the first time it is opened. (Mirrors Java's LazyTabs.)</summary>
internal static class LazyTabs
{
    /// <summary>Whether any property of the tab asks for it to be built on open.</summary>
    internal static bool IsLazy(IEnumerable<PropertyInfo> props) =>
        props.Any(p => p.Find<TabAttribute>() is { Load: TabLoad.OnOpen });
}

// A lazy tab's nested levels as islands (Java's EmbeddedOrchestratorFieldBuilder.lazyLevel).
internal sealed partial class ReflectionMapper
{
    /// <summary>The marker of a lazy LEVEL island: its state is a part of its host's.</summary>
    internal const string LevelMarker = "_level";

    /// <summary>The marker of an island that takes part in its host's save: the key (the field's
    /// dash path in the host's state) it posts its state under (Java's HOST_SAVE_MARKER).</summary>
    internal const string HostSaveMarker = "_hostSave";

    /// <summary>The route prefix of a level island: <c>/_level/&lt;DeclaringType&gt;/&lt;key&gt;</c>.</summary>
    internal const string LevelRoutePrefix = "/_level/";

    /// <summary>A property of a lazy tab drawn as a level island: a nested form, no orchestrator,
    /// no sub-resource.</summary>
    private bool IsLazyLevel(PropertyInfo p) =>
        IsNestedFormProperty(p) && !IsOrchestratorType(p.PropertyType) && p.Find<SubresourceAttribute>() is null;

    /// <summary>A lazy tab's level as an island: a ServerSide wrapper of a MEDIATOR app shell bound to
    /// the level's type, at <c>/_level/&lt;DeclaringType&gt;/&lt;key&gt;</c>, seeded with the level's
    /// current values and the markers that make it post its state with the host's save.</summary>
    private ComponentDto LazyLevel(PropertyInfo p, object instance)
    {
        var value = NestedValue(p, instance);
        var type = value.GetType();
        var key = PrefixedFieldId(p);
        var route = LevelRoutePrefix + p.DeclaringType!.Name + "/" + key;
        var marked = route + "?" + EmbeddedMarker + "=1&" + LazyMarker + "=1&" + LevelMarker + "=1&"
                     + HostSaveMarker + "=" + key;
        var initialData = InitialDataOf(type, value);
        initialData[EmbeddedMarker] = true;
        initialData[LevelMarker] = true;
        initialData[HostSaveMarker] = key;
        var id = "_" + key;
        var app = Client(new AppMetadataDto("", "MEDIATOR", [])
        {
            HomeRoute = marked,
            HomeConsumedRoute = route,
            HomeServerSideType = type.FullName!,
            ServerSideType = type.FullName!,
            Route = route,
            Style = "width: 100%;",
        }, id + "_app", []) with { Style = "width: 100%;" };
        return new ServerSideComponentDto(id, type.FullName!, marked, [app], initialData,
            [new ActionDto("*", ValidationRequired: false)], [], "width: 100%;", null, null);
    }

    /// <summary>The level type a <c>/_level/&lt;Host&gt;/&lt;key&gt;</c> route names, checked against
    /// <paramref name="named"/> (the request's serverSideType): the key must walk the host's nested
    /// forms to a property of that very type. Null when the route names no level.</summary>
    internal Type? LevelType(string? route, string? named, Func<string, Type?> typeBySimpleName)
    {
        var path = (route ?? "").Split('?')[0];
        if (!path.StartsWith(LevelRoutePrefix, StringComparison.Ordinal) || string.IsNullOrEmpty(named)) return null;
        var rest = path[LevelRoutePrefix.Length..].Trim('/').Split('/');
        if (rest.Length != 2) return null;
        var host = typeBySimpleName(rest[0]);
        if (host is null) return null;
        var p = PropertyAt(host, rest[1]);
        return p is not null && IsNestedFormProperty(p) && p.PropertyType.FullName == named ? p.PropertyType : null;
    }

    /// <summary>The property a dash path (<c>conditions-allotment</c>) names, walking nested types.</summary>
    internal static PropertyInfo? PropertyAt(Type type, string path)
    {
        PropertyInfo? found = null;
        var current = type;
        foreach (var segment in path.Split('-'))
        {
            if (current is null || segment.Length == 0) return null;
            found = EditableProperties(current).FirstOrDefault(p => Naming.CamelCase(p.Name) == segment);
            if (found is null) return null;
            current = found.PropertyType;
        }
        return found;
    }
}
