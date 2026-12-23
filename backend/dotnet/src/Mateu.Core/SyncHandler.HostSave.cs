using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// One edit state across levels (design/backoffice-components.md A2/A5; Java's HostSaveIslands):
// islands that take part in their HOST's save post their state with the host's validated actions,
// under componentState._islands.<key> — the key being the island property's dash path in the host's
// state (conditions-allotment). Two kinds, told apart by the property the key names:
//  - a LEVEL (a nested form drawn as a lazy island, [Tab(Load = OnOpen)]): its state IS part of the
//    host's, merged into the host's state under that path before the host is bound (MergeLevels);
//  - an editable-view island marked [Inline(ParticipatesInHostSave = true)]: it owns its
//    persistence, so it is saved, with its posted state, right before the host's action runs
//    (SaveIslands). A refusal there stops the host's save.
internal sealed partial class SyncHandler
{
    /// <summary>The component-state key carrying the islands' states.</summary>
    internal const string IslandsKey = "_islands";

    /// <summary>The request with every LEVEL island's state merged into the host's under its path
    /// (the flattened keys of that path dropped, so the island's values win; its <c>_</c>-keys left
    /// behind), and <c>_islands</c> left with the editable-view islands only. Unchanged when nothing
    /// was posted.</summary>
    private RunActionRqDto MergeLevels(RunActionRqDto rq)
    {
        if (!rq.ComponentState.TryGetValue(IslandsKey, out var raw) || AsStateMap(raw) is not { Count: > 0 } islands)
            return rq;
        var host = registry.TypeByName(rq.ServerSideType);
        var merged = new Dictionary<string, object?>(rq.ComponentState);
        merged.Remove(IslandsKey);
        var orchestrators = new Dictionary<string, object?>();
        foreach (var (key, posted) in islands)
        {
            if (string.IsNullOrWhiteSpace(key) || AsStateMap(posted) is not { } islandState) continue;
            // an island the host does not hold: dropped
            if (host is null || ReflectionMapper.PropertyAt(host, key) is not { } property) continue;
            if (ReflectionMapper.IsEditableView(property.PropertyType))
            {
                orchestrators[key] = islandState;
                continue;
            }
            if (!ReflectionMapper.IsNestedFormPropertyType(property)) continue;
            foreach (var stale in merged.Keys.Where(k => k == key || k.StartsWith(key + "-", StringComparison.Ordinal)).ToList())
                merged.Remove(stale);
            merged[key] = islandState.Where(kv => !kv.Key.StartsWith('_'))
                .ToDictionary(kv => kv.Key, kv => kv.Value);
        }
        if (orchestrators.Count > 0) merged[IslandsKey] = orchestrators;
        return rq with { ComponentState = merged };
    }

    /// <summary>Saves every editable-view island posted with this host action, each with its own
    /// posted state, as its own Save button would. Runs before the host's action; a refusal stops it
    /// there. Only an island its host declared <c>[Inline(ParticipatesInHostSave = true)]</c> may be
    /// saved through the host: any other is refused (403).</summary>
    private void SaveIslands(object host, RunActionRqDto rq)
    {
        if (!rq.ComponentState.TryGetValue(IslandsKey, out var raw) || AsStateMap(raw) is not { Count: > 0 } islands)
            return;
        foreach (var (key, posted) in islands)
        {
            if (AsStateMap(posted) is not { } islandState) continue;
            var property = ReflectionMapper.PropertyAt(host.GetType(), key);
            if (property is null || !ReflectionMapper.IsEditableView(property.PropertyType)) continue;
            if (property.Find<InlineAttribute>() is not { ParticipatesInHostSave: true })
                throw new MateuForbiddenException($"island does not take part in the host's save: {key}");
            var type = property.PropertyType;
            var view = (IEditableView)Activator.CreateInstance(type)!;
            // what the host fixed for the island comes from its seal, as in the island's own requests
            var islandRq = rq with { Route = "", ComponentState = new Dictionary<string, object?>(islandState) };
            var fixedScope = ScopeSeals.FixedScope(type, OwnProperties(type), islandRq, embedded: true);
            BindState(view, ScopeSeals.TrustedState(islandRq.ComponentState, fixedScope), fixedScope: fixedScope);
            if (fixedScope is not null) SetScope(view, fixedScope, clear: false);
            EnsureEditable(type, view);
            var editor = view.LoadEditor();
            BindState(editor, ReflectionMapper.WritableOnSave(editor.GetType(), islandState, creating: false), record: true, creating: false);
            if (_mapper.Violations(editor.GetType(), editor) is { Count: > 0 } broken)
                throw new UserFacingException(ReflectionMapper.ValidationTitle, string.Join("\n", broken));
            view.SaveEditor(editor);
        }
    }

    /// <summary>The key an island taking part in its host's save posts under, else null.</summary>
    private static string? HostSaveKey(RunActionRqDto rq) =>
        StateString(GetState(rq.ComponentState, ReflectionMapper.HostSaveMarker)) is { Length: > 0 } key ? key : null;
}
