using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class ExportRow { public string Id { get; set; } = ""; }

[UI("export-not-offered-crud")]
public class ExportPlainRows : Crud<ExportRow>
{
    public override IEnumerable<ExportRow> Fetch(string? search) => Enumerable.Range(0, 30).Select(i => new ExportRow { Id = "r" + i });
    public override void Save(ExportRow entity) { }
    public override void Delete(string id) { }
}

[UI("export-offered-crud")]
public class ExportCsvRows : Crud<ExportRow>
{
    public override bool CsvExportable => true;
    public override IEnumerable<ExportRow> Fetch(string? search) => Enumerable.Range(0, 30).Select(i => new ExportRow { Id = "r" + i });
    public override void Save(ExportRow entity) { }
    public override void Delete(string id) { }
}

[UI("export-not-offered-listing")]
public class ExportPlainListing : IListing<ExportRow>
{
    public ListingData<ExportRow> Search(SearchRequest request) =>
        ListingData.From(Enumerable.Range(0, 30).Select(i => new ExportRow { Id = "r" + i }).ToList());
}

/// <summary>An export runs only on a listing that offers it (CsvExportable &amp; co). The button is
/// only drawn when it does; a request naming the action anyway is refused like any action the page
/// does not offer (403) — in Java it used to run, handing the whole filtered set of ANY listing to
/// whoever asked (ExportActionRunner). This port was not affected; the tests pin it.</summary>
public class ExportNotOfferedTests
{
    private static UIIncrementDto Run(Type type, string route, string action) =>
        new SyncHandler(new MateuRegistry(typeof(ExportPlainRows).Assembly)).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, ActionId = action, ServerSideType = type.FullName!,
            ComponentState = new(), Parameters = new(),
        });

    [Theory]
    [InlineData(typeof(ExportPlainRows), "/export-not-offered-crud", "export-csv")]
    [InlineData(typeof(ExportPlainRows), "/export-not-offered-crud", "export-excel")]
    [InlineData(typeof(ExportPlainRows), "/export-not-offered-crud", "export-pdf")]
    [InlineData(typeof(ExportPlainListing), "/export-not-offered-listing", "export-csv")]
    [InlineData(typeof(ExportPlainListing), "/export-not-offered-listing", "export-excel")]
    [InlineData(typeof(ExportPlainListing), "/export-not-offered-listing", "export-pdf")]
    [InlineData(typeof(ExportCsvRows), "/export-offered-crud", "export-excel")]
    [InlineData(typeof(ExportCsvRows), "/export-offered-crud", "export-pdf")]
    public void An_export_the_listing_does_not_offer_is_refused(Type type, string route, string action) =>
        Assert.Throws<MateuForbiddenException>(() => Run(type, route, action));

    [Fact]
    public void The_format_offered_runs() =>
        Assert.Equal(["DownloadFile"], Run(typeof(ExportCsvRows), "/export-offered-crud", "export-csv").Commands.Select(c => c.Type));
}
