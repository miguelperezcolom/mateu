// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class FieldTypeCatalogueTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/field-type-catalogue/page");
        if (!page.Component.ToJsonString().Contains("name@example.com"))
            throw new System.InvalidOperationException("Missing name@example.com");
    }
}
