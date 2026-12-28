// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class ProxySecretsTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/proxy-secrets/vault");
        if (!page.Component.ToJsonString().Contains("Direct from the browser"))
            throw new System.InvalidOperationException("Missing Direct from the browser");
    }
}
