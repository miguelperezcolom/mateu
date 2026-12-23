using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Mateu.Tests;

public class UnPage
{
    public string Open { get; set; } = "OPENVAL";
    public string Own { get; set; } = "HUSH-own";
    [Button] public Message Act() => new("HUSH-acted");
}

[UI("/p-ui")]
public class UnUi
{
    public string Own { get; set; } = "HUSH-ui";
    [Button] public Message Act() => new("HUSH-acted");
}

/// <summary>A definition that cannot be read may have been closing something: what depends on it is refused,
/// with the file and the line in the log, and the rest of the application works.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class UnreadableFilesTests : IDisposable
{
    private const string Own = "{type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}";

    private static readonly Dictionary<string, string> Files = new()
    {
        ["routes.yaml"] = """
            type: Routes
            routes:
              - {route: p-layout, viewModel: Mateu.Tests.UnPage, layout: lay.yaml}
              - {route: p-only, layout: only.yaml}
              - {route: p-part, viewModel: Mateu.Tests.UnPage, layout: part.yaml}
              - {route: p-act, viewModel: Mateu.Tests.UnPage, layout: act.yaml}
              - {route: p-src, layout: src.yaml}
              - {route: p-ui, viewModel: Mateu.Tests.UnUi, access: {roles: [boss]}}
              - {route: p-fine, layout: fine.yaml}

            """,
        ["lay.yaml"] = $"layout: {Own}\n",
        ["only.yaml"] = "layout: {type: Text, text: HUSH-only, eyesOnly: {roles: [boss]}}\n",
        ["part.yaml"] = "layout: {type: VerticalLayout, content: [{type: Partial, ref: bit}]}\n",
        ["partials/bit.yaml"] = $"type: Partial\ncontent:\n  - {Own}\n",
        ["act.yaml"] = $"layout: {{type: VerticalLayout, content: [{{type: Button, label: Act, actionId: act}}, {Own}]}}\n",
        ["actions.yaml"] = "type: Actions\nactions:\n  - {id: act, access: {roles: [boss]}, steps: [{type: Navigate, route: p-only}]}\n",
        ["src.yaml"] = "layout: {type: FormField, id: pick, dataType: string, optionsSource: {ref: src}}\n",
        ["sources.yaml"] = "type: Sources\nsources:\n  - {name: src, stepUp: true, source: {url: 'http://127.0.0.1:9/x', proxy: true}}\n",
        ["fine.yaml"] = "layout: {type: Text, text: FINE}\n",
    };

    private static readonly string[] Pages = ["/p-layout", "/p-only", "/p-part", "/p-act", "/p-src", "/p-ui", "/p-fine"];

    private readonly string _dir = Directory.CreateTempSubdirectory("unreadable-").FullName;
    private readonly Lines _log = new();

    public UnreadableFilesTests() => MateuLogging.UseLoggerFactory(_log);

    public void Dispose()
    {
        MateuLogging.UseLoggerFactory(null);
        Directory.Delete(_dir, true);
    }

    private sealed class Lines : ILoggerFactory, ILogger
    {
        public readonly List<string> Errors = [];
        public ILogger CreateLogger(string categoryName) => this;
        public void AddProvider(ILoggerProvider provider) { }
        public void Dispose() { }
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? e, Func<TState, Exception?, string> text)
        {
            if (level == LogLevel.Error) Errors.Add(text(state, e));
        }
    }

    /// <summary>An app whose <paramref name="file"/> has a syntax error, or is missing; what staff is answered.</summary>
    private Func<string, string, string, string> App(string? file, string how = "syntax", params (string Name, string Text)[] changed)
    {
        foreach (var (name, text) in changed.Select(c => (c.Name, c.Text)).Concat(
                     Files.Where(f => changed.All(c => c.Name != f.Key)).Select(f => (f.Key, f.Value))))
        {
            if (name == file && how == "missing") continue;
            var path = Path.Combine(_dir, name);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, name == file ? text + "\n  : [unclosed {\n" : text);
        }
        var handler = new SyncHandler(new MateuRegistry(typeof(UnPage).Assembly), specsDir: _dir,
            identity: () => new Identity(Roles: ["staff"]));
        return (route, type, action) =>
        {
            try
            {
                return JsonSerializer.Serialize(handler.Handle(new RunActionRqDto
                {
                    Route = route, ConsumedRoute = "_empty", ServerSideType = type, ActionId = action, InitiatorComponentId = "x",
                }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
            }
            catch (UserFacingException e) { return e.Message; }
            catch (MateuForbiddenException) { return "403"; }
        };
    }

    [Theory]
    [InlineData("lay.yaml", "syntax", "/p-layout")]
    [InlineData("lay.yaml", "missing", "/p-layout")]
    [InlineData("only.yaml", "syntax", "/p-only")]
    [InlineData("only.yaml", "missing", "/p-only")]
    [InlineData("partials/bit.yaml", "syntax", "/p-part")]
    [InlineData("partials/bit.yaml", "missing", "/p-part")]
    [InlineData("actions.yaml", "syntax", "/p-act")]
    [InlineData("sources.yaml", "syntax", "/p-src")]
    [InlineData("routes.yaml", "syntax", "")]
    public void What_depends_on_it_is_refused_and_only_that(string file, string how, string page)
    {
        var ask = App(file, how);
        var answers = Pages.ToDictionary(p => p, p => ask(p, "", ""));
        Assert.Empty(answers.Where(a => a.Value.Contains("HUSH")).Select(a => a.Key));
        Assert.Equal(page == "" ? Pages : [page], answers.Where(a => a.Value == "This page is not available.").Select(a => a.Key));
        var said = _log.Errors.Where(m => m.StartsWith("Refused request")).ToList();
        Assert.NotEmpty(said);
        Assert.All(said, m => Assert.Contains(how == "syntax" ? $"{file}, line " : file, m));
    }

    [Theory]
    [InlineData("actions.yaml", "/p-act", "Mateu.Tests.UnPage")]
    [InlineData("lay.yaml", "/p-fine", "Mateu.Tests.UnPage")]
    [InlineData("routes.yaml", "/p-ui", "Mateu.Tests.UnUi")]
    public void The_actions_of_those_pages_do_not_run_either(string file, string route, string type) =>
        Assert.DoesNotContain("HUSH", App(file)(route, type, "act"));

    [Fact]
    public void One_that_is_yaml_but_no_page_is_no_different() =>
        Assert.DoesNotContain("HUSH", App(null, "", ("lay.yaml", "layout: {type: NoSuchThing, id: own, eyesOnly: {roles: [boss]}}\n"))("/p-layout", "", ""));

    [Fact]
    public void An_entry_of_the_catalogue_with_nothing_to_run_still_says_who_may_run_its_id() =>
        Assert.Equal("403", App(null, "", ("actions.yaml", "type: Actions\nactions:\n  - {id: act, access: {roles: [boss]}, steps: []}\n"))(
            "/p-act", "Mateu.Tests.UnPage", "act"));

    [Fact]
    public void The_answer_names_the_file_only_in_development_mode()
    {
        var ask = App("lay.yaml");
        Assert.DoesNotContain("lay.yaml", ask("/p-layout", "", ""));
        Environment.SetEnvironmentVariable("MATEU_DEV", "true");
        try { Assert.Contains("lay.yaml, line ", ask("/p-layout", "", "")); }
        finally { Environment.SetEnvironmentVariable("MATEU_DEV", null); }
    }

    [Theory]
    [InlineData("\"type\": Routes")]
    [InlineData("type : Routes")]
    [InlineData("type: !!str Routes")]
    [InlineData("{type: Routes, routes: [")]
    [InlineData("  type: Routes")]
    [InlineData("\ufefftype: Routes")]
    [InlineData("'type': 'UI'")]
    [InlineData("- one")]
    public void A_file_of_routes_is_one_however_its_type_is_written(string head) =>
        Assert.Equal("This page is not available.", App("more.yaml", "syntax", ("more.yaml", head))("/p-fine", "", ""));

    [Fact]
    public void A_file_known_by_its_name_not_to_be_one_of_routes_closes_nothing() =>
        Assert.NotEqual("This page is not available.", App("offline.yaml", "syntax", ("offline.yaml", "datasets:"))("/p-fine", "", ""));
}
