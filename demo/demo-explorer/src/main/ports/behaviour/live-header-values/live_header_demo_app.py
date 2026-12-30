# Display the business date and arrivals in the front desk header.
from datetime import date, timedelta
from mateu_ui.dtos import UICommand
from mateu_ui.uidl import HeaderValue, HeaderValuesSupplier, LiveHeaderValues, Message, app, button, menu_item, ui


@ui("front-desk")
class FrontDesk:
    @button("Close the day")
    def close_the_day(self):
        current = LiveHeaderValues.current().get("businessDate", "2026-11-08")
        tomorrow = (date.fromisoformat(current) + timedelta(days=1)).isoformat()
        LiveHeaderValues.publish("businessDate", tomorrow)
        return Message.success("Day closed — the business date is now " + tomorrow)

    @button("One more arrival")
    def one_more_arrival(self):
        count = int(LiveHeaderValues.current().get("arrivals", "12")) + 1
        LiveHeaderValues.publish("arrivals", str(count))
        return Message("Arrival registered")

    @button("Only in this browser")
    def only_in_this_browser(self):
        return UICommand.update_header_value("arrivals", "?? (only this browser)")


@app("Live header values demo", live_updates=True)
class LiveHeaderDemoApp(HeaderValuesSupplier):
    @menu_item("Front desk")
    def desk(self) -> FrontDesk:
        return FrontDesk()

    def header_values(self):
        current = LiveHeaderValues.current()
        return [HeaderValue("businessDate", "Business date", current.get("businessDate", "2026-11-08")),
                HeaderValue("arrivals", "Arrivals", current.get("arrivals", "12"))]
