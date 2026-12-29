# Add one or five euros to the running total.
from mateu_ui.uidl import ComponentTreeSupplier, action, ui
from mateu_ui.uidl.components import Button, HorizontalLayout, Text, VerticalLayout


@ui("fluent-handlers")
class TipJar(ComponentTreeSupplier):
    tips: int = 0

    def component(self):
        return VerticalLayout(content=(
            Text(text="Tips today: ${state.tips} €"),
            HorizontalLayout(spacing=True, content=(
                Button(label="+1 €", action_id="one"),
                Button(label="+5 €", action_id="five"),
            )),
        ))

    @action
    def one(self):
        self.tips += 1
        return self

    @action
    def five(self):
        self.tips += 5
        return self
