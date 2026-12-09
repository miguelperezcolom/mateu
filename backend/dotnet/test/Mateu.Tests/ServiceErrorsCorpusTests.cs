using System.Text.Json.Nodes;
using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>The proxied leg of <c>conformance/client/service-errors.json</c>: what a failed call's body
/// says — the toast's message and the fields it names — read as Java and every client read it.</summary>
public class ServiceErrorsCorpusTests
{
    private static JsonObject Corpus()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "client"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "client", "service-errors.json")))!;
    }

    public static IEnumerable<object[]> Cases() =>
        Corpus()["cases"]!.AsArray().Select(c => new object[] { c!["name"]!.GetValue<string>() });

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_proxy_reads_an_error_body_as_the_browser_does(string name)
    {
        var c = Corpus()["cases"]!.AsArray().First(x => x!["name"]!.GetValue<string>() == name)!;
        var body = c["body"]!.GetValue<string>();
        Assert.Equal(c["message"]?.GetValue<string>(), SyncHandler.ServiceMessageOf(body));
        var expected = c["fieldErrors"]?.AsObject().ToDictionary(kv => kv.Key, kv => kv.Value!.GetValue<string>());
        var actual = ServiceFieldErrors.Of(body);
        if (expected is null) Assert.Null(actual);
        else Assert.Equal(expected.ToList(), actual!.ToList());
    }
}
