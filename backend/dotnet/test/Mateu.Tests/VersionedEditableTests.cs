using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class CapTicket
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    [Hidden, Version] public int Version { get; set; }
}

/// <summary>The version is the guard of two people editing the same record; the save moves it forward.</summary>
[UI("/editable-tickets")]
public class EditableTickets : IListing<CapTicket>, IEditable<CapTicket, string>
{
    public static readonly Dictionary<string, CapTicket> Tickets = new();

    public ListingData<CapTicket> Search(SearchRequest request) => ListingData.From(Tickets.Values.ToList());

    public CapTicket Edit(string id) => Copy(Tickets[id]);

    public string Save(CapTicket edited)
    {
        Tickets[edited.Id] = new() { Id = edited.Id, Title = edited.Title, Version = edited.Version + 1 };
        return edited.Id;
    }

    private static CapTicket Copy(CapTicket t) => new() { Id = t.Id, Title = t.Title, Version = t.Version };
}

[Collection(ProcessWideStateCollection.Name)]
public class VersionedEditableTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static object? El(object value) => JsonSerializer.SerializeToElement(value, Json);

    private static string Save(Dictionary<string, object?> state, Dictionary<string, object?>? parameters = null) =>
        Run("save", state, parameters);

    private static string Run(string action, Dictionary<string, object?> state, Dictionary<string, object?>? parameters = null) =>
        JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(EditableTickets).Assembly)).Handle(new RunActionRqDto
        {
            Route = "/editable-tickets",
            ConsumedRoute = "/editable-tickets",
            ServerSideType = typeof(EditableTickets).FullName,
            ActionId = action,
            InitiatorComponentId = "cap_app",
            ComponentState = state,
            Parameters = parameters ?? new(),
        }), Json);

    private static Dictionary<string, object?> Form(string title, object? version)
    {
        var state = new Dictionary<string, object?> { ["id"] = El("t1"), ["title"] = El(title) };
        if (version is not null) state["version"] = El(version);
        return state;
    }

    private static void Stored(int version)
    {
        EditableTickets.Tickets.Clear();
        EditableTickets.Tickets["t1"] = new() { Id = "t1", Title = "Leak", Version = version };
    }

    private static (string, int) Now => (EditableTickets.Tickets["t1"].Title, EditableTickets.Tickets["t1"].Version);

    [Fact]
    public void Two_people_editing_the_same_record_do_not_overwrite_each_other()
    {
        Stored(1);
        Save(Form("Leak in 204", 1));
        Assert.Equal(("Leak in 204", 2), Now);

        // the second one opened it before that save: told, and nothing is written
        var told = Save(Form("Broken tap", 1));
        Assert.Contains("changed while you were editing", told);
        Assert.Contains("cancel-edit", told);
        Assert.Equal(("Leak in 204", 2), Now);

        // overwriting on purpose goes on from the stored version, not from the old one
        Save(Form("Broken tap", 1), new() { ["_forceOverwrite"] = El(true) });
        Assert.Equal(("Broken tap", 3), Now);
    }

    [Fact]
    public void The_dialogs_buttons_close_it_and_Reload_shows_the_stored_record()
    {
        Stored(2);
        var press = new Dictionary<string, object?> { ["_conflictDialog"] = El(true) };
        var reloaded = Run("cancel-edit", Form("Broken tap", 1), press);
        Assert.Contains("CloseModal", reloaded);
        Assert.Contains("Leak", reloaded);
        Assert.Contains("CloseModal", Run("save", Form("Broken tap", 1), new(press) { ["_forceOverwrite"] = El(true) }));
    }

    [Fact]
    public void A_version_ahead_of_the_stored_one_or_missing_is_saved_from_the_stored_one()
    {
        Stored(4);
        Save(Form("a", "999"));
        Assert.Equal(("a", 5), Now);
        Save(Form("b", null));
        Assert.Equal(("b", 6), Now);
    }
}
