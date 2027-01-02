using System.Text;

namespace Mateu.Core;

internal static class Naming
{
    /// <summary>"Name" → "name", "FirstName" → "firstName".</summary>
    public static string CamelCase(string s) =>
        string.IsNullOrEmpty(s) ? s : char.ToLowerInvariant(s[0]) + s[1..];

    private static readonly System.Text.RegularExpressions.Regex Code = new("^[A-Z][0-9]+(?![a-z0-9])");

    /// <summary>"firstName" / "FirstName" → "First name".</summary>
    public static string Humanize(string s)
    {
        if (string.IsNullOrEmpty(s)) return s;
        var sb = new StringBuilder();
        for (var i = 0; i < s.Length; i++)
        {
            var c = s[i];
            if (i > 0 && char.IsUpper(c) && !char.IsUpper(s[i - 1])) sb.Append(' ');
            // a number is a word of its own after a word (line1), not after a single letter (V2)
            else if (i > 1 && char.IsDigit(c) && char.IsLetter(s[i - 2]) && char.IsLetter(s[i - 1])
                     && (char.IsUpper(s[i - 2]) || char.IsLower(s[i - 1]))) sb.Append(' ');
            // a version or a code keeps its capital: "Tasks V2"
            var code = (i == 0 || !char.IsUpper(s[i - 1])) && Code.IsMatch(s[i..]);
            sb.Append(i == 0 ? char.ToUpperInvariant(c) : code ? c : char.ToLowerInvariant(c));
        }
        return sb.ToString();
    }

    /// <summary>An identifier as Java's <c>Humanizer.toUpperCaseFirst</c> shows it — used for enum
    /// members so every backend calls them the same: '.', '_' and '-' are spaces, words split at
    /// case and letter/non-letter boundaries, then lower case with the first letter upper
    /// (CHECK_OUT → "Check out", CheckOut → "Check out", ROOM1 → "Room 1").</summary>
    public static string HumanizeConstant(string s)
    {
        if (string.IsNullOrEmpty(s)) return s;
        s = s.Replace('.', ' ').Replace('_', ' ').Replace('-', ' ');
        s = System.Text.RegularExpressions.Regex.Replace(
            s, "(?<=[A-Z])(?=[A-Z][a-z])|(?<=[^A-Z'’])(?=[A-Z])|(?<=[A-Za-z])(?=[^A-Za-z0-9'’])|(?<=[A-Za-z][a-z]|[A-Z]{2})(?=[0-9])", " ");
        s = string.Join(' ', s.Split(' ').Select(w =>
            System.Text.RegularExpressions.Regex.IsMatch(w, "^[A-Z][0-9]+$") ? w : w.ToLowerInvariant()));
        s = System.Text.RegularExpressions.Regex.Replace(s, " +", " ");
        return s.Length > 1 ? char.ToUpperInvariant(s[0]) + s[1..] : s;
    }
}
