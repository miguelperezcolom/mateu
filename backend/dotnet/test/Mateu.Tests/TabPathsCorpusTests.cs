using System.Text.Json.Nodes;
using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>The server leg of the tab-path corpus (<c>conformance/client/tab-paths.json</c>,
/// <c>selected</c>): the tab a strip opens from a path is the one Java's TabPaths, libs/mateu's
/// tabPathIndex and every renderer pick — .NET marks that tab active.</summary>
public class TabPathsCorpusTests
{
    private static JsonObject Corpus()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "client"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "client", "tab-paths.json")))!;
    }

    public static IEnumerable<object[]> Cases() =>
        Corpus()["selected"]!.AsArray().Select(c => new object[] { c!["name"]!.GetValue<string>() });

    private static List<string?> Strings(JsonNode? node) =>
        node!.AsArray().Select(k => k?.GetValue<string>()).ToList();

    [Theory]
    [MemberData(nameof(Cases))]
    public void A_strip_opens_the_tab_the_path_names(string name)
    {
        var c = Corpus()["selected"]!.AsArray().First(x => x!["name"]!.GetValue<string>() == name)!;
        Assert.Equal(c["expected"]!.GetValue<int>(),
            TabPaths.SelectedIndex(c["path"]?.GetValue<string>(), Strings(c["ancestors"]), Strings(c["keys"])));
    }
}
