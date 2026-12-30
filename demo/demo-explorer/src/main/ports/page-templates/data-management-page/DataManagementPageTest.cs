// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class DataManagementPageTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/page-templates/data-management-page/loans");
        var template = page.Component["metadata"]?["template"]?["type"];
        if (template?.ToString() != "DataManagementPage")
            throw new System.InvalidOperationException("Expected DataManagementPage");
    }
}
