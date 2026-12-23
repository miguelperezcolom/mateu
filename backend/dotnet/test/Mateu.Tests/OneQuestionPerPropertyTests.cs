using System.Text.RegularExpressions;
using Xunit;

namespace Mateu.Tests;

/// <summary>Who may see or change a property is asked in one place, ReadableValues.MayRead / ActionGuard.MayWrite, that
/// count the class AND its definition files. An attribute read anywhere else counts the class alone.</summary>
public sealed class OneQuestionPerPropertyTests
{
    private static readonly Regex Read = new(@"(?<of>\w+(\(\))?)\.(Find|GetCustomAttribute|IsDefined)\w*<?\(?(typeof\()?(EyesOnly|ReadOnlyUnless|DisabledUnless)Attribute");

    /// <summary>The guard; and what is the same for every caller: whether a grid is edited in its rows, whether a
    /// page may be written down for all of them, and what is drawn while nobody has asked who the caller is.</summary>
    private static readonly string[] Allowed = ["RowEditing.cs", "ActionGuard.cs", "BundleExporter.cs", "Archetypes.cs"];

    [Fact]
    public void Only_the_guard_reads_who_a_property_is_for()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Mateu.Core"))) dir = dir.Parent;
        var found =
            from file in Directory.EnumerateFiles(Path.Combine(dir!.FullName, "src"), "*.cs", SearchOption.AllDirectories)
            where !file.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !Allowed.Contains(Path.GetFileName(file))
            from line in File.ReadLines(file).Select((text, i) => (Text: text.Trim(), Number: i + 1))
            let read = Read.Match(line.Text)
            // of a method or a class: who may run or open it, that its own checks ask
            where read.Success && !IsOfAnother(read.Groups["of"].Value)
                && !line.Text.StartsWith("internal static bool Shown(PropertyInfo p)", StringComparison.Ordinal)
                && !line.Text.Contains("(member is PropertyInfo p ? ReadableValues.MayRead(p)")
            select $"{Path.GetFileName(file)}:{line.Number}: {line.Text}";
        Assert.Empty(found);
    }

    private static bool IsOfAnother(string of) => of is "m" or "method" or "type" or "owner" or "GetType()";
}
