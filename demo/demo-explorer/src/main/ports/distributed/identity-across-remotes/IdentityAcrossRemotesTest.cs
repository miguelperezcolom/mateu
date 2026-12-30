// Set MATEU_SPECS_DIR to src/main/ports/distributed/identity-across-remotes/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class IdentityAcrossRemotesTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("/id-none"))
            throw new System.InvalidOperationException("Missing /id-none");
    }
}
