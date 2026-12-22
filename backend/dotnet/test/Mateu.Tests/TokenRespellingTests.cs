using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>A used step-up proof / a spent upload ticket is not accepted again in another Base64
/// spelling. Both are remembered by the token's TEXT; Base64 decodes several texts to the same
/// bytes ("=" padding, the unread bits of the last character), so a signature checked on its
/// DECODED bytes let each other spelling of a used proof run the confirmed action once more, and
/// gave each other spelling of a spent ticket a share of files of its own (Java's StepUpTokens /
/// UploadTickets compare the signature as text).</summary>
[Collection("ProcessWideState")]
public class TokenRespellingTests
{
    private const string Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

    /// <summary>Every other spelling of the token's signature that Base64 decodes to the same
    /// bytes: the last character of an unpadded 32-byte signature carries 4 bits, 2 are not read.</summary>
    private static List<string> Respellings(string token)
    {
        var head = token[..^1];
        var last = Alphabet.IndexOf(token[^1]);
        var spellings = new List<string>();
        for (var spare = 0; spare < 4; spare++)
        {
            var respelled = head + Alphabet[(last & ~3) | spare];
            if (respelled != token) spellings.Add(respelled);
            spellings.Add(respelled + "=");
        }
        return spellings;
    }

    [Fact]
    public void A_used_step_up_proof_is_not_accepted_again_in_another_spelling()
    {
        var binding = new StepUpTokens.Binding("caller", "view", "respelling-transfer", "payload");
        var proof = StepUpTokens.IssueProof(StepUpTokens.ReadChallenge(StepUpTokens.IssueChallenge("totp", 60, binding))!);
        Assert.All(Respellings(proof), respelled => Assert.Null(StepUpTokens.ReadProof(respelled)));
        Assert.NotNull(StepUpGate.Consume(proof, "totp", binding));
        Assert.Null(StepUpGate.Consume(proof, "totp", binding));
        Assert.All(Respellings(proof), respelled => Assert.Null(StepUpGate.Consume(respelled, "totp", binding)));
    }

    [Fact]
    public void An_upload_tickets_share_is_not_renewed_by_spelling_its_signature_another_way()
    {
        var uploads = new FileUploads([new InMemoryFileStorage()], "secret");
        var caller = FileUploads.CallerHash(null, null);
        var ticket = uploads.Issue("", "photo", 0, "", false, caller);
        Assert.NotNull(uploads.Verify(ticket, caller));
        Assert.All(Respellings(ticket), respelled => Assert.Null(uploads.Verify(respelled, caller)));
    }
}
