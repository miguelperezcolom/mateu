// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class DashboardLandingPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/dashboard-landing-page/dashboard");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "DashboardLandingPage")
            throw new System.InvalidOperationException("Expected DashboardLandingPage");
    }
}
