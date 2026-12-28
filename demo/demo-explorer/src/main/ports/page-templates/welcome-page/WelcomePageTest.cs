// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class WelcomePageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/welcome-page/welcome");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "WelcomePage")
            throw new System.InvalidOperationException("Expected WelcomePage");
    }
}
