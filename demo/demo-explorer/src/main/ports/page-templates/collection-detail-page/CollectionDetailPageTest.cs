// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class CollectionDetailPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/collection-detail-page/artists");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "CollectionDetailPage")
            throw new System.InvalidOperationException("Expected CollectionDetailPage");
    }
}
