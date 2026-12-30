// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class PermissionsTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/permissions/yaml-payroll");
        if (!page.Component.ToJsonString().Contains("employeeName"))
            throw new System.InvalidOperationException("Missing employeeName");
    }
}
