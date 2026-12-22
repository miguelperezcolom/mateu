using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Mateu.Core;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>RFC 6238 time-based one-time codes, the secrets and the enrolment URI (mirrors Java's
/// TotpTest).</summary>
public class StepUpTotpTests
{
    /// <summary>RFC 6238 Appendix B, SHA-1, key "12345678901234567890": time → 8-digit code.</summary>
    public static readonly TheoryData<long, string> Rfc6238Sha1 = new()
    {
        { 59L, "94287082" },
        { 1111111109L, "07081804" },
        { 1111111111L, "14050471" },
        { 1234567890L, "89005924" },
        { 2000000000L, "69279037" },
        { 20000000000L, "65353130" },
    };

    [Theory, MemberData(nameof(Rfc6238Sha1))]
    public void The_RFC_6238_test_vectors_give_their_codes(long time, string eight)
    {
        var base32 = Totp.Base32Encode(Encoding.ASCII.GetBytes("12345678901234567890"));
        Assert.Equal("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", base32);
        // a 6-digit code is the same truncation modulo 10^6: the vector's last six digits
        Assert.Equal(eight[2..], Totp.Code(base32, time));
        Assert.Equal(time / 30, Totp.MatchingStep(base32, eight[2..], time, 0));
    }

    [Fact]
    public void The_skew_window_accepts_neighbouring_steps_only()
    {
        var secret = Totp.NewSecret();
        const long now = 1_700_000_000L;
        var previous = Totp.Code(secret, now - 30);
        var twoBack = Totp.Code(secret, now - 60);
        Assert.Equal(now / 30 - 1, Totp.MatchingStep(secret, previous, now, 1));
        Assert.Equal(-1, Totp.MatchingStep(secret, previous, now, 0));
        Assert.Equal(-1, Totp.MatchingStep(secret, twoBack, now, 1));
        Assert.Equal(now / 30 - 2, Totp.MatchingStep(secret, twoBack, now, 2));
    }

    [Fact]
    public void Malformed_answers_match_nothing()
    {
        var secret = Totp.NewSecret();
        Assert.Equal(-1, Totp.MatchingStep(secret, "12345", 0, 1));
        Assert.Equal(-1, Totp.MatchingStep(secret, "abcdef", 0, 1));
        Assert.Equal(-1, Totp.MatchingStep(secret, null, 0, 1));
        Assert.Equal(-1, Totp.MatchingStep("not base32!", "123456", 0, 1));
    }

    [Fact]
    public void A_new_secret_is_160_bits_of_Base32()
    {
        var secret = Totp.NewSecret();
        Assert.Matches("^[A-Z2-7]{32}$", secret);
        Assert.Equal(20, Totp.Base32(secret).Length);
        Assert.NotEqual(secret, Totp.NewSecret());
    }

    [Fact]
    public void The_enrolment_URI_is_what_authenticator_apps_read() =>
        Assert.Equal(
            "otpauth://totp/Demo%20Bank:ana%40example.com?secret=JBSWY3DPEHPK3PXP"
            + "&issuer=Demo%20Bank&algorithm=SHA1&digits=6&period=30",
            Totp.OtpauthUri("Demo Bank", "ana@example.com", "JBSWY3DPEHPK3PXP"));
}

/// <summary>The enrolment QR code: the same symbols as the web lib's encoder and the Java port
/// (stepup/qr-golden.json, a copy of the Java core's test resource) — mirrors Java's QrCodeTest.</summary>
public class StepUpQrCodeTests
{
    [Fact]
    public void Every_symbol_matches_the_web_encoder()
    {
        using var golden = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "stepup", "qr-golden.json")));
        var cases = golden.RootElement.GetProperty("cases").EnumerateArray().ToList();
        Assert.NotEmpty(cases);
        foreach (var c in cases)
        {
            var qr = QrCode.Encode(c.GetProperty("text").GetString()!, Enum.Parse<QrCode.Ecc>(c.GetProperty("ecc").GetString()!));
            Assert.Equal(c.GetProperty("version").GetInt32(), qr.Version);
            var expected = c.GetProperty("rows").EnumerateArray().Select(r => r.GetString()!).ToList();
            Assert.Equal(expected, qr.Modules.Select(row => new string(row.Select(cell => cell ? '1' : '0').ToArray())).ToList());
        }
    }

    [Fact]
    public void The_SVG_draws_every_dark_module_inside_a_quiet_zone()
    {
        var qr = QrCode.Encode("otpauth://totp/Mateu:ana?secret=JBSWY3DPEHPK3PXP", QrCode.Ecc.M);
        var url = qr.ToSvgDataUrl(4);
        Assert.StartsWith("data:image/svg+xml;base64,", url);
        var svg = Encoding.UTF8.GetString(Convert.FromBase64String(url[(url.IndexOf(',') + 1)..]));
        var dim = qr.Size + 8;
        Assert.Contains($"viewBox=\"0 0 {dim} {dim}\"", svg);
        var dark = qr.Modules.Sum(row => row.Count(cell => cell));
        Assert.Equal(dark + 1, svg.Split("h1v1h-1z").Length);
        // the top-left finder pattern starts at the quiet zone's edge
        Assert.Contains("M4,4h1v1h-1z", svg);
    }

    [Fact]
    public void A_text_too_long_for_any_version_is_refused() =>
        Assert.Throws<ArgumentException>(() => QrCode.Encode(new string('x', 3000), QrCode.Ecc.H));
}

