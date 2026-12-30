# Mount Inventory, Orders, Help Center and Reports in one menu.
from mateu_ui.uidl import app, AppVariant, remote_menu


@app("Federated console", variant=AppVariant.MENU_ON_TOP)
@remote_menu("Inventory", "http://localhost:8641/inventory", path="/inventory")
@remote_menu("Orders", "http://localhost:8642/orders", path="/orders")
@remote_menu("Help Center", "http://localhost:8643/manifest.json", path="/help")
@remote_menu("Reports", "http://localhost:8644", path="/reports")
class FederatedConsole:
    pass
