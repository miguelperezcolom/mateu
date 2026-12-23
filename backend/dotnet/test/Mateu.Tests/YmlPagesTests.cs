using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>A page is read from a <c>.yaml</c> file: one that ends in <c>.yml</c> is said in the log.</summary>
public sealed class YmlPagesTests
{
    [Fact]
    public void A_page_file_that_ends_in_yml_is_said()
    {
        var dir = Directory.CreateTempSubdirectory("yml-").FullName;
        try
        {
            const string page = "layout: {type: Text, text: hi, eyesOnly: {roles: [boss]}}\n";
            Directory.CreateDirectory(Path.Combine(dir, "partials"));
            foreach (var name in new[] { "ignored.yml", "read.yaml", "named.yml" }) File.WriteAllText(Path.Combine(dir, name), page);
            File.WriteAllText(Path.Combine(dir, "partials/part.yml"), "- {type: Text, text: hi}\n");
            File.WriteAllText(Path.Combine(dir, "more.yml"), "type: Routes\nroutes:\n  - {route: n, layout: named.yml}\n");
            Assert.Equal(["ignored.yml"], YamlAccess.IgnoredPages(dir));
        }
        finally { Directory.Delete(dir, true); }
    }
}