/// <summary>PINs are stored as PBKDF2 hashes in Java's format and compared in constant time (mirrors
/// Java's StepUpPinsTest).</summary>
public class StepUpPinsTests
{
    [Fact]
    public void A_pin_matches_its_hash_only()
    {
        var hash = IStepUpPins.Hash("4321", 1_000);
        Assert.StartsWith("pbkdf2-sha256$1000$", hash);
        Assert.DoesNotContain("4321", hash);
        Assert.True(IStepUpPins.Matches(hash, "4321"));
        Assert.False(IStepUpPins.Matches(hash, "4322"));
        Assert.NotEqual(hash, IStepUpPins.Hash("4321", 1_000));
    }

    [Fact]
    public void Malformed_hashes_match_nothing()
    {
        Assert.False(IStepUpPins.Matches(null, "4321"));
        Assert.False(IStepUpPins.Matches("4321", "4321"));
        Assert.False(IStepUpPins.Matches("pbkdf2-sha256$x$y$z", "4321"));
        Assert.False(IStepUpPins.Matches("md5$1$a$b", "4321"));
        Assert.False(IStepUpPins.Matches(IStepUpPins.Hash("1", 1_000), ""));
        Assert.Throws<ArgumentException>(() => IStepUpPins.Hash("", 1_000));
    }

    [Fact]
    public void The_unknown_user_hash_is_well_formed_and_matches_nothing()
    {
        Assert.Equal(4, IStepUpPins.UnknownUserHash().Split('$').Length);
        Assert.False(IStepUpPins.Matches(IStepUpPins.UnknownUserHash(), "0000"));
    }

    [Fact]
    public void The_format_is_Javas_a_known_PBKDF2_vector_matches()
    {
        // PBKDF2-HMAC-SHA256("password", "salt", 1, 32): the widely published vector — what Java's
        // PBKDF2WithHmacSHA256 derives too, so a hash written by either backend matches in the other
        var derived = Convert.FromHexString("120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b");
        var stored = "pbkdf2-sha256$1$" + Convert.ToBase64String(Encoding.UTF8.GetBytes("salt")).TrimEnd('=')
                     + "$" + Convert.ToBase64String(derived).TrimEnd('=');
        Assert.True(IStepUpPins.Matches(stored, "password"));
        // Java's decoder takes padded Base64 as well: so does this one
        Assert.True(IStepUpPins.Matches("pbkdf2-sha256$1$c2FsdA==$" + Convert.ToBase64String(derived), "password"));
    }
}

/// <summary>A repository of the app's own (not the demo one).</summary>
internal sealed class MapStepUpRepository : IStepUpSecretRepository
{
    public readonly Dictionary<string, string> Values = new();

    public string? Load(string key) => Values.GetValueOrDefault(key);

    public void Save(string key, string value) => Values[key] = value;

    public void Delete(string key) => Values.Remove(key);
}

/// <summary>Replaces the <c>mateu.step-up.*</c> settings for a test (process-wide: the classes using
/// it are in the ProcessWideState collection).</summary>
internal sealed class StepUpSettingsScope : IDisposable
{
    public readonly Dictionary<string, string> Values = new();

    public StepUpSettingsScope() => StepUpSettings.Source = key => Values.GetValueOrDefault(key);

    public void Dispose() => StepUpSettings.Source = SignInProviders.FromEnvironment;
}

