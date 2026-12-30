// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class RestActionsTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/rest-actions/notes");
        if (!page.Component.ToJsonString().Contains("saveNote"))
            throw new System.InvalidOperationException("Missing saveNote");
    }
}
