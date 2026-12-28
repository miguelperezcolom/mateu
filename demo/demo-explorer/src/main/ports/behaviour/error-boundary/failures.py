# Compare a business rule with an unexpected error.
from mateu_ui.uidl import UserFacingException, button, title, ui


@ui("error-boundary")
@title("When things go wrong")
class Failures:
    @button()
    def a_rule_of_the_business(self):
        raise UserFacingException("This customer cannot order more until they pay.", title="Credit limit reached")

    @button()
    def a_bug(self):
        raise RuntimeError("Missing customer acme")