/// <summary>TOTP secrets are encrypted at rest (Java's layout), bound to their user, and need a key
/// outside demos (mirrors Java's StepUpSecretVaultTest).</summary>
[Collection("ProcessWideState")]
public class StepUpSecretVaultTests
{
    [Fact]
    public void The_repository_never_sees_the_secret()
    {
        using var settings = new StepUpSettingsScope();
        settings.Values[StepUpSettings.SecretStoreKey] = "a long random key for the tests 0123456789";
        var repository = new MapStepUpRepository();
        var vault = new StepUpSecretVault(repository);
        var secret = vault.StartEnrolment("Ana");
        Assert.Equal(secret, vault.Pending("ana"));
        vault.Confirm("ana", secret);
        Assert.Equal(secret, vault.Confirmed(" ANA "));
        Assert.Null(vault.Pending("ana"));
        Assert.Equal(["totp:ana"], repository.Values.Keys);
        Assert.DoesNotContain(secret, repository.Values["totp:ana"]);
    }

    [Fact]
    public void The_stored_value_has_Javas_layout()
    {
        using var settings = new StepUpSettingsScope();
        settings.Values[StepUpSettings.SecretStoreKey] = "a long random key for the tests 0123456789";
        var repository = new MapStepUpRepository();
        new StepUpSecretVault(repository).Confirm("ana", "JBSWY3DPEHPK3PXP");
        // Base64 of 0x01 ‖ nonce(12) ‖ ciphertext ‖ tag(16), AAD = the repository key, key = SHA-256
        // of the setting: decrypted here by hand, as Java's Cipher("AES/GCM/NoPadding") reads it
        var bytes = Convert.FromBase64String(repository.Values["totp:ana"]);
        Assert.Equal(1, bytes[0]);
        Assert.Equal(1 + 12 + 16 + 16, bytes.Length);
        var plain = new byte[16];
        using var aes = new AesGcm(SHA256.HashData(Encoding.UTF8.GetBytes("a long random key for the tests 0123456789")), 16);
        aes.Decrypt(bytes.AsSpan(1, 12), bytes.AsSpan(13, 16), bytes.AsSpan(29, 16), plain, Encoding.UTF8.GetBytes("totp:ana"));
        Assert.Equal("JBSWY3DPEHPK3PXP", Encoding.UTF8.GetString(plain));
    }

    [Fact]
    public void A_value_copied_under_another_user_does_not_decrypt()
    {
        using var settings = new StepUpSettingsScope();
        settings.Values[StepUpSettings.SecretStoreKey] = "a long random key for the tests 0123456789";
        var repository = new MapStepUpRepository();
        var vault = new StepUpSecretVault(repository);
        vault.Confirm("ana", Totp.NewSecret());
        repository.Values["totp:mallory"] = repository.Values["totp:ana"];
        Assert.Null(vault.Confirmed("mallory"));
    }

    [Fact]
    public void Another_key_decrypts_nothing()
    {
        using var settings = new StepUpSettingsScope();
        settings.Values[StepUpSettings.SecretStoreKey] = "first key 0123456789 0123456789 012345";
        var repository = new MapStepUpRepository();
        new StepUpSecretVault(repository).Confirm("ana", Totp.NewSecret());
        settings.Values[StepUpSettings.SecretStoreKey] = "second key 0123456789 0123456789 01234";
        Assert.Null(new StepUpSecretVault(repository).Confirmed("ana"));
    }

    [Fact]
    public void An_app_repository_needs_a_key()
    {
        using var settings = new StepUpSettingsScope();
        var vault = new StepUpSecretVault(new MapStepUpRepository());
        Assert.False(vault.Usable);
        Assert.Throws<InvalidOperationException>(() => vault.StartEnrolment("ana"));
        // the demo repository works without one (a random key of the process)
        var demo = new StepUpSecretVault(new InMemoryStepUpSecretRepository());
        Assert.True(demo.Usable);
        demo.Confirm("ana", "JBSWY3DPEHPK3PXP");
        Assert.Equal("JBSWY3DPEHPK3PXP", demo.Confirmed("ana"));
    }

    [Fact]
    public void The_enrolment_record_never_prints_its_secret()
    {
        Assert.DoesNotContain("JBSW", new StepUpEnrolment("otpauth://totp/x?secret=JBSWY3DPEHPK3PXP", "JBSWY3DPEHPK3PXP").ToString());
        Assert.DoesNotContain("JBSW", new Mateu.Dtos.StepUpEnrolmentDto("otpauth://x", "JBSWY3DPEHPK3PXP", null).ToString());
        Assert.DoesNotContain("JBSW", new Mateu.Dtos.StepUpChallengeDto("c", "totp", "code", null, "go", 6,
            new Mateu.Dtos.StepUpEnrolmentDto("otpauth://x", "JBSWY3DPEHPK3PXP", null), null).ToString());
    }
}
