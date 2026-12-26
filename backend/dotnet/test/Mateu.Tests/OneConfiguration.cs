using System.Collections.Concurrent;
using System.Reflection;
using Mateu.Core;
using Mateu.Uidl;

namespace Mateu.Tests;

/// <summary>The classes of one family of fixtures, as if they were all the application had: what a server reads of its
/// application grows with every class of it, and the whole test assembly has thousands.</summary>
internal sealed class FixturesOnly : Assembly
{
    private static readonly ConcurrentDictionary<string, Lazy<MateuRegistry>> Registries = new();
    private readonly Type[] _types;

    private FixturesOnly(string[] prefixes)
    {
        static string Outermost(Type type) => type.DeclaringType is { } outer ? Outermost(outer) : type.Name;
        _types = [.. typeof(FixturesOnly).Assembly.GetTypes().Where(t => prefixes.Any(p => Outermost(t).StartsWith(p, StringComparison.Ordinal)))];
    }

    /// <summary>The registry of the fixtures whose names start like that: made once, and only read.</summary>
    public static MateuRegistry Registry(params string[] prefixes) =>
        Registries.GetOrAdd(string.Join(",", prefixes), _ => new(() => new MateuRegistry(new FixturesOnly(prefixes)))).Value;

    public override Type[] GetTypes() => [.. _types];
    public override Type? GetType(string name) => _types.FirstOrDefault(t => t.FullName == name);
    public override string FullName => "fixtures";
}

/// <summary>What the servers of one configuration have in common, whoever asks: the registry, the files on disk, written
/// once, and the catalogues read from them, which nothing changes. Each server is a new one, with its own routes and
/// definitions.</summary>
internal sealed class OneConfiguration
{
    private static readonly ConcurrentDictionary<string, Lazy<OneConfiguration>> All = new();

    private readonly MateuRegistry _registry;
    private readonly string _dir;
    private readonly RestSourceRegistry _sources;
    private readonly ComponentRegistry _components;
    private readonly TranslationRegistry _translations;
    private readonly ActionRegistry _actions;
    private readonly FieldTypeRegistry _fieldTypes;

    private OneConfiguration(MateuRegistry registry, IEnumerable<KeyValuePair<string, string>> files)
    {
        _registry = registry;
        _dir = Directory.CreateTempSubdirectory("configuration-").FullName;
        AppDomain.CurrentDomain.ProcessExit += (_, _) => Directory.Delete(_dir, true);
        foreach (var (name, text) in files)
        {
            var path = Path.Combine(_dir, name);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, text);
        }
        (_sources, _components, _translations, _actions, _fieldTypes) = (new(registry, _dir), new(registry, _dir),
            new(registry, _dir), new(registry, _dir), new(registry, _dir));
    }

    /// <summary>The one of those files (path under the specs directory → text) for that registry.</summary>
    public static OneConfiguration Of(MateuRegistry registry, IEnumerable<KeyValuePair<string, string>> files)
    {
        var sorted = files.OrderBy(f => f.Key, StringComparer.Ordinal).ToList();
        var key = System.Runtime.CompilerServices.RuntimeHelpers.GetHashCode(registry) + "\u0000"
            + string.Join("\u0000", sorted.Select(f => f.Key + "\u0000" + f.Value));
        return All.GetOrAdd(key, _ => new(() => new(registry, sorted))).Value;
    }

    public SyncHandler Server(Func<Identity?> identity, Func<string?>? principal = null, IPresenceStore? presence = null,
        Func<IReadOnlyDictionary<string, string>>? query = null)
    {
        var server = new SyncHandler(_registry, identity: identity, specsDir: _dir, restSources: _sources, components: _components,
            translations: _translations, actionCatalog: _actions, fieldTypes: _fieldTypes)
        {
            Principal = principal, PresenceStore = presence ?? Presence.DefaultStore, RequestQuery = query,
        };
        return server;
    }
}
