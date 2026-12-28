// Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class AddressTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/explorer/behaviour/partials/order");
        if (!page.Component.ToJsonString().Contains("Postcode"))
            throw new System.InvalidOperationException("Partial did not expand");
    }
}
