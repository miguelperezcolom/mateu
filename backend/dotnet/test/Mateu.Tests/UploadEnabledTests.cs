using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class ImportItem { public string Id { get; set; } = ""; }

public static class Imported { public static readonly List<string?> Files = []; }

[UI("/imports/crud")]
public class ImportingCrud : Crud<ImportItem>, IUploadEnabled
{
    public override IEnumerable<ImportItem> Fetch(string? search) => [];
    public object? ProcessUpload(string? fileId)
    {
        Imported.Files.Add(fileId);
        return Message.Success("imported " + fileId);
    }
}

[UI("/imports/listing")]
public class ImportingListing : IListing<ImportItem>, IUploadEnabled
{
    public ListingData<ImportItem> Search(SearchRequest request) => ListingData<ImportItem>.From([]);
    public object? ProcessUpload(string? fileId)
    {
        Imported.Files.Add(fileId);
        return null;
    }
}

[UI("/imports/form")]
public class ImportingForm : IUploadEnabled
{
    public string Name { get; set; } = "";
    public object? ProcessUpload(string? fileId)
    {
        Imported.Files.Add(fileId);
        return null;
    }
}

[UI("/imports/guarded")]
public class GuardedImport : IListing<ImportItem>, IUploadEnabled
{
    public ListingData<ImportItem> Search(SearchRequest request) => ListingData<ImportItem>.From([]);

    [EyesOnly(Roles = ["admin"])]
    public object? ProcessUpload(string? fileId)
    {
        Imported.Files.Add(fileId);
        return null;
    }
}

[UI("/imports/none")]
public class NoImport : IListing<ImportItem>
{
    public ListingData<ImportItem> Search(SearchRequest request) => ListingData<ImportItem>.From([]);
}

/// <summary>IUploadEnabled: a listing's Import button and its process-import action.</summary>
[Collection("imports")]
public class UploadEnabledTests
{
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(UploadEnabledTests).Assembly));

    public UploadEnabledTests() => Imported.Files.Clear();

    private static string Run(Type type, string action = "", string? fileId = null)
    {
        var route = "/" + ((UIAttribute)type.GetCustomAttributes(typeof(UIAttribute), false)[0]).Route.Trim('/');
        return JsonSerializer.Serialize(Handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, ServerSideType = type.FullName, ActionId = action,
            Parameters = fileId is null ? [] : new() { ["fileId"] = fileId },
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    [Theory]
    [InlineData(typeof(ImportingCrud))]
    [InlineData(typeof(ImportingListing))]
    public void The_listing_offers_import_and_runs_it(Type type)
    {
        var page = Run(type);
        Assert.Contains("\"label\":\"Import\"", page);
        Assert.Contains("\"process-import\"", page);
        Run(type, "process-import", "f-1");
        Assert.Equal(["f-1"], Imported.Files);
    }

    [Fact]
    public void What_the_upload_answers_reaches_the_user() =>
        Assert.Contains("imported f-2", Run(typeof(ImportingCrud), "process-import", "f-2"));

    [Fact]
    public void A_view_that_is_no_listing_runs_it_too()
    {
        Run(typeof(ImportingForm), "process-import", "f-3");
        Assert.Equal(["f-3"], Imported.Files);
    }

    [Fact]
    public void It_is_refused_where_the_upload_is_not_for_the_caller()
    {
        Assert.DoesNotContain("\"label\":\"Import\"", Run(typeof(GuardedImport)));
        Assert.Throws<MateuForbiddenException>(() => Run(typeof(GuardedImport), "process-import", "f-4"));
        Assert.Empty(Imported.Files);
    }

    [Fact]
    public void A_listing_that_is_not_upload_enabled_has_no_import()
    {
        Assert.DoesNotContain("\"label\":\"Import\"", Run(typeof(NoImport)));
        Assert.Throws<MateuForbiddenException>(() => Run(typeof(NoImport), "process-import", "f-5"));
    }
}
