using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>A flood of abandoned bff sign-ins does not lock everyone out. Starting a sign-in is a
/// plain GET anyone can send; the in-memory store keeps at most 10 000 in progress and, when full,
/// DROPPED the new one: after 10 000 logins nobody finished, every real sign-in came back
/// "expired" for the next ten minutes. The oldest now make room (Java's InMemoryBffSessionStore).</summary>
public class BffPendingFloodTests
{
    private static BffPendingLogin Login(int n) => new("sso", $"n{n}", "v", "https://app/cb", "/", 1_000);

    [Fact]
    public void When_the_store_is_full_the_oldest_sign_ins_in_progress_make_room_for_the_new_one()
    {
        var store = new InMemoryBffSessionStore(() => 1_000);
        for (var i = 0; i < 10_000; i++) store.SavePending($"flood-{i}", Login(i));
        store.SavePending("real", Login(-1));
        Assert.Equal("n-1", store.TakePending("real")?.Nonce);
        // the oldest went, the newest of the flood are still there: the store did not grow
        Assert.Null(store.TakePending("flood-0"));
        Assert.NotNull(store.TakePending("flood-9999"));
    }
}
