// Set MATEU_SPECS_DIR to src/main/ports/distributed/remote-element-imports/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class RemoteElementImportsTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("/element"))
            throw new System.InvalidOperationException("Missing /element");
    }
}
