// The role example of the sign-in guide (doc/src/content/docs/deploy/sign-in.mdx) for C#: a caller
// without the role neither opens the page nor runs its button, by its address or by its type.
using System.Text.RegularExpressions;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests.GuideRole;

[EyesOnly(Roles = ["admin"])]
[AttributeUsage(AttributeTargets.Class)]
public sealed class AdminPageAttribute : Attribute;

[UI("admin-panel")]
[AdminPage]
public class AdminPanel
{
    public string Note { get; set; } = "for administrators";

    [Button]
    public Message Purge() => new("Purged");
}

public class GuideRoleTests
{
    [Fact]
    public void The_example_is_the_guides()
    {
        var guide = File.ReadAllText(Path.Combine(Path.GetDirectoryName(ThisFile())!,
            "../../../../doc/src/content/docs/deploy/sign-in.mdx"));
        var from = guide.IndexOf('\n', guide.IndexOf("title=\"AdminPanel.cs\"", StringComparison.Ordinal));
        var example = guide[from..guide.IndexOf("```", from, StringComparison.Ordinal)];
        Assert.Contains(Squeezed(example), Squeezed(File.ReadAllText(ThisFile())));
    }

    [Theory]
    [InlineData(true, "")]
    [InlineData(true, "purge")]
    [InlineData(false, "")]
    [InlineData(false, "purge")]
    public void Only_an_administrator_opens_the_page_or_runs_its_button(bool byRoute, string action)
    {
        var request = byRoute
            ? new RunActionRqDto { Route = "admin-panel", ActionId = action }
            : new RunActionRqDto { ServerSideType = typeof(AdminPanel).FullName, ActionId = action };
        foreach (var identity in new[] { null, new Identity(Roles: ["clerk"]) })
            Assert.Throws<MateuForbiddenException>(() => Handler(identity).Handle(request));
        Assert.NotNull(Handler(new Identity(Roles: ["admin"])).Handle(request));
    }

    private static SyncHandler Handler(Identity? identity) =>
        new(new MateuRegistry(typeof(AdminPanel).Assembly), null, () => identity);

    private static string Squeezed(string text) => Regex.Replace(text, @"\s+", "");

    // not [CallerFilePath]: CI builds deterministically, so source paths come out as "/_/..."
    private static string ThisFile() => Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../GuideRoleTests.cs"));
}
