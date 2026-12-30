// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class GuidedProcessPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/guided-process-page/loan-new");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "GuidedProcessPage")
            throw new System.InvalidOperationException("Expected GuidedProcessPage");
    }
}
