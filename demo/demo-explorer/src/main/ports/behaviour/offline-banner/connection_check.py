# Ping the server again after reconnecting.
from mateu_ui.uidl import Message, button, title, ui


@ui("offline-banner")
@title("Talk to the server")
class ConnectionCheck:
    @button()
    def ping(self):
        from datetime import datetime, timezone
        return Message("The server answered at " + datetime.now(timezone.utc).strftime("%H:%M:%S"))
