using System.Reflection;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// A multilingual field's machine translation (translate-<field>; Java's TranslateFieldActionRunner).
internal sealed partial class SyncHandler
{
    /// <summary>The [Multilingual] property <c>translate-&lt;field&gt;</c> names on the view, or null
    /// (then the id falls through like any other action, and an unknown one is refused).</summary>
    private static PropertyInfo? TranslateTarget(Type type, string actionId)
    {
        var name = actionId[MultilingualSupport.ActionPrefix.Length..];
        return ReflectionMapper.EditableProperties(type)
            .FirstOrDefault(p => Naming.CamelCase(p.Name) == name && p.Find<MultilingualAttribute>() != null);
    }

    /// <summary>Answers the translations of <c>_text</c> (written in <c>_from</c>) into
    /// <c>_targets</c> (a list or a comma list; none = every other language of the field), as
    /// <c>Data{_translations}</c> — only the translations: the client merges them. Refused (403)
    /// when the field does not offer translation, the caller may not edit it, or no translator is
    /// registered; a language the field does not have is a user-facing error.</summary>
    private UIIncrementDto Translate(Type type, PropertyInfo p, RunActionRqDto rq)
    {
        var support = MultilingualSupport.Current;
        if (support.Translator is not { } translator
            || p.Find<MultilingualAttribute>() is not { Translatable: true }
            || !ReflectionMapper.IsEditable(type, p))
            throw ActionGuard.NoSuchAction(rq.ActionId!);
        var text = (StateString(GetState(rq.Parameters, "_text")) ?? "").Trim();
        var from = (StateString(GetState(rq.Parameters, "_from")) ?? "").Trim();
        var languages = support.LanguagesOf(p);
        if (from.Length == 0 || !languages.Contains(from))
            throw new UserFacingException("Unknown language: " + from);
        var targets = new List<string>();
        foreach (var target in TargetsOf(GetState(rq.Parameters, "_targets")))
            if (languages.Contains(target) && target != from && !targets.Contains(target))
                targets.Add(target);
        if (targets.Count == 0) targets.AddRange(languages.Where(l => l != from));
        var translations = new Dictionary<string, object?>();
        if (text.Length > 0 && targets.Count > 0)
            foreach (var (language, translated) in translator.Translate(text, from, targets))
                if (targets.Contains(language) && translated is not null)
                    translations[language] = translated;
        var data = new Dictionary<string, object?> { [MultilingualSupport.ResultKey] = translations };
        return UIIncrementDto.Of(fragments:
            [new UIFragmentDto(rq.InitiatorComponentId ?? "", null, null, data, "Replace", null)]);
    }

    private static List<string> TargetsOf(object? raw)
    {
        var targets = new List<string>();
        void Add(string? value)
        {
            if (!string.IsNullOrWhiteSpace(value)) targets.Add(value.Trim());
        }
        switch (raw)
        {
            case JsonElement { ValueKind: JsonValueKind.Array } array:
                foreach (var item in array.EnumerateArray()) Add(item.ValueKind == JsonValueKind.String ? item.GetString() : item.ToString());
                break;
            case JsonElement { ValueKind: JsonValueKind.String } single:
                foreach (var part in (single.GetString() ?? "").Split(',')) Add(part);
                break;
            case string s:
                foreach (var part in s.Split(',')) Add(part);
                break;
            case System.Collections.IEnumerable list:
                foreach (var item in list) Add(item?.ToString());
                break;
        }
        return targets;
    }
}
