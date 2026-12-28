// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class AdvancedCreateEditPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/advanced-create-edit-page/artwork-new");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "AdvancedCreateEditPage")
            throw new System.InvalidOperationException("Expected AdvancedCreateEditPage");
    }
}
