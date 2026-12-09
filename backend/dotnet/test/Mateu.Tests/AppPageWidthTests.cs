using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>[App(PageWidth = …)] (Java's @App(pageWidth)), the code shell's PageWidth and the YAML
/// shell's <c>pageWidth:</c> → AppMetadataDto.PageWidth, the wire name every page that declares no
/// width takes before the renderer infers one (3.0.22).</summary>
public class AppPageWidthTests
{
    private static SyncHandler Handler() => new(new MateuRegistry(typeof(AppPageWidthTests).Assembly));

    private static AppMetadataDto AppOf(UIIncrementDto increment) =>
        Assert.IsType<AppMetadataDto>(Assert.IsType<ClientSideComponentDto>(increment.Fragments![0].Component).Metadata);

    [Fact]
    public void The_app_attribute_names_the_default_and_auto_names_none()
    {
        Assert.Equal("fullWidth", AppOf(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(PageWidthWideApp).FullName })).PageWidth);
        Assert.Null(AppOf(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(PageWidthPlainApp).FullName })).PageWidth);
    }

    [Fact]
    public void A_code_shell_decides_its_own_page_width()
    {
        Assert.Equal("edgeToEdge", AppOf(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(PageWidthCodeShellApp).FullName })).PageWidth);
    }

    [Fact]
    public void A_yaml_shell_takes_the_enum_or_the_wire_name()
    {
        foreach (var (written, expected) in new[] { ("FULL_WIDTH", "fullWidth"), ("fixed", "fixed"), ("AUTO", (string?)null) })
        {
            var dir = Path.Combine(Path.GetTempPath(), "mateu-pagewidth-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            try
            {
                File.WriteAllText(Path.Combine(dir, "routes.yaml"), """
                    type: Routes
                    routes:
                      - route: ""
                        layout: shell.yaml
                    """);
                File.WriteAllText(Path.Combine(dir, "shell.yaml"), $"""
                    type: AppShell
                    title: Records
                    pageWidth: {written}
                    menu:
                      - {"{"}type: RouteLink, label: Home, route: home{"}"}
                    """);
                var handler = new SyncHandler(new MateuRegistry(typeof(Mateu.Uidl.Form).Assembly), specsDir: dir);
                var app = AppOf(handler.Handle(new RunActionRqDto { Route = "/", ConsumedRoute = "_empty", ActionId = "" }));
                Assert.Equal(expected, app.PageWidth);
            }
            finally
            {
                Directory.Delete(dir, recursive: true);
            }
        }
    }
}

[UI("pagewidth-tests/wide"), App("Wide", PageWidth = PageWidthStyle.FullWidth)]
public class PageWidthWideApp
{
    [MenuItem("Overview")] public void Overview() { }
}

[UI("pagewidth-tests/plain"), App("Plain")]
public class PageWidthPlainApp
{
    [MenuItem("Overview")] public void Overview() { }
}

[UI("pagewidth-tests/code"), App("Code", PageWidth = PageWidthStyle.Fixed)]
public class PageWidthCodeShellApp : IAppSupplier
{
    public AppShell GetApp() => new("Code", [new MenuItemDto("Overview", "/overview", "")])
    {
        PageWidth = PageWidthStyle.EdgeToEdge,
    };
}
