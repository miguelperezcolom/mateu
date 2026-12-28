// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class I18NTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/i18n/page");
        if (!page.Component.ToJsonString().Contains("A page written in YAML"))
            throw new System.InvalidOperationException("Missing A page written in YAML");
    }
}
