// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class ItemOverviewPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/item-overview-page/artwork");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "ItemOverviewPage")
            throw new System.InvalidOperationException("Expected ItemOverviewPage");
    }
}
