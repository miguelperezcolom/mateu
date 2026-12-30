using Mateu.AspNetCore;
using Mateu.Core;
using Mateu.Uidl;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

[UI("meta-ui")]
[Meta("noindex", Name = "robots")]
[Meta("60", HttpEquiv = "refresh")]
[Meta("a\"<b>&", Name = "quoted")]
public class MetaUi;

/// <summary>[Meta] (Java's @Meta) and the documents port: IDocumentRenderer and PageSetup.</summary>
[Collection("DevMode")]
public class MetaAndDocumentRendererTests
{
    private const string Page = "<html><head><title>AQUIELTITULODELAPAGINA</title></head><body></body></html>";

    private const string Expected = "<meta name=\"robots\" content=\"noindex\"><meta http-equiv=\"refresh\" content=\"60\">"
        + "<meta name=\"quoted\" content=\"a&quot;&lt;b&gt;&amp;\">";

    [Fact]
    public void The_metas_go_at_the_end_of_the_head_in_their_order()
    {
        Assert.Contains(Expected + "</head>", UiPage.WithMetas(Page, typeof(MetaUi)));
        Assert.Equal(Page, UiPage.WithMetas(Page, typeof(MetaAndDocumentRendererTests)));
        Assert.Equal(Page, UiPage.WithMetas(Page, null));
    }

    [Fact]
    public async Task The_served_page_carries_them()
    {
        var renderer = Directory.CreateTempSubdirectory();
        File.WriteAllText(Path.Combine(renderer.FullName, "_index.html"), Page);
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Environment.EnvironmentName = "Production";
        builder.Services.AddMateu(_ => { }, typeof(MetaUi).Assembly);
        await using var web = builder.Build();
        web.MapMateu("meta-ui", renderer.FullName);
        await web.StartAsync();
        try
        {
            var address = web.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
            using var http = new HttpClient { BaseAddress = new Uri(address) };
            http.DefaultRequestHeaders.Add("Accept", "text/html");
            Assert.Contains("<meta name=\"robots\" content=\"noindex\">", await http.GetStringAsync("/meta-ui"));
        }
        finally
        {
            await web.StopAsync();
            renderer.Delete(true);
        }
    }

    [Fact]
    public void Page_setup_has_java_s_defaults()
    {
        var a4 = PageSetup.A4();
        Assert.Equal((PaperSize.A4, false, 18f, null, null, "||{page} / {pages}"), (a4.Paper, a4.Landscape, a4.MarginMm, a4.Title, a4.Header, a4.Footer));
        Assert.Equal(PaperSize.Letter, PageSetup.Letter().Paper);
        Assert.Equal((595.28f, 841.89f), (PaperSize.A4.WidthPt(), PaperSize.A4.HeightPt()));
        Assert.Equal((612f, 792f), (PaperSize.Letter.WidthPt(), PaperSize.Letter.HeightPt()));
        Assert.Equal(18f, new PageSetup { MarginMm = 0 }.MarginMm);
        Assert.Equal(18f, (a4 with { MarginMm = -1 }).MarginMm);
        Assert.Null(new PageSetup().Footer);
    }

    private sealed class Fake : IDocumentRenderer
    {
        public byte[] Render(string html, PageSetup setup) => System.Text.Encoding.UTF8.GetBytes($"{setup.Paper}:{html}");
    }

    [Fact]
    public void A_renderer_is_the_application_s()
    {
        IDocumentRenderer renderer = new Fake();
        Assert.Equal("application/pdf", renderer.MediaType);
        Assert.Equal("A4:x", System.Text.Encoding.UTF8.GetString(renderer.Render("x")));
    }
}
