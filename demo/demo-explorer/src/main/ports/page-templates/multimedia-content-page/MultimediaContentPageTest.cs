// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class MultimediaContentPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/multimedia-content-page/gallery");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "MultimediaContentPage")
            throw new System.InvalidOperationException("Expected MultimediaContentPage");
    }
}
