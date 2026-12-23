using System.Security.Cryptography;
using System.Text;
using Mateu.Core;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>What the caller may not read of a seal: it travels encrypted, and opens with its own seal only.</summary>
public class SealHidingTests
{
    private static readonly Dictionary<string, object?> Scope = new() { ["bookingId"] = "7", ["tenant"] = "HUSH-tenant" };
    private static readonly string Nobody = FileUploads.CallerHash(null, null);
    private static readonly string Ana = FileUploads.CallerHash("ana", new Identity());

    private static DateTimeOffset At(long seconds) => DateTimeOffset.FromUnixTimeSeconds(seconds);

    private static byte[] Decoded(string text)
    {
        var plain = text.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(plain + new string('=', (4 - plain.Length % 4) % 4));
    }

    private static string Encoded(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static string[] PartsOf(string seal) => Encoding.UTF8.GetString(Decoded(seal.Split('.')[0])).Split('|');

    private static string Signed(IEnumerable<string> parts)
    {
        var body = Encoded(Encoding.UTF8.GetBytes(string.Join("|", parts)));
        return body + "." + Encoded(HMACSHA256.HashData(Encoding.UTF8.GetBytes("s"), Encoding.ASCII.GetBytes("seal|" + body)));
    }

    private static string Hiding(FileUploads uploads, string island = "app.Notes", string origin = "BookingPage.notes",
        Dictionary<string, object?>? scope = null, string? caller = null, long now = 1000) =>
        uploads.IssueSeal(island, origin, scope ?? Scope, caller ?? Nobody, At(now), ["tenant"]);

    private static string? Said(FileUploads.Seal? seal, string name) => seal?.Scope.GetValueOrDefault(name)?.ToString();

    [Fact]
    public void A_seal_with_nothing_to_hide_is_the_one_it_was()
    {
        var uploads = new FileUploads([], "s");
        var parts = PartsOf(uploads.IssueSeal("app.Notes", "BookingPage.notes", new Dictionary<string, object?> { ["bookingId"] = "7" }, Nobody, At(1000), ["tenant"]));
        Assert.Equal((6, "s1"), (parts.Length, parts[0]));
        // one a page open since before the update carries
        var before = Signed(["s1", "app.Notes", "BookingPage.notes", Uri.EscapeDataString("{\"tenant\":\"x\"}"), Nobody, "2000"]);
        Assert.Equal("x", Said(uploads.OpenSeal(before, Nobody, At(1001)), "tenant"));
    }

    [Fact]
    public void Its_length_does_not_tell_the_value()
    {
        var uploads = new FileUploads([], "s");
        object?[] values = [true, false, null, 5, 50000, "", "GOLD", "SILVER", new string('x', 200)];
        var seals = values.Select(v => Hiding(uploads, scope: new() { ["bookingId"] = "7", ["tenant"] = v })).ToList();
        Assert.Single(seals.Select(s => s.Length).Distinct());
        Assert.Equal(values.Select(v => v?.ToString() ?? ""), seals.Select(s => Said(uploads.OpenSeal(s, Nobody, At(1001)), "tenant") ?? ""));
        // one that takes more than a block opens too
        var many = new string('ñ', 900);
        Assert.Equal(many, Said(uploads.OpenSeal(Hiding(uploads, scope: new() { ["tenant"] = many }), Nobody, At(1001)), "tenant"));
    }

    [Fact]
    public void What_the_caller_may_not_read_travels_encrypted()
    {
        var uploads = new FileUploads([], "s");
        var seal = Hiding(uploads);
        var parts = PartsOf(seal);
        Assert.Equal("s2", parts[0]);
        Assert.DoesNotContain("HUSH", string.Join("|", parts) + Encoding.Latin1.GetString(Decoded(parts[6])));
        Assert.NotEqual(parts[6], PartsOf(Hiding(uploads))[6]); // a nonce of its own
        var opened = uploads.OpenSeal(seal, Nobody, At(1001));
        Assert.Equal(("7", "HUSH-tenant"), (Said(opened, "bookingId"), Said(opened, "tenant")));
        // issued again with what it opened with, it still hides it
        var again = uploads.IssueSeal("app.Notes", "BookingPage.notes", opened!.Scope, Nobody, At(1000));
        Assert.DoesNotContain("HUSH", string.Join("|", PartsOf(again)));
        Assert.Equal("HUSH-tenant", Said(uploads.OpenSeal(again, Nobody, At(1001)), "tenant"));
    }

    [Fact]
    public void An_encrypted_value_opens_with_its_own_seal_only()
    {
        var uploads = new FileUploads([], "s");
        var taken = PartsOf(Hiding(uploads));
        Assert.NotNull(uploads.OpenSeal(Signed(taken), Nobody, At(1001)));
        foreach (var (other, reader) in new[]
                 {
                     (Hiding(uploads, island: "app.Calls"), Nobody),
                     (Hiding(uploads, origin: "OtherPage.notes"), Nobody),
                     (Hiding(uploads, scope: new(Scope) { ["bookingId"] = "8" }), Nobody),
                     (Hiding(uploads, caller: Ana), Ana),
                     (Hiding(uploads, now: 1005), Nobody),
                 })
        {
            Assert.NotNull(uploads.OpenSeal(other, reader, At(1006)));
            Assert.Null(uploads.OpenSeal(Signed([.. PartsOf(other)[..6], taken[6]]), reader, At(1006)));
        }
        Assert.Null(uploads.OpenSeal(Signed([.. taken[..6], (taken[6][0] == 'x' ? 'y' : 'x') + taken[6][1..]]), Nobody, At(1001)));
        Assert.Null(uploads.OpenSeal(Signed([.. taken[..6], ""]), Nobody, At(1001)));
    }

    [Fact]
    public void Only_who_holds_the_secret_opens_it()
    {
        Assert.NotNull(new FileUploads([], "shared").OpenSeal(Hiding(new FileUploads([], "shared")), Nobody, At(1001)));
        Assert.Null(new FileUploads([], "other").OpenSeal(Hiding(new FileUploads([], "shared")), Nobody, At(1001)));
        // none configured: one per process, as for the tickets
        var one = new FileUploads([]);
        Assert.NotNull(one.OpenSeal(Hiding(one), Nobody, At(1001)));
        Assert.Null(new FileUploads([], "other").OpenSeal(Hiding(one), Nobody, At(1001)));
    }
}
