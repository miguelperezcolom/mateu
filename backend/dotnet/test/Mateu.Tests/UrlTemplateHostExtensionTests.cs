using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>Client state cannot extend the host of a configured origin in a proxied url. A
/// template may start with a configured base (<c>${secret.API}/people/${state.id}</c>); only that
/// placeholder counted as the origin. When the secret names a host and no path, a value right
/// after it is still inside the authority, and path encoding leaves '.', '-' and alphanumerics
/// alone: <c>${secret.API}${state.x}</c> with x=.evil.example made the SERVER call
/// https://api.example.com.evil.example (Java's TemplateInterpolator.authorityOpen).</summary>
public class UrlTemplateHostExtensionTests
{
    private static string? Secret(string key) => key switch
    {
        "HOST" => "https://api.example.com",
        "BASE" => "https://api.example.com/v1",
        _ => null,
    };

    private static string Url(string template, Dictionary<string, object?> state, Dictionary<string, object?>? route = null) =>
        UrlTemplate.Interpolate(template, expr => UrlTemplate.ValueOf(expr, state, route ?? [], Secret));

    [Fact]
    public void A_value_right_after_a_configured_host_is_refused()
    {
        Assert.Throws<ArgumentException>(() => Url("${secret.HOST}${state.x}", new() { ["x"] = ".evil.example" }));
        Assert.Throws<ArgumentException>(() => Url("${secret.HOST}:${state.port}", new() { ["port"] = "22" }));
        Assert.Throws<ArgumentException>(() => Url("${secret.HOST}.${route.tld}/x", [], new() { ["tld"] = "evil" }));
        Assert.Throws<ArgumentException>(() => Url("${secret.HOST}${encodeURIComponent(state.x)}", new() { ["x"] = ".evil.example" }));
    }

    [Fact]
    public void A_base_with_a_path_keeps_taking_a_value_and_a_path_or_query_after_the_host_is_fine()
    {
        Assert.Equal("https://api.example.com/v1-beta", Url("${secret.BASE}${state.x}", new() { ["x"] = "-beta" }));
        Assert.Equal("https://api.example.com/people/7", Url("${secret.HOST}/people/${state.id}", new() { ["id"] = 7 }));
        Assert.Equal("https://api.example.com?q=a%20b", Url("${secret.HOST}?q=${state.q}", new() { ["q"] = "a b" }));
    }
}
