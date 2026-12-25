using System.Collections;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

// Offline operation: the four app-level actions of design/offline/protocol.md §2 (Java's
// OfflineActionRunner), answered in the first fragment's data.
internal sealed partial class SyncHandler
{
    internal const string OfflinePrefix = "_offline-";
    internal const string OfflineManifestAction = "_offline-manifest";
    internal const string OfflinePackAction = "_offline-pack";
    internal const string OfflinePullAction = "_offline-pull";
    internal const string OfflinePushAction = "_offline-push";
    internal const string OfflineUploadTicketAction = "_offline-upload-ticket";

    /// <summary>The error text when no store takes a file field's files (protocol.md §6).</summary>
    internal const string OfflineFilesNotAvailable = "Files cannot be uploaded here.";

    /// <summary>The field error of a file field whose value is not a stored file.</summary>
    internal const string OfflineFileNotUploaded = "This file has not been uploaded.";

    /// <summary>The key of the template record of an offline pack's view/edit templates.</summary>
    internal const string OfflineTemplateId = "__mateu_offline_record__";

    /// <summary>The page size a pull asks for when it names none, and the most it may ask for (env
    /// <c>MATEU_OFFLINE_MAX_PAGE_SIZE</c>, Java's <c>mateu.offline.max-page-size</c>).</summary>
    internal const int OfflineDefaultLimit = 500;

    internal static int OfflineMaxPageSize { get; set; } =
        int.TryParse(Environment.GetEnvironmentVariable("MATEU_OFFLINE_MAX_PAGE_SIZE"), out var max) && max > 0 ? max : 1000;

    /// <summary>Set while an offline pack renders its templates: a crud asked for the template
    /// record answers an empty one instead of reading its store.</summary>
    private static readonly AsyncLocal<bool> RenderingOfflineTemplate = new();

