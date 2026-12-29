// Set MATEU_SPECS_DIR to src/main/ports/distributed/remote-menu/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class RemoteMenuTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Exchange(new System.Text.Json.Nodes.JsonObject { ["route"] = "" });
        if (!page.ToJsonString().Contains("/inventory"))
            throw new System.InvalidOperationException("Missing /inventory");
    }
}
