// Set MATEU_SPECS_DIR to src/main/ports/distributed/fragment-cache/specs/ui before opening the layout.
using Mateu.AspNetCore.Testing;

public static class FragmentCacheTest
{
    public static void Check()
    {
        using var app = MateuTest.Start();
        var page = app.Open("/page");
        if (!page.Component.ToJsonString().Contains("/mf-cached-shared"))
            throw new System.InvalidOperationException("Missing /mf-cached-shared");
    }
}
