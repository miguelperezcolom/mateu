# The first answer starts expanded.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Faq, FaqItem


@ui("visitor-questions")
class VisitorQuestions(ComponentTreeSupplier):
    def component(self):
        return Faq(
            items=(
                FaqItem(question="When do you open?", answer="At 10:00", open=True),
                FaqItem(question="Is entry free?", answer="On Sundays"),
            ),
        )
