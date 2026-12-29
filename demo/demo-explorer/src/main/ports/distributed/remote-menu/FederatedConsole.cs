// Mount Inventory, Orders, Help Center and Reports in one menu.
using Mateu.Uidl;

[App("Federated console", Variant = "MENU_ON_TOP")]
[RemoteMenu("Inventory", "http://localhost:8641/inventory", Path = "/inventory")]
[RemoteMenu("Orders", "http://localhost:8642/orders", Path = "/orders")]
[RemoteMenu("Help Center", "http://localhost:8643/manifest.json", Path = "/help")]
[RemoteMenu("Reports", "http://localhost:8644", Path = "/reports")]
public class FederatedConsole { }
