"""A used step-up proof / a spent upload ticket is not accepted again in another Base64 spelling.
Both are remembered by the token's TEXT; Base64 decodes several texts to the same bytes ("="
padding, the unread bits of the last character), so a signature checked on its DECODED bytes let
each other spelling of a used proof run the confirmed action once more (Java's StepUpTokens /
UploadTickets: the signature is compared as text, against the one spelling the server writes)."""

from mateu_ui.core import step_up
from mateu_ui.core.uploads import Uploads

ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def respellings(token: str) -> list[str]:
    """Every other spelling of the token's signature that Base64 decodes to the same bytes: the
    last character of an unpadded 32-byte signature carries 4 bits, 2 are not read."""
    head, last = token[:-1], ALPHABET.index(token[-1])
    out = []
    for spare in range(4):
        respelled = head + ALPHABET[(last & ~3) | spare]
        if respelled != token:
            out.append(respelled)
        out.append(respelled + "=")
    return out


def test_a_used_step_up_proof_is_not_accepted_again_in_another_spelling():
    step_up.reset()
    binding = step_up.Binding("caller", "view", "transfer", "payload")
    proof = step_up.issue_proof("totp", 60, binding)
    for respelled in respellings(proof):
        assert step_up.read_proof(respelled) is None, respelled
    assert step_up._consume(proof, "totp", binding)
    assert not step_up._consume(proof, "totp", binding)
    for respelled in respellings(proof):
        assert not step_up._consume(respelled, "totp", binding), respelled


def test_a_challenge_is_read_only_in_the_spelling_the_server_wrote():
    binding = step_up.Binding("caller", "view", "transfer", "payload")
    challenge = step_up.issue_challenge("totp", 60, binding)
    assert step_up.read_challenge(challenge) is not None
    for respelled in respellings(challenge):
        assert step_up.read_challenge(respelled) is None, respelled


def test_an_upload_tickets_share_is_not_renewed_by_spelling_its_signature_another_way():
    uploads = Uploads([], secret="secret")
    ticket = uploads.issue("", "photo", 0, "", False, None)
    assert uploads.verify(ticket, None) is not None
    for respelled in respellings(ticket):
        assert uploads.verify(respelled, None) is None, respelled
