namespace Mateu.Uidl;

/// <summary>The port that TRANSLATES the text of a <see cref="MultilingualAttribute"/> field (Java's
/// <c>TextTranslator</c>). Mateu ships the UI but no translation service: register an implementation
/// as a service. Not to be confused with <see cref="ITranslator"/>, which translates Mateu's own
/// labels. Experimental (since 3.1).</summary>
public interface ITextTranslator
{
    /// <summary>The text in each target language (language → text); a language it cannot translate
    /// is left out.</summary>
    IReadOnlyDictionary<string, string> Translate(string text, string from, IReadOnlyList<string> to);
}

/// <summary>The languages of the app's multilingual fields that declare none (Java's
/// <c>LanguagesSupplier</c>), asked per request; wins over <c>MateuOptions.Languages</c>.
/// Experimental (since 3.1).</summary>
public interface ILanguagesSupplier
{
    /// <summary>The language codes, the first one the main one; null or empty = no opinion.</summary>
    IReadOnlyList<string>? Languages();
}
