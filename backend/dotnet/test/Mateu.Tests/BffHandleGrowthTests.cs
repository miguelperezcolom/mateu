using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>A bff session refreshed without end is revoked, not remembered handle by handle
/// forever. Every refresh rotates the handle and the in-memory store keeps each retired one for the
/// session's life (presenting it is a reuse); nothing bounded how many: a signed-in client calling
/// POST refresh in a loop made the store hold one more entry per request. A session that has had
/// more than 10 000 handles is revoked WHOLE — never trimmed, which would let a stolen handle pass
/// for an unknown one (Java's InMemoryBffSessionStore.MAX_HANDLES_PER_SESSION).</summary>
public class BffHandleGrowthTests
{
    private static BffSession Session(int n, string family = "fam", string prefix = "h") =>
        new(family, "sso", $"{prefix}{n}", n > 0 ? $"{prefix}{n - 1}" : null, 0, "a", 10_000, "r", null, 0, 10_000);

    [Fact]
    public void A_session_that_has_had_more_than_10_000_handles_is_revoked_whole()
    {
        var store = new InMemoryBffSessionStore(() => 1_000);
        for (var n = 0; n < 10_000; n++) store.Save(Session(n));
        Assert.NotNull(store.ByHandle("h9999"));
        Assert.NotNull(store.ByHandle("h0")); // a retired handle is still told as this session's
        store.Save(Session(10_000));
        Assert.Equal(0, store.Count);
        Assert.All(new[] { "h0", "h5000", "h9999", "h10000" }, h => Assert.Null(store.ByHandle(h)));
        // the user signs in again
        store.Save(Session(0, "fam2", "x"));
        Assert.NotNull(store.ByHandle("x0"));
    }
}
