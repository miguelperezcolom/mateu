// Set MATEU_SPECS_DIR to ../../conformance/matrix/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class GalleryTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/gallery/overview");
        if (!page.Component.ToJsonString().Contains("Overview"))
            throw new System.InvalidOperationException("Unexpected gallery page");
    }
}
