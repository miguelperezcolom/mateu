using System.Reflection;
using System.Text.RegularExpressions;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

/// <summary>What of an audit trail its reader may see: an entry about a field they may not see is left out whole,
/// before the page, the groups and the totals are made of the rest. The other backends do the same.</summary>
internal static partial class AuditedFields
{
    /// <summary>How many entries are asked for at a time, and at most (and in how many calls), of a trail the
    /// application pages itself.</summary>
    private const int Step = 500, Most = 10_000, Calls = 200;
    private const int Deepest = 5;

    [GeneratedRegex(@"[^\p{L}\p{N}\p{M}]+")] private static partial Regex Separators();
    [GeneratedRegex(@"\s+")] private static partial Regex Spaces();

    private static string Raw(string name) => Spaces().Replace(name, " ").Trim().ToLowerInvariant();

    /// <summary>A name as it is compared: its letters and digits, without case.</summary>
    private static string Plain(string name) => Separators().Replace(name, "").ToLowerInvariant();

    /// <summary>A field of the records of a trail: what it is called, and the fields inside it.</summary>
    private sealed record Field(IReadOnlySet<string> Names, bool Hidden, List<Field> Within);

    /// <summary>The fields of the records of a trail, and which of them the caller may not see.</summary>
    internal sealed class KeptFields
    {
        private readonly List<Field> _fields = [];
        // what the hidden ones and the others are called, as written
        private readonly HashSet<string> _hidden = [], _shown = [];
        private readonly Dictionary<string, bool> _said = [];

        internal bool Any { get; private set; }

