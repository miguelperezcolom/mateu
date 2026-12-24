using System.Collections.Concurrent;
using System.Text.Json;
using Mateu.Core;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Mateu.Tests;

/// <summary>The calls of <see cref="RestrictedValueNowhereTests"/> again, with what they log: a value the
/// caller may not read is not written there either, whether the call is answered, fails or is refused.
/// (An exception the host logs is among the answers those tests look into.)</summary>
[Collection(ProcessWideStateCollection.Name)]
public class RestrictedValueLogTests : IDisposable
{
    private readonly Capture _log = new();

    public RestrictedValueLogTests() => MateuLogging.UseLoggerFactory(_log);

    public void Dispose() => MateuLogging.UseLoggerFactory(null);

    [Fact]
    public void Nothing_logged_carries_them()
    {
        foreach (var route in RestrictedValueNowhereTests.Routes)
            foreach (var action in new[] { "", "again", "view", "edit", "new", "save", "fail:save", "search", "export-csv", "no-such-action" })
                RestrictedValueNowhereTests.Call(route, action, "clerk");
        foreach (var held in RestrictedValueNowhereTests.OfHeld().Where(h => (string)h[1] == "clerk"))
            new RestrictedValueNowhereTests().A_list_a_page_holds_is_still_about_what_the_page_said((string)held[0], "clerk", (string)held[2]);

        Assert.Contains(_log.Lines, line => line.Contains("no-such-action"));
        Assert.DoesNotContain(_log.Lines, line => RestrictedValueNowhereTests.RestrictedIn(line).Count > 0);
    }

    [Fact]
    public void Nor_when_the_seal_of_a_list_is_not_accepted()
    {
        foreach (var page in new[] { "/rv-holder", "/rv-built", "/rv-over" })
            foreach (var spoil in new Func<string, string>[] { s => s[..^4] + "AAAA", s => s[..(s.Length / 2)], s => "x" + s })
            {
                var answer = RestrictedValueNowhereTests.WithSpoiledSeal(page, spoil);
                Assert.StartsWith("refused", answer);
                Assert.Empty(RestrictedValueNowhereTests.RestrictedIn(answer));
            }
        Assert.DoesNotContain(_log.Lines, line => RestrictedValueNowhereTests.RestrictedIn(line).Count > 0);
    }

    private sealed class Capture : ILoggerFactory
    {
        public readonly ConcurrentQueue<string> Lines = new();
        public ILogger CreateLogger(string categoryName) => new Logger(this);
        public void AddProvider(ILoggerProvider provider) { }
        public void Dispose() { }

        private sealed class Logger(Capture owner) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull
            {
                owner.Lines.Enqueue(JsonSerializer.Serialize(state));
                return null;
            }

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
                Func<TState, Exception?, string> formatter) => owner.Lines.Enqueue(formatter(state, exception) + " " + exception);
        }
    }
}
