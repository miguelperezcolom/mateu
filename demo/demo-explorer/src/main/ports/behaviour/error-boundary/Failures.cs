// Compare a business rule with an unexpected error.
using Mateu.Uidl;

[UI("error-boundary"), Title("When things go wrong")]
public class Failures
{
    [Button] public Message ARuleOfTheBusiness() =>
        throw new UserFacingException("Credit limit reached", "This customer cannot order more until they pay.");

    [Button] public Message ABug() => throw new InvalidOperationException("Missing customer acme");
}
