using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[Toc(false), PageWidth(PageWidthStyle.FullWidth)]
public class TocTicket
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
}

[UI("toc-tickets"), Title("Tickets")]
public class TocTicketsCrud : Crud<TocTicket>
{
    public override IEnumerable<TocTicket> Fetch(string? search) => [new() { Id = "1", Title = "Printer on fire" }];
    public override void Save(TocTicket entity) { }
}

/// <summary>A crud's record page opened from a row (view / edit / new) carries what its record
/// class declares about the frame: [Toc(false)] turns the section index off and [PageWidth] names
/// the width — mirrors Java's RecordPageTocSyncTest (3.0.22).</summary>
public class RecordPageTocTests
{
    private static string Render(string route) => JsonSerializer.Serialize(
        new SyncHandler(new MateuRegistry(typeof(TocTicketsCrud).Assembly))
            .Handle(new RunActionRqDto { Route = route, ServerSideType = typeof(TocTicketsCrud).FullName }));

    [Theory]
    [InlineData("/toc-tickets/1")]
    [InlineData("/toc-tickets/1/edit")]
    [InlineData("/toc-tickets/new")]
    public void The_record_page_keeps_the_declared_toc_and_width(string route)
    {
        var json = Render(route);
        Assert.Contains("\"Toc\":false", json);
        Assert.Contains("\"PageWidth\":\"fullWidth\"", json);
    }
}
