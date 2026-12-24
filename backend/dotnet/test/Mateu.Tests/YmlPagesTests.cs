using Mateu.Core;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Mateu.Tests;

/// <summary>A page is read from a <c>.yaml</c> file: one that ends in <c>.yml</c> is said in the log.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class YmlPagesTests
{
    [Fact]
    public void A_page_file_that_ends_in_yml_is_said()
    {
        var dir = Directory.CreateTempSubdirectory("yml-").FullName;
        try
        {
            const string page = "layout: {type: Text, text: hi, eyesOnly: {roles: [boss]}}\n";
            Directory.CreateDirectory(Path.Combine(dir, "partials"));
            foreach (var name in new[] { "ignored.yml", "read.yaml", "named.yml" }) File.WriteAllText(Path.Combine(dir, name), page);
            File.WriteAllText(Path.Combine(dir, "partials/part.yml"), "- {type: Text, text: hi}\n");
            File.WriteAllText(Path.Combine(dir, "more.yml"), "type: Routes\nroutes:\n  - {route: n, layout: named.yml}\n");
            Assert.Equal(["ignored.yml"], YamlAccess.IgnoredPages(dir));
        }
        finally { Directory.Delete(dir, true); }
    }

    private sealed class Warnings : ILoggerFactory, ILogger
    {
        public readonly List<string> Said = [];
        public ILogger CreateLogger(string categoryName) => this;
        public void AddProvider(ILoggerProvider provider) { }
        public void Dispose() { }
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? e, Func<TState, Exception?, string> text)
        {
            if (level == LogLevel.Warning) Said.Add(text(state, e));
        }
    }

    /// <summary>Each is said by its name, and a file that cannot be read keeps none of the others from being said.</summary>
    [Fact]
    public void What_the_log_says_of_the_files_does_not_stop_at_one_that_cannot_be_read()
    {
        var dir = Directory.CreateTempSubdirectory("yml-").FullName;
        var log = new Warnings();
        MateuLogging.UseLoggerFactory(log);
        try
        {
            File.WriteAllText(Path.Combine(dir, "a-broken.yml"), "layout: [unclosed {\n  : {");
            File.WriteAllText(Path.Combine(dir, "page.yml"), "layout: {type: Text, text: hi}\n");
            File.WriteAllText(Path.Combine(dir, "routes.yaml"), "- {route: r, layout: page.yaml, readOnlyUnless: {roles: [boss]}}\n");
            YamlAccess.NoteIgnoredPages(dir);
            var ignored = Assert.Single(log.Said, m => m.Contains("is not read"));
            Assert.StartsWith("page.yml is not read", ignored);
            Assert.EndsWith("Rename it to page.yaml", ignored);
            log.Said.Clear();
            YamlAccess.NoteClosingLocks(dir);
            Assert.StartsWith("routes.yaml: 'readOnlyUnless' on a route", Assert.Single(log.Said, m => m.Contains("on a route")));
        }
        finally
        {
            MateuLogging.UseLoggerFactory(null);
            Directory.Delete(dir, true);
        }
    }
}
