// Set MATEU_SPECS_DIR to src/main/ports/distributed/ui-modules/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class UiModulesTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("/helpdesk"))
            throw new System.InvalidOperationException("Missing /helpdesk");
    }
}
