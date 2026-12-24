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

[UI("/un-shown")]
public class UnShown
{
    [Button] public Message Act() => new("ACTED");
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
            File.WriteAllText(path, name == file && how == "syntax" ? text + "\n  : [unclosed {\n" : text);
            if (name == file && how == "locked" && !OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.None);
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

    private const string NotAvailable = "This page is not available.";

    private static JsonElement Table(string of)
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(root.FullName, "conformance", "client", "unreadable-files.json"))) root = root.Parent!;
        return JsonDocument.Parse(File.ReadAllText(Path.Combine(root.FullName, "conformance", "client", "unreadable-files.json"))).RootElement.GetProperty(of);
    }

    public static TheoryData<string, string> Kinds()
    {
        var data = new TheoryData<string, string>();
        foreach (var one in Table("files").EnumerateArray())
            data.Add(one.GetProperty("text").GetString()!, string.Join(" ", one.GetProperty("refused").EnumerateArray().Select(r => r.GetString())));
        return data;
    }

    /// <summary>What it closes is what its kind may have been closing, however the kind is written; a file that
    /// is something else closes nothing but itself.</summary>
    [Theory]
    [MemberData(nameof(Kinds))]
    public void It_closes_what_depends_on_its_kind_and_only_that(string text, string refused)
    {
        const string uses = "layout: {type: VerticalLayout, content: [{type: ComponentRef, ref: bit}]}\n";
        const string components = "type: Components\ncomponents:\n  - {id: bit, name: bit, component: {type: VerticalLayout, content: [{type: Button, label: Act, actionId: act}, {type: FormField, id: pick, dataType: string, optionsSource: {ref: src}}]}}\n";
        var ask = App("more.yaml", "syntax", ("more.yaml", text), ("uses-component.yaml", uses), ("components.yaml", components));
        string[] asked = [.. Pages, "/uses-component"];
        var closed = asked.Where(p => ask(p, "", "") == NotAvailable);
        Assert.Equal(refused == "all" ? asked : refused.Split(' ', StringSplitOptions.RemoveEmptyEntries), closed);
    }

    public static TheoryData<string, bool> Views()
    {
        var data = new TheoryData<string, bool>();
        foreach (var one in Table("views").EnumerateArray()) data.Add(one.GetProperty("text").GetString()!, one.GetProperty("binds").GetBoolean());
        return data;
    }

    /// <summary>The view it names is not served at another route either, and one it does not name is.</summary>
    [Theory]
    [MemberData(nameof(Views))]
    public void The_view_it_names_waits_for_it_however_it_is_named(string text, bool binds)
    {
        var name = typeof(UnShown).FullName!;
        var answer = App("shown.yaml", "syntax", ("shown.yaml", text.Replace("{VIEW}", name) + "\nlayout: {"))("/un-shown", name, "act");
        if (binds) Assert.Equal(NotAvailable, answer);
        else Assert.Contains("ACTED", answer);
    }

    [Theory]
    [InlineData("{type: Select, id: pick, dataSource: src}", true)]
    [InlineData("{type: Select, id: pick, datasource: src}", true)]
    [InlineData("{type: Select, id: pick, SOURCE: src}", true)]
    [InlineData("{type: Notifications, id: pick, markRead: src}", true)]
    [InlineData("{type: Notifications, id: pick, MARKREAD: src}", true)]
    [InlineData("{type: Select, id: pick, source: [src]}", false)]
    [InlineData("{type: Text, id: pick, sourced: src}", false)]
    [InlineData("{type: Text, id: pick, sourceOf: src}", false)]
    [InlineData("{type: Text, id: pick, markReader: src}", false)]
    [InlineData("{type: Text, id: pick, text: source}", false)]
    [InlineData("{type: Text, id: pick, sou: src}", false)]
    public void A_page_that_names_a_source_waits_for_the_file_of_sources(string component, bool closed) =>
        Assert.Equal(closed, App("sources.yaml", "syntax", ("fine.yaml", $"layout: {component}\n"))("/p-fine", "", "") == NotAvailable);

    /// <summary>One the process may not open is no different, and nothing can be read of it.</summary>
    [Theory]
    [InlineData("lay.yaml", "/p-layout")]
    [InlineData("partials/bit.yaml", "/p-part")]
    [InlineData("actions.yaml", "/p-act")]
    [InlineData("sources.yaml", "/p-src")]
    [InlineData("routes.yaml", "")]
    public void One_the_process_may_not_read_is_no_different(string file, string page)
    {
        if (OperatingSystem.IsWindows() || Environment.IsPrivilegedProcess) return; // it may read every file
        var ask = App(file, "locked");
        Assert.Equal(page == "" ? Pages : [page], Pages.Where(p => ask(p, "", "") == NotAvailable));
        Assert.Contains(_log.Errors, m => m.Contains($"{file}: the process may not read it"));
        Assert.Null(UnreadableFiles.ViewModelIn(Path.Combine(_dir, file)));
    }
}
