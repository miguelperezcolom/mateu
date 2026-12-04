using System.Reflection;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Multilingual fields (Java's <c>infra.multilingual</c>): the languages of a field, the
/// registered translator and the one text a listing cell shows. One per application (AddMateu builds
/// it from the ITextTranslator / ILanguagesSupplier services); the request being handled reads it
/// through <see cref="Current"/>. Experimental (since 3.1).</summary>
public sealed class MultilingualSupport(
    IEnumerable<ITextTranslator>? translators = null,
    IEnumerable<ILanguagesSupplier>? suppliers = null,
    string? configured = null)
{
    /// <summary>The prefix of a field's translate action (<c>translate-&lt;field&gt;</c>).</summary>
    public const string ActionPrefix = "translate-";

    /// <summary>The key the translations travel under in the answer's data.</summary>
    public const string ResultKey = "_translations";

    private static readonly AsyncLocal<MultilingualSupport?> CurrentLocal = new();
    private static readonly AsyncLocal<string?> UiLanguageLocal = new();
    private static readonly MultilingualSupport None = new();

    private readonly IReadOnlyList<ITextTranslator> _translators = (translators ?? []).ToList();
    private readonly IReadOnlyList<ILanguagesSupplier> _suppliers = (suppliers ?? []).ToList();
    private readonly string? _configured =
        string.IsNullOrWhiteSpace(configured) ? Environment.GetEnvironmentVariable("MATEU_LANGUAGES") : configured;

    /// <summary>The support of the request being handled (none registered → no translator, English).</summary>
    public static MultilingualSupport Current => CurrentLocal.Value ?? None;

    /// <summary>The language the UI speaks to this caller (AppDto.locale), or null.</summary>
    public static string? UiLanguage => UiLanguageLocal.Value;

    internal static void SetCurrent(MultilingualSupport? support, string? uiLanguage)
    {
        CurrentLocal.Value = support;
        UiLanguageLocal.Value = uiLanguage;
    }

    /// <summary>The translator (the first one registered), or null.</summary>
    public ITextTranslator? Translator => _translators.Count > 0 ? _translators[0] : null;

    /// <summary>The declared languages, else the app's, else English — trimmed, no blanks or repeats.</summary>
    public IReadOnlyList<string> Resolve(IEnumerable<string>? declared)
    {
        var own = Clean(declared);
        if (own.Count > 0) return own;
        foreach (var supplier in _suppliers)
        {
            var supplied = Clean(supplier.Languages());
            if (supplied.Count > 0) return supplied;
        }
        var fromSetting = Clean(_configured?.Split(','));
        return fromSetting.Count > 0 ? fromSetting : ["en"];
    }

    /// <summary>The languages of a [Multilingual] property.</summary>
    public IReadOnlyList<string> LanguagesOf(PropertyInfo p) => Resolve(p.Find<MultilingualAttribute>()?.Languages);

    /// <summary>The one text of a multilingual value: <paramref name="language"/>'s (its primary
    /// subtag matches too), else the first one with a text, else empty (Java's MultilingualText.preferred).</summary>
    public static string Preferred(System.Collections.IDictionary? values, string? language)
    {
        if (values is null || values.Count == 0) return "";
        var entries = values.Keys.Cast<object>().Select(k => (Key: k.ToString() ?? "", Text: values[k]?.ToString() ?? "")).ToList();
        if (!string.IsNullOrWhiteSpace(language))
        {
            var wanted = language.Trim();
            var exact = entries.FirstOrDefault(e => e.Key == wanted).Text ?? "";
            if (!string.IsNullOrWhiteSpace(exact)) return exact;
            var primary = Primary(wanted);
            foreach (var e in entries)
                if (string.Equals(Primary(e.Key), primary, StringComparison.OrdinalIgnoreCase)
                    && !string.IsNullOrWhiteSpace(e.Text))
                    return e.Text;
        }
        return entries.FirstOrDefault(e => !string.IsNullOrWhiteSpace(e.Text)).Text ?? "";
    }

    /// <summary>A value read back into a [Multilingual] property from a listing row (a selected
    /// row): the cell carried one text (<see cref="Preferred"/>), so it comes back as that text in
    /// the language it was shown in — the UI's when the field has it, else its main one (Java's
    /// MultilingualText.fromCell). Null when <paramref name="raw"/> is not such a text.</summary>
    public Dictionary<string, string>? FromCell(PropertyInfo p, object? raw)
    {
        var text = raw switch
        {
            string s => s,
            System.Text.Json.JsonElement { ValueKind: System.Text.Json.JsonValueKind.String } e => e.GetString(),
            _ => null,
        };
        if (text is null || p.Find<MultilingualAttribute>() is null) return null;
        if (string.IsNullOrWhiteSpace(text)) return new Dictionary<string, string>();
        var languages = LanguagesOf(p);
        var language = languages.Count > 0 ? languages[0] : "en";
        if (!string.IsNullOrWhiteSpace(UiLanguage))
        {
            var ui = UiLanguage!.Trim();
            var match = languages.FirstOrDefault(l => l == ui
                || string.Equals(Primary(l), Primary(ui), StringComparison.OrdinalIgnoreCase));
            if (match is not null) language = match;
        }
        return new Dictionary<string, string> { [language] = text };
    }

    private static string Primary(string tag)
    {
        var cut = tag.IndexOfAny(['-', '_']);
        return cut < 0 ? tag : tag[..cut];
    }

    private static List<string> Clean(IEnumerable<string>? languages)
    {
        var cleaned = new List<string>();
        foreach (var language in languages ?? [])
            if (!string.IsNullOrWhiteSpace(language) && !cleaned.Contains(language.Trim()))
                cleaned.Add(language.Trim());
        return cleaned;
    }
}