    private static readonly JsonSerializerOptions WireJson = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never,
    };

    private readonly HashSet<string> _offlineCapped = [];
    private string? _offlineBuild;

    private OfflineCatalog OfflineCatalogue => _offlineCatalogue ??= OfflineCatalog.For(registry, specsDir);
    private OfflineCatalog? _offlineCatalogue;

    internal static bool IsOfflineAction(string? actionId) =>
        actionId is OfflineManifestAction or OfflinePackAction or OfflinePullAction or OfflinePushAction
            or OfflineUploadTicketAction;

    /// <summary>The empty template record of a pack's sub-request, else null.</summary>
    private static object? OfflineTemplateOf(Type element, string? id)
    {
        if (id != OfflineTemplateId || !RenderingOfflineTemplate.Value) return null;
        var entity = New(element);
        if (EntityIds.PropertyOf(element) is { } key && key.PropertyType == typeof(string) && key.CanWrite)
            key.SetValue(entity, OfflineTemplateId);
        return entity;
    }

    private UIIncrementDto OfflineAction(Type appType, RunActionRqDto rq)
    {
        var resolved = OfflineCatalogue.Of(appType);
        var parameters = rq.Parameters ?? new();
        object answer = rq.ActionId switch
        {
            OfflineManifestAction => OfflineManifestOf(resolved),
            OfflinePullAction => OfflinePull(resolved, parameters),
            OfflinePushAction => OfflinePush(resolved, parameters),
            OfflineUploadTicketAction => OfflineUploadTicket(resolved, parameters),
            _ => OfflinePack(resolved, parameters, rq),
        };
        var key = "_offline_" + rq.ActionId![OfflinePrefix.Length..].Replace('-', '_');
        var data = new Dictionary<string, object?> { [key] = answer };
        return UIIncrementDto.Of(fragments: [new UIFragmentDto(rq.InitiatorComponentId ?? "", null, null, data, "Replace", null)]);
    }

    // ---------------------------------------------------------------------------- manifest

    private Dictionary<string, object?> OfflineManifestOf(ResolvedOffline resolved)
    {
        var datasets = new List<Dictionary<string, object?>>();
        var held = new HashSet<string>();
        foreach (var dataset in resolved.Datasets.Where(d => d.MayBeHeld()))
        {
            held.Add(dataset.Name);
            var d = dataset.Definition;
            datasets.Add(new Dictionary<string, object?>
            {
                ["name"] = dataset.Name,
                ["direction"] = OfflineCatalog.Wire(d.Direction),
                ["key"] = dataset.KeyField,
                ["conflicts"] = OfflineCatalog.Wire(d.Conflicts),
                ["preload"] = OfflineCatalog.Wire(d.Preload),
                ["estimatedRecords"] = Estimate(dataset),
                ["keepForSeconds"] = KeepForSeconds(d.KeepFor),
                ["refuseStale"] = d.RefuseStale,
                ["keepAfterPush"] = d.KeepAfterPush,
                ["wipeOnSignOut"] = d.WipeOnSignOut,
                ["maxRecords"] = d.MaxRecords,
                ["canCreateOffline"] = dataset.CanCreateOffline,
                ["fileFields"] = d.FileFields.ToList(),
                ["versionField"] = dataset.VersionField,
                ["schema"] = dataset.Schema,
            });
        }
        var routes = resolved.Routes.Where(r => held.Contains(r.Dataset))
            .Select(r => new Dictionary<string, object?> { ["route"] = r.Route, ["dataset"] = r.Dataset })
            .ToList();
        var answer = new Dictionary<string, object?> { ["datasets"] = datasets, ["routes"] = routes };
        // what the device holds of the ones left out waits for its user to sign in
        if (held.Count < resolved.Datasets.Count() && ActionGuard.CurrentIdentity() is null) answer["signedOut"] = true;
        return answer;
    }

    private static long? Estimate(OfflineDatasetEntry dataset)
    {
        try { return dataset.Source.Estimate(); }
        catch (Exception) { return null; }
    }

    /// <summary>A <c>keepFor</c> in seconds: an ISO-8601 duration (<c>PT12H</c>, <c>P7D</c>) or a
    /// short form (<c>7d</c>, <c>12h</c>, <c>30m</c>, <c>45s</c>); null when blank or unreadable.</summary>
    internal static long? KeepForSeconds(string? keepFor)
    {
        if (string.IsNullOrWhiteSpace(keepFor)) return null;
        var text = keepFor.Trim().ToLowerInvariant();
        var match = System.Text.RegularExpressions.Regex.Match(text, @"^(\d+)\s*([dhms])$");
        if (match.Success)
        {
            var n = long.Parse(match.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
            return match.Groups[2].Value switch { "d" => n * 86400, "h" => n * 3600, "m" => n * 60, _ => n };
        }
        try { return (long)System.Xml.XmlConvert.ToTimeSpan(keepFor.Trim().ToUpperInvariant()).TotalSeconds; }
        catch (FormatException) { return null; }
    }

    // ---------------------------------------------------------------------------- pull

    private static bool SaysWhoHoldsIt(OfflineDatasetEntry dataset) =>
        dataset.Source.Instance.GetType().Find<EyesOnlyAttribute>() is not null;

    private static bool IsForTheCaller(Type type) => ActionGuard.Authorized(type.Find<EyesOnlyAttribute>());

    /// <summary>Whether one of the lists of a dataset is for the caller. When none is, the dataset is still offered,
    /// with nothing in it, so that a device that has changes to send shows them to whoever made them. One whose source
    /// says who may hold it, or that no list shows, goes by itself.</summary>
    private bool IsOpen(OfflineDatasetEntry dataset) => SaysWhoHoldsIt(dataset)
        || OfflineListsOf(dataset) is var lists && (lists.Count == 0 || lists.Any(IsListForTheCaller));

    /// <summary>The cursor of a copy with nothing in it; another caller's own starts again from it.</summary>
    private const string NothingInIt = "~000000000000~";

    /// <summary>Its class, and one of its own addresses, if it has any.</summary>
    private bool IsListForTheCaller(Type list) => IsForTheCaller(list)
        && (AddressesOf(list) is { Count: 0 } || AddressesOf(list).Any(at => _routes.IsReachable(at, ActionGuard.Authorized)));

    /// <summary>The lists of a dataset, by name: those its offline screens show in any of the apps, and the one it is
    /// served from. One whose class is not for the caller says nothing, unless none is.</summary>
    private List<Type> OfflineListsOf(OfflineDatasetEntry dataset)
    {
        var all = OfflineCatalogue.ListsOf(dataset.Name, at => registry.Resolve(null, at) ?? registry.TypeByName(_routes.Match(at)?.Entry.ViewModel)).ToHashSet();
        if ((dataset.BoundCrud ?? (dataset.Source.Instance as IStoredRecords)?.List) is { } served) all.Add(served);
        // nobody opens a record in a list that is shown nowhere
        var shown = all.Where(t => AddressesOf(t).Count > 0 || OfflineCatalogue.InAMenu(t)).ToList();
        var lists = shown.Count > 0 ? shown : [.. all];
        var theirs = lists.Where(IsForTheCaller).ToList();
        return [.. (theirs.Count > 0 ? theirs : lists).OrderBy(t => t.FullName, StringComparer.Ordinal)];
    }

    /// <summary>What is closed to the caller in the lists whose addresses say which records they may hold: a record goes
    /// out when one of them opens it. Empty when the source says who holds the dataset ([EyesOnly]), when no list is
    /// known, or when one of them has nothing closed.</summary>
    private List<(Type List, List<RouteEntry> Closed)> OfflineClosedOf(OfflineDatasetEntry dataset)
    {
        if (SaysWhoHoldsIt(dataset)) return [];
        // the address for editing one, or for a new one, closes none of them
        var all = OfflineListsOf(dataset).Select(list =>
            (list, ClosedAddressesOf(list).Where(e => e.Route.Trim('/').Split('/')[^1] is not ("edit" or "new")).ToList())).ToList();
        return all.Any(l => l.Item2.Count == 0) ? [] : all;
    }

    private Dictionary<string, object?> OfflinePull(ResolvedOffline resolved, Dictionary<string, object?> parameters)
    {
        var dataset = OfflineDatasetFor(resolved, parameters);
        if (!dataset.Pulls) throw OfflineRefused(OfflinePullAction, dataset.Name, "the dataset is not pulled (UP)");
        var cursor = StateString(GetState(parameters, "cursor"));
        // the copy goes, once; but not while its user is not signed in: who they are may give it back
        var none = ActionGuard.CurrentIdentity() is null ? cursor : NothingInIt;
        if (!IsOpen(dataset))
            return new()
            {
                ["upserts"] = new List<object?>(), ["deletedKeys"] = new List<string>(), ["nextCursor"] = none,
                ["more"] = false, ["resetRequired"] = cursor != none, ["versionField"] = dataset.VersionField,
            };
        var limit = ToInt(GetState(parameters, "limit"), OfflineDefaultLimit);
        if (limit <= 0) limit = OfflineDefaultLimit;
        limit = Math.Min(limit, Math.Max(1, OfflineMaxPageSize));
        var closed = OfflineClosedOf(dataset);
        // what is closed to the caller, in the cursor: when it changes, the device's copy is sent again, whole
        var mark = closed.Count == 0 ? "" : "~" + Convert.ToHexStringLower(
            System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(string.Join('\n', closed.SelectMany(l => l.Closed.Select(e => e.Route).Prepend(l.List.FullName))))))[..12] + "~";
        var again = System.Text.RegularExpressions.Regex.Match(cursor ?? "", "^~[0-9a-f]{12}~").Value != mark;
        cursor = again || cursor is null || cursor.Length == mark.Length ? null : cursor[mark.Length..];
        var mayOpen = closed.Select(l => OpenRecordsOf(l.List, "", l.Closed)).ToList();
        bool Open(string? key) => mark == "" || (key is not null && mayOpen.Any(opens => opens(key)));
        bool Sent(object? record) => mark == "" || Open(OfflineRowOf(record)?.GetValueOrDefault(dataset.KeyField)?.ToString());
        SentRecords.Open.Value = mark == "" ? null : Sent;
        SentRecords.Of.Value = OfflineRowOf;
        (IReadOnlyList<object?> Upserts, IReadOnlyList<string> DeletedKeys, string? NextCursor, bool More, bool Reset) page;
        try { page = dataset.Source.Pull(cursor, limit) ?? ([], [], cursor, false, false); }
        finally { SentRecords.Of.Value = null; SentRecords.Open.Value = null; }
        var upserts = page.Upserts.Where(r => r is not null && Sent(r)).ToList();
        var deleted = page.DeletedKeys.Where(Open).ToList();
        var more = page.More;
        var cap = Math.Max(0, dataset.Definition.MaxRecords);
        if (upserts.Count > cap)
        {
            lock (_offlineCapped)
                if (_offlineCapped.Add(dataset.Name))
                    OfflineLog.LogWarning(
                        "Offline dataset {Dataset}: its source answered {Count} records, more than its maxRecords ({Cap}): the rest are not sent",
                        dataset.Name, upserts.Count, cap);
            upserts = upserts.Take(cap).ToList();
            more = false;
        }
        var rows = upserts.Select(r => (object?)OfflineRowOf(r)).ToList();
        OfflineLog.LogInformation("Offline pull of {Dataset}: {Count} records, {Deleted} deleted, more={More}",
            dataset.Name, rows.Count, deleted.Count, more);
        return new Dictionary<string, object?>
        {
            ["upserts"] = rows,
            ["deletedKeys"] = deleted,
            ["nextCursor"] = mark == "" ? page.NextCursor : mark + page.NextCursor,
            ["more"] = more,
            ["resetRequired"] = again || page.Reset,
            ["versionField"] = dataset.VersionField,
        };
    }

    /// <summary>A record as a listing row: the fields the caller may read, keys sorted.</summary>
    private static SortedDictionary<string, object?>? OfflineRowOf(object? record)
    {
        switch (record)
        {
            case null:
                return null;
            case IDictionary map:
            {
                var out_ = new SortedDictionary<string, object?>(StringComparer.Ordinal);
                foreach (DictionaryEntry e in map) out_[e.Key.ToString() ?? ""] = e.Value;
                return out_;
            }
            default:
                return new SortedDictionary<string, object?>(RowDict(record, RowProperties(record.GetType())), StringComparer.Ordinal);
        }
    }

    // ---------------------------------------------------------------------------- push

    /// <summary>What a device is answered for a change of a record whose address is closed to its user.</summary>
    internal const string NotAllowed = "You are not allowed to do this.";

    private static bool MayWrite(Type list, string actionId)
    {
        try
        {
            EnsureWriteAllowed(Activator.CreateInstance(list)!, list, actionId);
            return true;
        }
        catch (MateuForbiddenException) { return false; }
    }

    private bool MayChange(Type list, string key, ChangeOp op)
    {
        if (!IsListForTheCaller(list)) return false;
        try
        {
            if (op == ChangeOp.Create) EnsureMayCreate(list, "");
            else EnsureRecordReachable(list, "", [key], id => FindIn(Activator.CreateInstance(list)!)(id), edits: op == ChangeOp.Update);
            return true;
        }
        catch (MateuForbiddenException) { return false; }
    }

    private Dictionary<string, object?> OfflinePush(ResolvedOffline resolved, Dictionary<string, object?> parameters)
    {
        var dataset = OfflineDatasetFor(resolved, parameters);
        if (!dataset.Pushes) throw OfflineRefused(OfflinePushAction, dataset.Name, "the dataset takes no changes (DOWN)");
        if (Json(GetState(parameters, "change")) is not { ValueKind: JsonValueKind.Object } change)
            throw new UserFacingException("Which change?");
        var op = (Member(change, "op") is { ValueKind: JsonValueKind.String } o ? o.GetString() : null)?.Trim().ToLowerInvariant() switch
        {
            null => throw new UserFacingException("The change says nothing of what it does."),
            "create" => ChangeOp.Create,
            "update" => ChangeOp.Update,
            "delete" => ChangeOp.Delete,
            var other => throw new UserFacingException("Unknown change: " + other),
        };
        var key = StateString(Member(change, "key"));
        if (string.IsNullOrWhiteSpace(key)) throw new UserFacingException("The change names no record.");
        // one of its lists has to take the change
        var writes = op switch { ChangeOp.Create => "create", ChangeOp.Delete => "delete", _ => "save" };
        var lists = OfflineListsOf(dataset);
        var taking = lists.Where(l => MayWrite(l, writes)).ToList();
        if (taking.Count == 0 && lists.Count > 0) EnsureWriteAllowed(Activator.CreateInstance(lists[0])!, lists[0], writes);
        if (op == ChangeOp.Create && !dataset.CanCreateOffline)
            throw OfflineRefused(OfflinePushAction, dataset.Name, "its key is not a UUID");
        // the address of the record is closed to the caller: this change alone is refused, the device keeps it and says so
        if (taking.Count > 0 && !SaysWhoHoldsIt(dataset) && !taking.Any(list => MayChange(list, key, op)))
            return ActionGuard.CurrentIdentity() is null ? throw UntilSignedIn(OfflinePushAction, dataset.Name) : new() { ["result"] = "rejected", ["message"] = _mapper.Translate(NotAllowed), ["fieldErrors"] = new SortedDictionary<string, string>() };
        var creation = op == ChangeOp.Create;
        var type = dataset.RecordType;
        object? record = null;
        string? refused = null;
        IReadOnlyDictionary<string, object?> changedFields = new Dictionary<string, object?>();
        if (op != ChangeOp.Delete)
        {
            var posted = Fields(Member(change, "record"));
            var changed = Member(change, "changedFields") is { ValueKind: JsonValueKind.Object } c ? Fields(c) : null;
            // a file field holds a stored file: never the device's own reference, which the server
            // cannot read (the device uploads it at sync time, protocol.md §6)
            var notUploaded = NotUploaded(dataset.Definition.FileFields, posted, changed);
            if (notUploaded.Count > 0)
            {
                OfflineLog.LogInformation("Offline push to {Dataset} refused: key {Key}, {Count} file field(s) not uploaded",
                    dataset.Name, MateuLogging.Safe(key), notUploaded.Count);
                return new Dictionary<string, object?>
                {
                    ["result"] = "rejected",
                    ["message"] = _mapper.Translate(ReflectionMapper.ValidationTitle),
                    ["fieldErrors"] = notUploaded,
                };
            }
            var keyValue = JsonSerializer.SerializeToElement(key);
            if (IsMap(type))
            {
                posted[dataset.KeyField] = keyValue;
                record = posted.ToDictionary(e => e.Key, e => Plain(e.Value));
                changedFields = (changed ?? []).Where(e => e.Key != dataset.KeyField && e.Key != "id").ToDictionary(e => e.Key, e => Plain(e.Value));
            }
            else
            {
                // what the device may send is what the caller could have written in the editor
                var writable = ReflectionMapper.WritableOnSave(type, posted, creating: creation);
                writable[dataset.KeyField] = keyValue;
                // bean validation, as an online save: refused with the field errors, the source never called
                var candidate = New(type);
                BindState(candidate, new Dictionary<string, object?>(posted) { [dataset.KeyField] = keyValue }, record: true);
                var errors = _mapper.FieldViolations(type, candidate, creation ? "new" : "edit");
                if (errors.Count > 0)
                {
                    OfflineLog.LogInformation("Offline push to {Dataset} refused by validation: key {Key}, {Count} field(s)",
                        dataset.Name, MateuLogging.Safe(key), errors.Count);
                    return new Dictionary<string, object?>
                    {
                        ["result"] = "rejected",
                        ["message"] = _mapper.Translate(ReflectionMapper.ValidationTitle),
                        ["fieldErrors"] = new SortedDictionary<string, string>(errors, StringComparer.Ordinal),
                    };
                }
                record = New(type);
                BindState(record, writable, record: true, creating: creation);
                var changes = changed is null || changed.Count == 0
                    ? writable : ReflectionMapper.WritableOnSave(type, changed, creating: creation);
                try { changedFields = ChangesOf(dataset, key, changes, creation); }
                // as an online save says it: what came can't be laid over what is stored
                catch (UserFacingException e) { refused = e.Message; }
            }
        }
        var baseVersion = Plain(Member(change, "baseVersion"));
        DateTimeOffset? madeAt = DateTimeOffset.TryParse(StateString(Member(change, "madeAt")),
            System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var at)
            ? at : null;
        // every check passed: a repeat of this change id answers the first run's result
        IdempotencyKeys.Checkpoint();
        var outcome = refused is not null
            // one made from an older version is a conflict before anything else
            ? (dataset.Source.Instance as IStoredRecords)?.Conflict(key, baseVersion) ?? PushOutcome.Reject(refused)
            : dataset.Source.Push(key, op, record, changedFields, baseVersion, madeAt, StateString(Member(change, "changeId")));
        var answer = outcome switch
        {
            PushOutcome.Accepted a => new Dictionary<string, object?>
                { ["result"] = "accepted", ["newVersion"] = a.NewVersion, ["stored"] = OfflineRowOf(a.Stored) },
            PushOutcome.Rejected r => new Dictionary<string, object?>
            {
                ["result"] = "rejected", ["message"] = r.Message,
                ["fieldErrors"] = new SortedDictionary<string, string>(
                    r.FieldErrors.ToDictionary(e => e.Key, e => e.Value), StringComparer.Ordinal),
            },
            PushOutcome.Conflict k => new Dictionary<string, object?>
                { ["result"] = "conflict", ["current"] = OfflineRowOf(k.Current), ["currentVersion"] = k.CurrentVersion },
            _ => throw new InvalidOperationException("The dataset " + dataset.Name + " answered no outcome"),
        };
        OfflineLog.LogInformation("Offline push to {Dataset}: {Op} {Key} → {Result}",
            dataset.Name, op.ToString().ToLowerInvariant(), MateuLogging.Safe(key), answer["result"]);
        return answer;
    }

    // ---------------------------------------------------------------------------- files

    /// <summary><c>_offline-upload-ticket {dataset, field, count}</c>: an upload ticket asked at sync
    /// time for one of a dataset's file fields, bound to the caller (protocol.md §6).</summary>
    private Dictionary<string, object?> OfflineUploadTicket(ResolvedOffline resolved, Dictionary<string, object?> parameters)
    {
        var dataset = OfflineDatasetFor(resolved, parameters);
        if (!dataset.Pushes) throw OfflineRefused(OfflineUploadTicketAction, dataset.Name, "the dataset takes no changes (DOWN)");
        if (!IsOpen(dataset))
            throw ActionGuard.CurrentIdentity() is null ? UntilSignedIn(OfflineUploadTicketAction, dataset.Name)
                : OfflineRefused(OfflineUploadTicketAction, dataset.Name, "its lists are not for the caller");
        var field = StateString(GetState(parameters, "field"));
        if (field is null || !dataset.Definition.FileFields.Contains(field))
            throw OfflineRefused(OfflineUploadTicketAction, dataset.Name, "not one of its file fields");
        var count = Math.Max(1, ToInt(GetState(parameters, "count"), 1));
        var declared = IsMap(dataset.RecordType) ? null
            : OfflineCatalog.PropertyNamed(dataset.RecordType, field)?.GetCustomAttribute<FileUploadAttribute>(true);
        if (declared?.Storage == FileUploadAttribute.Inline || Uploads is not { } uploads
            || uploads.Find(declared?.Storage) is not { } store)
            throw new UserFacingException(OfflineFilesNotAvailable);
        var maxBytes = declared is { MaxBytes: > 0 } ? declared.MaxBytes : FileUploads.DefaultMaxBytes;
        var accept = declared?.Accept ?? "";
        OfflineLog.LogInformation("Offline upload ticket for {Dataset}.{Field} ({Count} file(s))",
            dataset.Name, MateuLogging.Safe(field), count);
        return new Dictionary<string, object?>
        {
            ["uploadUrl"] = FileUploads.UploadPath,
            ["ticket"] = uploads.Issue(store.Name, field, maxBytes, accept, count > 1, uploads.Caller()),
            ["maxBytes"] = maxBytes,
            ["accept"] = accept,
            ["direct"] = store.DirectUploads,
        };
    }

    /// <summary>The field errors of the file fields whose value (in the record or the changed fields)
    /// is not a stored file (<c>mateu-file:</c>), null or blank.</summary>
    private static SortedDictionary<string, string> NotUploaded(IEnumerable<string> fileFields,
        Dictionary<string, object?> posted, Dictionary<string, object?>? changed)
    {
        var errors = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var field in fileFields)
            if (!HoldsStoredFiles(posted.GetValueOrDefault(field))
                || !HoldsStoredFiles(changed?.GetValueOrDefault(field)))
                errors[field] = OfflineFileNotUploaded;
        return errors;
    }

    private static bool HoldsStoredFiles(object? value) => value switch
    {
        null => true,
        JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => true,
        JsonElement { ValueKind: JsonValueKind.Array } a => a.EnumerateArray().All(e => HoldsStoredFiles(e)),
        JsonElement { ValueKind: JsonValueKind.String } s => IsStoredFileText(s.GetString()),
        JsonElement e => IsStoredFileText(e.ToString()),
        string s => IsStoredFileText(s),
        IEnumerable list => list.Cast<object?>().All(HoldsStoredFiles),
        var other => IsStoredFileText(other.ToString()),
    };

    private static bool IsStoredFileText(string? text) =>
        string.IsNullOrWhiteSpace(text) || text.StartsWith(StoredFile.Scheme, StringComparison.Ordinal);

    /// <summary>The changed fields the caller may write, by the properties of the record, with the values an online
    /// save would store: what was sent laid over the stored record, which keeps what the caller can't see or change
    /// inside its objects and rows. A field of an object may come by its own name, <c>&lt;field&gt;-&lt;key&gt;</c>.
    /// Which record it is, the key says: neither it nor the record's id is one of them.</summary>
    private Dictionary<string, object?> ChangesOf(OfflineDatasetEntry dataset, string key,
        Dictionary<string, object?> sent, bool creating)
    {
        var type = dataset.RecordType;
        var own = new[] { OfflineCatalog.PropertyNamed(type, dataset.KeyField), EntityIds.PropertyOf(type) };
        var stored = creating ? null : StoredOf(dataset, key);
        var entity = stored is null ? New(type) : CopyOf(stored, type);
        BindState(entity, sent, record: true, creating: creating);
        var changes = new Dictionary<string, object?>();
        foreach (var name in sent.Keys)
        {
            var parts = name.Split('-', 2);
            if (OfflineCatalog.PropertyNamed(type, parts[0]) is { CanRead: true } p && !own.Contains(p) && ActionGuard.MayWrite(p)
                && (parts.Length == 1 || ReflectionMapper.IsNestedFormPropertyType(p)))
                changes[parts[0]] = p.GetValue(entity);
        }
        return changes;
    }

    /// <summary>The record a change is about, as its source has it or, of a source the application writes, the crud of
    /// its screen; null when there is none to ask.</summary>
    private object? StoredOf(OfflineDatasetEntry dataset, string key)
    {
        if (dataset.Source.Instance is IStoredRecords source) return source.Stored(key);
        if (OfflineListsOf(dataset).FirstOrDefault(l => dataset.RecordType.IsAssignableFrom(OfflineCatalog.CrudElement(l))) is not { } crud) return null;
        try { return crud.GetMethod("Get")!.Invoke(Activator.CreateInstance(crud), [key]); }
        catch (TargetInvocationException e) when (e.InnerException is not null)
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(e.InnerException).Throw();
            throw;
        }
    }

    private static bool IsMap(Type type) => typeof(IDictionary).IsAssignableFrom(type);

    /// <summary>A wire value as a JsonElement (a value a test handed in-process is serialized).</summary>
    private static JsonElement? Json(object? value) => value switch
    {
        null => null,
        JsonElement e => e,
        _ => JsonSerializer.SerializeToElement(value, WireJson),
    };

    private static JsonElement? Member(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) ? value : null;

    private static Dictionary<string, object?> Fields(JsonElement? element)
    {
        var out_ = new Dictionary<string, object?>();
        if (element is { ValueKind: JsonValueKind.Object } o)
            foreach (var p in o.EnumerateObject()) out_[p.Name] = p.Value;
        return out_;
    }

    /// <summary>A JSON value as a plain CLR value (string, long/double, bool, list, map, null).</summary>
    private static object? Plain(object? value) => value switch
    {
        null => null,
        JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => null,
        JsonElement { ValueKind: JsonValueKind.String } e => e.GetString(),
        JsonElement { ValueKind: JsonValueKind.True } => true,
        JsonElement { ValueKind: JsonValueKind.False } => false,
        JsonElement { ValueKind: JsonValueKind.Number } e => e.TryGetInt64(out var n) ? n : e.GetDouble(),
        JsonElement { ValueKind: JsonValueKind.Array } e => e.EnumerateArray().Select(v => Plain(v)).ToList(),
        JsonElement { ValueKind: JsonValueKind.Object } e => e.EnumerateObject().ToDictionary(p => p.Name, p => Plain(p.Value)),
        _ => value,
    };

    // ---------------------------------------------------------------------------- pack

    private Dictionary<string, object?> OfflinePack(ResolvedOffline resolved, Dictionary<string, object?> parameters, RunActionRqDto rq)
    {
        var routeText = StateString(GetState(parameters, "route"));
        var route = routeText is null ? null : resolved.Route(routeText);
        if (route is null) throw new UserFacingException("This screen does not work offline.");
        var dataset = resolved.Dataset(route.Dataset);
        if (dataset is null || !dataset.MayBeHeld() || !IsOpen(dataset))
            throw OfflineRefused(OfflinePackAction, route.Dataset, "not a dataset the caller may hold");
        var path = route.Route;
        var basePath = path.EndsWith('/') ? path : path + "/";
        var mayCreate = dataset.Pushes && dataset.CanCreateOffline;
        var mayEdit = dataset.Pushes;
        var mayDelete = dataset.Pushes;
        // what the buttons of this screen say; the change itself is judged when it comes
        var lists = route.Screen is { } screen && OfflineCatalog.CrudElement(screen) is not null ? [screen] : OfflineListsOf(dataset);
        if (lists.Count > 0)
        {
            mayCreate = mayCreate && lists.Any(l => MayWrite(l, "create"));
            mayEdit = mayEdit && lists.Any(l => MayWrite(l, "save"));
            mayDelete = mayDelete && lists.Any(l => MayWrite(l, "delete"));
        }
        var list = WithoutRows(OfflineLoad(path, rq, template: false));
        var view = OfflineLoad(basePath + OfflineTemplateId, rq, template: true);
        var edit = mayEdit ? OfflineLoad(basePath + OfflineTemplateId + "/edit", rq, template: true) : null;
        var create = mayCreate ? OfflineLoad(basePath + "new", rq, template: true) : null;
        var filters = FiltersOf(list);
        var lookups = new Dictionary<string, object?>();
        foreach (var (field, covering) in OfflineCatalog.Lookups(dataset.RecordType, resolved))
            if (covering is not null && resolved.Dataset(covering) is { } answering)
                lookups[field] = new Dictionary<string, object?>
                {
                    ["dataset"] = covering,
                    ["labelField"] = LabelFieldOf(answering),
                    ["searchable"] = SearchableFields(answering.RecordType),
                };
        OfflineLog.LogInformation("Offline pack of {Route} ({Dataset})", path, dataset.Name);
        return new Dictionary<string, object?>
        {
            ["route"] = path,
            ["dataset"] = dataset.Name,
            ["build"] = _offlineBuild ??= VersionSkew.Compute(registry, specsDir ?? Path.Combine("specs", "ui")),
            ["list"] = list,
            ["view"] = view,
            ["edit"] = edit,
            ["create"] = create,
            ["templateId"] = OfflineTemplateId,
            ["searchable"] = SearchableFields(dataset.RecordType),
            ["filters"] = filters,
            ["offlineActions"] = OfflineActions(mayCreate, mayEdit, mayDelete),
            // what the device indexes: the filtered fields the caller may read
            ["indexFields"] = IndexFields(filters).Where(ReadableProperties(dataset.RecordType)
                .Select(p => Naming.CamelCase(p.Name)).ToHashSet().Contains).ToList(),
            ["lookups"] = lookups,
            ["fieldTypes"] = FieldTypesOf(dataset.RecordType),
        };
    }

    /// <summary>The answer that draws <paramref name="route"/>'s screen as the wire JSON, or null when
    /// it fails: a load, following a crud's MEDIATOR shell to the screen it opens, at most 3 hops.</summary>
    private JsonNode? OfflineLoad(string route, RunActionRqDto rq, bool template)
    {
        var previous = RenderingOfflineTemplate.Value;
        RenderingOfflineTemplate.Value = template;
        try
        {
            var sub = new RunActionRqDto
            {
                Route = route, ConsumedRoute = "", ActionId = "", AppState = rq.AppState,
                InitiatorComponentId = rq.InitiatorComponentId,
            };
            for (var hops = 0; ; hops++)
            {
                var answer = JsonSerializer.SerializeToNode(HandleUnresolved(sub, RequestBaseUrl.Value), WireJson);
                if (MediatorHome(answer) is { } home && hops < 3)
                {
                    sub = sub with
                    {
                        Route = (string?)home["homeRoute"],
                        ConsumedRoute = (string?)home["homeConsumedRoute"] ?? "",
                        ServerSideType = (string?)home["homeServerSideType"],
                        ComponentState = home["_state"] is JsonObject state
                            ? state.ToDictionary(e => e.Key, e => (object?)JsonSerializer.SerializeToElement(e.Value))
                            : new(),
                    };
                    continue;
                }
                return HasErrors(answer) ? null : answer;
            }
        }
        catch (Exception e)
        {
            OfflineLog.LogInformation("Offline pack: no template for {Route} ({Failure})", route, e.GetType().Name);
            return null;
        }
        finally
        {
            RenderingOfflineTemplate.Value = previous;
        }
    }

    /// <summary>The MEDIATOR app metadata of an answer (a crud's own shell) with its state; else null.</summary>
    private static JsonObject? MediatorHome(JsonNode? answer)
    {
        if (answer?["fragments"] is not JsonArray fragments) return null;
        foreach (var fragment in fragments)
        {
            if (fragment?["component"]?["children"] is not JsonArray children) continue;
            foreach (var child in children)
                if (child?["metadata"] is JsonObject metadata
                    && (string?)metadata["type"] == "App" && (string?)metadata["variant"] == "MEDIATOR"
                    && metadata["homeRoute"] is JsonValue)
                {
                    var home = (JsonObject)metadata.DeepClone();
                    if (fragment["state"] is JsonObject state) home["_state"] = state.DeepClone();
                    return home;
                }
        }
        return null;
    }

    private static bool HasErrors(JsonNode? answer) =>
        answer?["messages"] is JsonArray messages && messages.Any(m => (string?)m?["variant"] == "error");

    /// <summary>The listing's answer without any rows it may already carry.</summary>
    private static JsonNode? WithoutRows(JsonNode? answer)
    {
        Strip(answer, 0);
        return answer;

        static void Strip(JsonNode? node, int depth)
        {
            if (depth > 40) return;
            if (node is JsonObject o)
            {
                if (o["page"] is JsonObject page && page.ContainsKey("content"))
                {
                    page["content"] = new JsonArray();
                    page["totalElements"] = 0;
                }
                foreach (var (_, value) in o.ToList()) Strip(value, depth + 1);
            }
            else if (node is JsonArray a)
                foreach (var value in a.ToList()) Strip(value, depth + 1);
        }
    }

    /// <summary>The listing's filter fields (the crud metadata's <c>filters</c>), as the wire has them.</summary>
    private static List<JsonNode?> FiltersOf(JsonNode? answer)
    {
        var found = new List<JsonNode?>();
        Find(answer, 0);
        return found;

        bool Find(JsonNode? node, int depth)
        {
            if (depth > 60) return false;
            if (node is JsonObject o)
            {
                if ((string?)(o["type"] as JsonValue) == "Crud" && o["filters"] is JsonArray filters)
                {
                    found.AddRange(filters.Select(f => f?.DeepClone()));
                    return true;
                }
                return o.Any(e => Find(e.Value, depth + 1));
            }
            return node is JsonArray a && a.Any(v => Find(v, depth + 1));
        }
    }

    private static List<string> IndexFields(List<JsonNode?> filters)
    {
        var out_ = new List<string>();
        foreach (var filter in filters)
            if (filter?["fieldId"] is JsonValue id && id.TryGetValue<string>(out var text))
            {
                var name = System.Text.RegularExpressions.Regex.Replace(text, "_(from|to)$", "");
                if (!out_.Contains(name)) out_.Add(name);
            }
        return out_;
    }

    private static List<string> OfflineActions(bool create, bool edit, bool delete)
    {
        var out_ = new List<string> { "search", "view" };
        if (create) out_.AddRange(["new", "create", "cancel-new"]);
        if (edit) out_.AddRange(["edit", "save", "cancel-edit"]);
        if (delete) out_.Add("delete");
        return out_;
    }

    private static IEnumerable<PropertyInfo> ReadableProperties(Type type) =>
        IsMap(type) ? [] : type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.CanRead && p.GetIndexParameters().Length == 0 && ReadableValues.MayRead(p));

    /// <summary>The fields the default search reads: the record's plain values the caller may read.</summary>
    private static List<string> SearchableFields(Type type) =>
        ReadableProperties(type)
            .Where(p =>
            {
                var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
                return t == typeof(string) || t.IsEnum || (t.IsPrimitive && t != typeof(bool)) || t == typeof(decimal)
                       || t == typeof(DateOnly) || t == typeof(DateTime) || t == typeof(DateTimeOffset) || t == typeof(TimeOnly);
            })
            .Select(p => Naming.CamelCase(p.Name)).ToList();

    /// <summary>Every readable field → its type in the search corpus' names (protocol.md §3).</summary>
    private static Dictionary<string, string> FieldTypesOf(Type type) =>
        ReadableProperties(type).ToDictionary(p => Naming.CamelCase(p.Name), p => CorpusType(p.PropertyType));

    internal static string CorpusType(Type declared)
    {
        var nullable = Nullable.GetUnderlyingType(declared);
        var t = nullable ?? declared;
        var primitive = nullable is null && t.IsValueType;
        if (t == typeof(string) || t == typeof(Guid) || t == typeof(char)) return "string";
        if (t.IsEnum) return "enum";
        if (t == typeof(int) || t == typeof(long) || t == typeof(short) || t == typeof(byte)
            || t == typeof(uint) || t == typeof(ulong) || t == typeof(ushort) || t == typeof(sbyte))
            return primitive ? "integerPrimitive" : "integer";
        if (t == typeof(System.Numerics.BigInteger)) return "integer";
        if (t == typeof(double) || t == typeof(float) || t == typeof(decimal)) return primitive ? "numberPrimitive" : "number";
        if (t == typeof(bool)) return primitive ? "booleanPrimitive" : "boolean";
        if (t == typeof(DateOnly)) return "date";
        if (t == typeof(TimeOnly)) return "time";
        if (t == typeof(DateTime) || t == typeof(DateTimeOffset)) return "dateTime";
        if (typeof(IEnumerable).IsAssignableFrom(t)) return "array";
        return "object";
    }

    /// <summary>The field a lookup shows of a record of <paramref name="dataset"/>: the first of
    /// name/title/label/description, else the first string field that is not the key.</summary>
    private static string LabelFieldOf(OfflineDatasetEntry dataset)
    {
        var strings = ReadableProperties(dataset.RecordType).Where(p => p.PropertyType == typeof(string))
            .Select(p => Naming.CamelCase(p.Name)).ToList();
        foreach (var preferred in new[] { "name", "title", "label", "description" })
            if (strings.Contains(preferred)) return preferred;
        return strings.FirstOrDefault(s => s != dataset.KeyField) ?? dataset.KeyField;
    }

    // ---------------------------------------------------------------------------- shared

    private static OfflineDatasetEntry OfflineDatasetFor(ResolvedOffline resolved, Dictionary<string, object?> parameters)
    {
        var name = StateString(GetState(parameters, "dataset"));
        var dataset = resolved.Dataset(name);
        if (dataset is not null && !dataset.MayBeHeld() && ActionGuard.CurrentIdentity() is null)
            throw UntilSignedIn("offline", dataset.Name);
        // an unknown dataset and one the caller may not hold are answered alike
        if (dataset is null || !dataset.MayBeHeld()) throw OfflineRefused("offline", name, "no dataset the caller may hold");
        return dataset;
    }

    /// <summary>The device keeps the change as it is and asks its user to sign in.</summary>
    private static MateuForbiddenException UntilSignedIn(string action, string dataset)
    {
        OfflineLog.LogInformation("{Action} of offline dataset {Dataset} waits for its user to sign in", action, dataset);
        return new MateuForbiddenException(action + ": not signed in") { Status = 401 };
    }

    private static MateuForbiddenException OfflineRefused(string action, string? dataset, string why)
    {
        OfflineLog.LogWarning("Refused {Action} of offline dataset {Dataset}: {Why}", action, MateuLogging.Safe(dataset), why);
        return new MateuForbiddenException(action + ": " + why);
    }

    private static ILogger OfflineLog => MateuLogging.For("Mateu.Offline");
}
