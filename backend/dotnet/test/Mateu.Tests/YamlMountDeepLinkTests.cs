using System.Text.Json;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Xunit;

namespace Mateu.Tests;

/// <summary>A YAML-only <c>type: UI</c> mount at a base path (<c>basePath: gallery</c>) whose root
/// route is a <c>type: AppShell</c>: a DEEP LINK to one of its pages and the shell's menu navigation
/// answer the page.
/// <para>The shell load of /gallery/badge answers the AppShell aimed at <c>homeRoute: /badge</c> with
/// <c>homeConsumedRoute: /gallery</c>; the renderer then loads the content as told — route
/// <c>/badge</c> relative to the consumed <c>/gallery</c>. That content load answered "Route not found:
/// /badge": the mount's pages are registered under their base path (gallery/badge) and the consumed
/// route was not put back in front (Java resolves it: it serves the YAML UI at its own base url,
/// routes relative). The Python and TypeScript twins: test_yaml_mount_deep_link.py /
/// yamlMountDeepLink.test.ts.</para></summary>
public class YamlMountDeepLinkTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private static readonly string Specs = Path.Combine(AppContext.BaseDirectory, "specs", "gallery-mount");

    private static UIIncrementDto Sync(string route, string consumedRoute, string initiator) =>
        new SyncHandler(new MateuRegistry(typeof(Mateu.Uidl.Form).Assembly), specsDir: Specs)
            .Handle(new RunActionRqDto
            {
                ServerSideType = "", Route = route, ConsumedRoute = consumedRoute,
                InitiatorComponentId = initiator, ActionId = "",
            });

    private static UIIncrementDto ShellLoad(string route) => Sync(route, "_empty", "_ux");

    private static UIIncrementDto ContentLoad(string route, string consumedRoute) =>
        Sync(route, consumedRoute, "ux__gallery_");

    private static AppMetadataDto ShellOf(UIIncrementDto increment) =>
        Assert.IsType<AppMetadataDto>(Assert.IsType<ClientSideComponentDto>(increment.Fragments![0].Component).Metadata);

    private static void AssertNoError(UIIncrementDto increment) =>
        Assert.DoesNotContain(increment.Messages ?? [], m => JsonSerializer.Serialize(m, Json).Contains("\"error\""));

    [Fact]
    public void A_deep_link_the_shell_then_the_content_load_it_aims_at_answers_the_page()
    {
        var shell = ShellOf(ShellLoad("/gallery/badge"));
        Assert.Equal("/badge", shell.HomeRoute);
        Assert.Equal("/gallery", shell.HomeConsumedRoute);
        var content = ContentLoad(shell.HomeRoute, shell.HomeConsumedRoute);
        AssertNoError(content);
        Assert.NotEmpty(content.Fragments ?? []);
        var json = JsonSerializer.Serialize(content, Json);
        Assert.Contains("Active", json);
        Assert.DoesNotContain("Overview badge", json);
    }

    [Fact]
    public void The_shells_menu_navigation_answers_the_page()
    {
        var shell = ShellOf(ShellLoad("/gallery"));
        var badge = shell.Menu.SelectMany(m => m.Submenus.Prepend(m)).First(m => m.Label == "Badge");
        Assert.Equal("/gallery/badge", badge.Route);
        Assert.Equal("/gallery", badge.ConsumedRoute);
        var content = ContentLoad(badge.Route, badge.ConsumedRoute);
        AssertNoError(content);
        Assert.Contains("Active", JsonSerializer.Serialize(content, Json));
    }

    [Fact]
    public void A_direct_load_of_the_mount_opens_its_home()
    {
        var shell = ShellOf(ShellLoad("/gallery"));
        var content = ContentLoad(shell.HomeRoute, shell.HomeConsumedRoute);
        AssertNoError(content);
        Assert.Contains("Overview badge", JsonSerializer.Serialize(content, Json));
    }
}
