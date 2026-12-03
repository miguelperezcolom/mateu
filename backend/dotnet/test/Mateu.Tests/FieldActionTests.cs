using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// ── Stubs ─────────────────────────────────────────────────────────────────────────────────────

[UI("field-actions-unit"), Title("Field actions")]
public class FieldActionsUnitForm
{
    [FieldAction(nameof(Translate), Icon = "vaadin:globe")]
    public string Title { get; set; } = "Hola";

    // a non-public method may run: it takes the event
    [FieldAction(nameof(Count))]
    public int Amount { get; set; } = 3;

    // a non-public method without the event is no action
    [FieldAction(nameof(Hidden))]
    public string Other { get; set; } = "";

    [FieldAction(nameof(Translate)), EyesOnly(Roles = ["admin"])]
    public string Secret { get; set; } = "";

    public Supplier Supplier { get; set; } = new();

    public Message Translate(FieldActionEvent e) =>
        new($"{e.FieldId}|{e.Value}|{e.Language ?? "-"}|{e.Origin.Trigger}");

    private Message Count(FieldActionEvent e) => new($"{(e.Value is long n ? n + 1 : -1)}");

    private void Hidden() { }

    // never named by a [FieldAction]: a crafted id cannot reach it
    public Message Crafted() => new("crafted");
}

public class Supplier
{
    [FieldAction(nameof(LookUp), Label = "Look up")]
    public string Street { get; set; } = "";

    public Message LookUp(FieldActionEvent e) => new($"street {e.Value}");
}

/// <summary>[FieldAction]: a field's own buttons (Java's FieldActionSyncTest).</summary>
public class FieldActionTests
{
    private static SyncHandler Handler() => new(new MateuRegistry(typeof(FieldActionsUnitForm).Assembly));

    private static JsonNode Load() => JsonNode.Parse(JsonSerializer.Serialize(
        Handler().Handle(new RunActionRqDto { ServerSideType = typeof(FieldActionsUnitForm).FullName }),
        new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;

    private static UIIncrementDto Run(string actionId, Dictionary<string, object?> parameters, ActionOriginDto? origin = null) =>
        Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(FieldActionsUnitForm).FullName,
            Route = "field-actions-unit",
            ActionId = actionId,
            Parameters = parameters,
            Origin = origin,
        });

    private static IEnumerable<JsonObject> Descendants(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject o:
                yield return o;
                foreach (var (_, v) in o)
                    foreach (var x in Descendants(v)) yield return x;
                break;
            case JsonArray a:
                foreach (var v in a)
                    foreach (var x in Descendants(v)) yield return x;
                break;
        }
    }

    private static JsonObject Field(JsonNode root, string id) =>
        Descendants(root).First(o => o["type"]?.GetValue<string>() == "FormField" && o["fieldId"]?.GetValue<string>() == id);

    private static Dictionary<string, object?> Sent(object? value, string field = "title", string? language = null)
    {
        var json = JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["_fieldId"] = field, ["_value"] = value, ["_language"] = language,
        });
        return JsonSerializer.Deserialize<Dictionary<string, object?>>(json)!;
    }

    [Fact]
    public void The_field_carries_its_buttons_and_the_view_advertises_them()
    {
        var root = Load();
        var title = Field(root, "title")["fieldActions"]!.AsArray();
        Assert.Single(title);
        Assert.Equal("fieldaction-title-translate", title[0]!["actionId"]!.GetValue<string>());
        // no label: the method's name, humanized
        Assert.Equal("Translate", title[0]!["label"]!.GetValue<string>());
        Assert.Equal("vaadin:globe", title[0]!["icon"]!.GetValue<string>());
        var nested = Field(root, "supplier-street")["fieldActions"]!.AsArray();
        Assert.Equal("nested-form-action-supplier-fieldaction-street-lookUp", nested[0]!["actionId"]!.GetValue<string>());
        Assert.Equal("Look up", nested[0]!["label"]!.GetValue<string>());
        Assert.Null(nested[0]!["icon"]);

        var advertised = Descendants(root).Where(o => o["actions"] is JsonArray)
            .SelectMany(o => o["actions"]!.AsArray()).Select(a => a!["id"]!.GetValue<string>()).ToList();
        Assert.Contains("fieldaction-title-translate", advertised);
        Assert.Contains("fieldaction-amount-count", advertised);
        Assert.Contains("nested-form-action-supplier-fieldaction-street-lookUp", advertised);
    }

    [Fact]
    public void A_field_without_actions_has_no_field_actions_on_the_wire()
    {
        var plain = new FormFieldMetadataDto("x", "string", "X");
        Assert.DoesNotContain("fieldActions", JsonSerializer.Serialize(plain, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
    }

    [Fact]
    public void The_method_is_told_the_field_its_value_the_language_and_the_origin()
    {
        var answer = Run("fieldaction-title-translate", Sent("Bonjour", language: "fr"),
            new ActionOriginDto("shortcut", "translate", "title"));
        Assert.Equal("title|Bonjour|fr|shortcut", Assert.Single(answer.Messages).Text);
    }

    [Fact]
    public void Without_an_origin_the_trigger_is_unknown_and_without_a_language_it_is_null()
    {
        var answer = Run("fieldaction-title-translate", Sent("Hola"));
        Assert.Equal("title|Hola|-|unknown", Assert.Single(answer.Messages).Text);
    }

    [Fact]
    public void A_non_public_method_taking_the_event_runs_with_the_value_as_sent()
    {
        var answer = Run("fieldaction-amount-count", Sent(41, "amount"));
        Assert.Equal("42", Assert.Single(answer.Messages).Text);
    }

    [Fact]
    public void A_nested_forms_field_action_runs_on_the_nested_object()
    {
        var answer = Run("nested-form-action-supplier-fieldaction-street-lookUp", Sent("Main St", "street"));
        Assert.Equal("street Main St", Assert.Single(answer.Messages).Text);
    }

    [Theory]
    // a method no [FieldAction] names
    [InlineData("fieldaction-title-crafted")]
    // a field that declares none
    [InlineData("fieldaction-supplier-translate")]
    // a non-public method without the event
    [InlineData("fieldaction-other-hidden")]
    // a field the caller does not see
    [InlineData("fieldaction-secret-translate")]
    public void A_crafted_or_hidden_field_action_is_refused(string actionId)
    {
        Assert.ThrowsAny<MateuForbiddenException>(() => Run(actionId, Sent("x")));
    }
}
