// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class HoursTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/components/partial/hours-page");
        if (!page.Component.ToJsonString().Contains("Thursday late opening"))
            throw new System.InvalidOperationException("Partial did not expand");
    }
}