        /// <summary>The fields of <paramref name="types"/> with their names (id, and label in every language of the
        /// catalogue), and which the caller may not see. A hidden field inside another counts by its name alone too,
        /// unless one they may see has it.</summary>
        internal static KeptFields From(IReadOnlyList<Type> types, IReadOnlyCollection<string>? byTheLayout, Func<string, IEnumerable<string>> translations)
        {
            var kept = new KeptFields();
            var noted = types.SelectMany(ReadableValues.HiddenNames).Concat(byTheLayout ?? []).Select(Plain).Where(n => n.Length > 0).ToHashSet();
            var inner = new List<(Field Field, string[] Texts)>();
            var seen = new HashSet<string>();
            kept.Any = noted.Count > 0;
            kept._fields.AddRange(noted.Select(name => new Field(new HashSet<string> { name }, true, [])));
            foreach (var type in types) Walk(type, kept._fields, "", false, [type]);
            foreach (var (field, texts) in inner)
            {
                kept._fields.Add(field with { Names = field.Names.Where(n => !seen.Contains(n)).ToHashSet() });
                kept._hidden.UnionWith(texts.Select(Raw).Where(text => !kept._shown.Contains(text)));
            }
            return kept;

            void Walk(Type type, List<Field> into, string path, bool hidden, IReadOnlyList<Type> above)
            {
                foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(p => p.GetIndexParameters().Length == 0))
                {
                    var at = path + Naming.CamelCase(p.Name);
                    var unseen = hidden || !ReadableValues.MayRead(p) || noted.Contains(Plain(at));
                    var label = p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name);
                    string[] texts = [p.Name, label, .. translations(label)];
                    var field = new Field(texts.Select(Plain).Where(n => n.Length > 0).ToHashSet(), unseen, []);
                    into.Add(field);
                    kept.Any |= unseen;
                    if (unseen && path.Length > 0) inner.Add((field, texts));
                    else if (unseen) kept._hidden.UnionWith(texts.Select(Raw));
                    else if (path.Length == 0)
                    {
                        seen.UnionWith(field.Names);
                        kept._shown.UnionWith(texts.Select(Raw));
                    }
                    if (Holds(p.PropertyType) is { } nested && !above.Contains(nested) && above.Count <= Deepest)
                        Walk(nested, field.Within, at + "-", unseen, [.. above, nested]);
                }
            }
        }

        /// <summary>Whether what an entry says it is about is a field the caller may not see, or is inside one.</summary>
        internal bool Hold(string? name)
        {
            if (string.IsNullOrEmpty(name)) return false;
            if (!_said.TryGetValue(name, out var said)) _said[name] = said = AboutHidden(name);
            return said;
        }

        /// <summary>The text is read as a path through the fields. A position or a key in a list, or something before
        /// the first name, may be skipped: the reading that skips least says what it is about. Of two that skip the
        /// same, a whole name goes before the start of one, and a hidden one before another.</summary>
        private bool AboutHidden(string text)
        {
            var raw = Raw(text);
            if (_hidden.Contains(raw)) return true;
            if (_shown.Contains(raw)) return false;
            var cuts = new HashSet<int>();
            var starts = new HashSet<int> { 0 };
            var name = "";
            var last = 0;
            foreach (Match m in Separators().Matches(text))
            {
                name += text[last..m.Index].ToLowerInvariant();
                last = m.Index + m.Length;
                var mark = Spaces().Replace(m.Value, "").Replace("_", "");
                if (mark.Length == 0) continue;
                cuts.Add(name.Length);
                if (mark != "-" || m.Length > 1) starts.Add(name.Length);
            }
            name += text[last..].ToLowerInvariant();
            (int Skipped, int Kind)? best = null;
            var been = new Dictionary<(List<Field>, int), int>();
            foreach (var start in starts.Where(start => start < name.Length)) Read(_fields, start, start);
            return best is { Kind: not 1 };

            void Reading(int skipped, int kind)
            {
                if (best is not { } b || (skipped, kind).CompareTo(b) < 0) best = (skipped, kind);
            }

            void Read(List<Field> fields, int at, int skipped)
            {
                if (been.TryGetValue((fields, at), out var before) && before <= skipped) return;
                been[(fields, at)] = skipped;
                foreach (var field in fields)
                    foreach (var called in field.Names)
                    {
                        if (string.CompareOrdinal(name, at, called, 0, called.Length) != 0) continue;
                        var to = at + called.Length;
                        if (to == name.Length)
                        {
                            Reading(skipped, field.Hidden ? 0 : 1);
                            continue;
                        }
                        if (field.Hidden && cuts.Contains(to)) Reading(skipped, 2);
                        if (field.Within.Count == 0) continue;
                        var digits = to;
                        while (digits < name.Length && char.IsDigit(name[digits])) digits++;
                        HashSet<int> after = [to, digits];
                        if (cuts.Contains(to)) after.UnionWith(cuts.Where(cut => cut > to));
                        foreach (var goOn in after) Read(field.Within, goOn, skipped + goOn - to);
                    }
            }
        }
    }

    /// <summary>The audited view's class and those of the records it shows.</summary>
    internal static IReadOnlyList<Type> RecordTypes(Type audited)
    {
        var types = new List<Type?> { audited, ReflectionMapper.CrudElementType(audited), ReflectionMapper.ListingTypes(audited)?.Row };
        if (CapabilityProfile.Of(audited) is { } profile) types.AddRange([profile.RowType, profile.DetailType, profile.EditorType, profile.FormType]);
        for (var t = audited; t is not null; t = t.BaseType)
            if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(EditableView<,>)) types.AddRange(t.GetGenericArguments());
        return types.OfType<Type>().Distinct().ToList();
    }

    /// <summary>The application's class a property holds, or a list of; else null.</summary>
    private static Type? Holds(Type type)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        if (type == typeof(string)) return null;
        if (ReadableValues.ElementTypes(type).FirstOrDefault() is { } element) return Holds(element);
        var ns = type.Namespace ?? "";
        return type.IsEnum || type.IsPrimitive || ns == "System" || ns.StartsWith("System.", StringComparison.Ordinal) ? null : type;
    }

    /// <summary>What <paramref name="read"/> answers, for a caller some fields are kept from. A trail the application
    /// pages is read from its start and paged here: its own total and pages count entries whose existence is not this
    /// caller's to know.</summary>
    internal static ListingData<AuditEntry> Visible(Func<Pageable, ListingData<AuditEntry>?> read, KeptFields kept, Pageable pageable, Type audited)
    {
        if (!kept.Any) return read(pageable) ?? ListingData<AuditEntry>.From([]);
        var all = new List<AuditEntry>();
        IReadOnlyList<AuditEntry> before = [];
        var step = Step;
        long says = 0;
        for (var page = 0; ; page++)
        {
            var found = read(pageable with { Page = page, Size = step }) ?? ListingData<AuditEntry>.From([]);
            if (found.TotalElements is not { } total) return ListingData<AuditEntry>.From(Mine(found.Content));
            says = total;
            // one that answers the same whatever the page has said it all
            if (found.Content.Count == 0 || found.Content.Select(Said).SequenceEqual(before.Select(Said))) break;
            all.AddRange(found.Content);
            before = found.Content;
            // its total is not to be trusted while it answers full pages, or more than it says
            if (found.Content.Count < step && all.Count == total) break;
            // it answers no more than these at a time: the next ones start after them
            if (page == 0 && found.Content.Count < step) step = found.Content.Count;
            if (all.Count < Most && page + 1 < Calls) continue;
            MateuLogging.For("Mateu.Sync").LogWarning(
                "{View}: the history was read up to its entry {Read}: a caller who may not see every field gets none after it",
                audited.FullName, all.Count);
            says = 0;
            break;
        }
        if (all.Count < says)
            MateuLogging.For("Mateu.Sync").LogWarning(
                "{View}: the history answered {Read} entries of the {Says} it says it has", audited.FullName, all.Count, says);
        var mine = Mine(all).ToList();
        var size = pageable.Size > 0 ? pageable.Size : Math.Max(mine.Count, 1);
        var from = Math.Min((long)Math.Max(pageable.Page, 0) * size, mine.Count);
        return new ListingData<AuditEntry>(mine.Skip((int)from).Take(size).ToList(), mine.Count);

        static object Said(AuditEntry e) => (e.When, e.Who, e.Action, e.Field, e.OldValue, e.NewValue);

        IEnumerable<AuditEntry> Mine(IEnumerable<AuditEntry> rows) => rows.Where(entry => !kept.Hold(entry.Field));
    }
}
