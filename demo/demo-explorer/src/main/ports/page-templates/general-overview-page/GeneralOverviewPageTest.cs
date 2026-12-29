// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class GeneralOverviewPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/general-overview-page/museum");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "GeneralOverviewPage")
            throw new System.InvalidOperationException("Expected GeneralOverviewPage");
    }
}
