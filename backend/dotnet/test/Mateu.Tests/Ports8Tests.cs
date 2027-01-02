using System.ComponentModel.DataAnnotations;
using Mateu.Core;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>A message that names the wrong fields.</summary>
public class Ports8Tests
{
    [Fact]
    public void A_message_names_the_fields_that_are_wrong_in_order()
    {
        var one = Message.Invalid("email", "Already used");
        Assert.Equal((MessageVariant.Error, "Already used", 0), (one.Variant, one.Text, one.Duration));

        var two = one.WithFieldError("code", "Unknown code");
        Assert.Equal("Already used\nUnknown code", two.Text);
        Assert.Equal(["email", "code"], two.FieldErrors.Keys);
    }

    [Fact]
    public void A_text_of_ones_own_stays_above_the_fields()
    {
        Assert.Equal("The supplier refused it",
            Message.Error("The supplier refused it").WithFieldError("code", "Unknown").Text);
        Assert.Empty(Message.Error("no").FieldErrors);
    }

    [Fact]
    public void A_validation_exception_names_the_fields_it_refused()
    {
        var (message, _) = ErrorBoundary.Describe(new ValidationException(
            new ValidationResult("Already used", ["UserName", "Lines.UnitPrice"]), null, null), false);
        Assert.Equal(["lines.unitPrice", "userName"], message.FieldErrors!.Keys);
        Assert.Equal("Already used", message.FieldErrors["userName"]);

        var (bare, _) = ErrorBoundary.Describe(new ValidationException("Nope"), false);
        Assert.Null(bare.FieldErrors);
    }
}
