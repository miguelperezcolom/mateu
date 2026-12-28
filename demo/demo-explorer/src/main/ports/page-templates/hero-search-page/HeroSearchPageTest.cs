// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class HeroSearchPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/hero-search-page/search");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "HeroSearchPage")
            throw new System.InvalidOperationException("Expected HeroSearchPage");
    }
}
