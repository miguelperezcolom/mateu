using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;
using Required = System.ComponentModel.DataAnnotations.RequiredAttribute;

namespace Mateu.Tests;

[UI("scoped-customer")]
public class ScopedCustomer
{
    public string? Name { get; set; }
    public string? TaxId { get; set; }
    [Required] public string? Email { get; set; }
    public string? LoyaltyNumber { get; set; }
    [ReadOnly] public string? Code { get; set; } = "C-1";
    public string? Discount { get; set; } = "0";
    [Hidden] public string? InternalNote { get; set; }

    [Button] public Message Save() => new($"saved {Discount}/{LoyaltyNumber ?? "null"}");
}

/// <summary>A view whose own client rule drives TaxId's requiredness: the override must win.</summary>
[UI("scoped-ruled")]
[Rule("true", "SetDataValue", "taxId", "required", "state.company === true")]
public class ScopedRuled
{
    public bool Company { get; set; }
    public string? TaxId { get; set; }
}

public class ScopedNote
{
    public string Id { get; set; } = "";
    public string? Text { get; set; }
    public string? Price { get; set; }
}

[UI("scoped-notes"), Title("Notes")]
public class ScopedNotes : Crud<ScopedNote>
{
    internal static readonly Dictionary<string, ScopedNote> Stored = new();

    public override IEnumerable<ScopedNote> Fetch(string? search) => Stored.Values.ToList();

    public override void Save(ScopedNote entity) =>
        Stored[entity.Id] = new ScopedNote { Id = entity.Id, Text = entity.Text, Price = entity.Price };
}

/// <summary>Field rules by scope (Java's FieldRulesByScopeSyncTest): an IFieldOverrideStore holds
/// required / visible / read-only overrides per scope, the app's IFieldRuleScopes says the request's
/// chain (here from the <c>region</c> and <c>site</c> app contexts), and the most specific scope
/// wins — on render, in the client validations and rules, in the server's own check and in what the
/// client may write.</summary>
public class FieldRulesByScopeTests
{
    private static readonly InMemoryFieldOverrideStore Store = new InMemoryFieldOverrideStore()
        .ReadOnly(FieldRuleScopes.Global, "ScopedCustomer", "discount", true)
        .Visible("region:NORTH", "ScopedCustomer", "loyaltyNumber", false)
        .Required("region:NORTH", "ScopedCustomer", "email", false)
        .Required("site:BCN", "ScopedCustomer", "taxId", true)
        .Visible("site:BCN", "ScopedCustomer", "loyaltyNumber", true)
        .ReadOnly("site:BCN", "ScopedCustomer", "code", false)
        .Visible("site:BCN", "ScopedCustomer", "internalNote", true)
        .Required("site:BCN", "ScopedRuled", "taxId", true)
        .ReadOnly(FieldRuleScopes.Global, "ScopedNote", "price", true)
        .Required("site:BCN", "ScopedNote", "text", true)
        .Visible("site:LIS", "ScopedCustomer", "email", false)
        .Visible("region:SOUTH", "ScopedNote", "text", false);

    // takes its contexts as a parameter: a parameterless one would be found by every registry that
    // scans this assembly
    private sealed class AppContextScopes(params string[] contexts) : IFieldRuleScopes
    {
        public IReadOnlyList<string>? ScopeChain(IReadOnlyDictionary<string, object?> appState, string? user) =>
            FieldRuleScopes.FromAppContext(appState, user, contexts);
    }

    private static SyncHandler Handler(bool withScopes = true, Func<Identity?>? identity = null) =>
        new(new MateuRegistry(typeof(ScopedCustomer).Assembly), identity: identity)
        {
            FieldOverrideStores = [Store],
            FieldRuleScopes = withScopes ? [new AppContextScopes("region", "site")] : [],
        };

    private static Dictionary<string, object?> Ctx(params (string Key, string Value)[] entries) =>
        entries.ToDictionary(e => e.Key, e => (object?)JsonSerializer.SerializeToElement(e.Value));

    private static JsonNode Run(Type type, string route, Dictionary<string, object?> appState, string actionId = "",
        Dictionary<string, object?>? state = null, SyncHandler? handler = null) =>
        JsonNode.Parse(JsonSerializer.Serialize((handler ?? Handler()).Handle(new RunActionRqDto
        {
            Route = route,
            ServerSideType = type.FullName,
            ActionId = actionId,
            InitiatorComponentId = "app",
            AppState = appState,
            Parameters = new(),
            ComponentState = (state ?? new()).ToDictionary(e => e.Key, e => (object?)JsonSerializer.SerializeToElement(e.Value)),
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;

    private static JsonObject Component(JsonNode increment) => increment["fragments"]![0]!["component"]!.AsObject();

    private static Dictionary<string, JsonObject> Fields(JsonNode increment)
    {
        var fields = new Dictionary<string, JsonObject>();
        void Walk(JsonNode? node)
        {
            switch (node)
            {
                case JsonObject obj:
                    if (obj["type"]?.GetValueKind() == JsonValueKind.String && (string?)obj["type"] == "FormField"
                        && (string?)obj["fieldId"] is { } id)
                        fields[id] = obj;
                    foreach (var (_, child) in obj) Walk(child);
                    break;
                case JsonArray array:
                    foreach (var child in array) Walk(child);
                    break;
            }
        }
        Walk(Component(increment));
        return fields;
    }

    private static bool Flag(JsonObject field, string name) =>
        field[name] is JsonValue v && v.GetValueKind() == JsonValueKind.True;

    private static List<string> ValidatedFields(JsonNode increment) =>
        (Component(increment)["validations"] as JsonArray ?? []).Select(v => (string)v!["fieldId"]!).ToList();

    private static Dictionary<string, object?> Customer() => new()
    {
        ["name"] = "Ada", ["email"] = "ada@example.com", ["taxId"] = "", ["loyaltyNumber"] = "L-9", ["discount"] = "99",
    };

    private static string Message(JsonNode increment) => (string)increment["messages"]!.AsArray().Single()!["text"]!;

    [Fact]
    public void The_global_scope_applies_with_no_context()
    {
        var increment = Run(typeof(ScopedCustomer), "scoped-customer", new());
        var fields = Fields(increment);

        Assert.True(Flag(fields["discount"], "readOnly"));
        Assert.False(Flag(fields["taxId"], "required"));
        Assert.True(Flag(fields["email"], "required"));
        Assert.Contains("loyaltyNumber", fields.Keys);
        Assert.True(Flag(fields["code"], "readOnly"));
        Assert.Equal(["email"], ValidatedFields(increment));
        // the unconditional [Hidden] keeps hiding InternalNote (its client rule)
        Assert.Contains(Component(increment)["rules"]!.AsArray(),
            r => (string?)r!["fieldName"] == "internalNote" && (string?)r["fieldAttribute"] == "hidden");
    }

    [Fact]
    public void A_region_hides_a_field_and_relaxes_a_required_one()
    {
        var increment = Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("region", "NORTH")));
        var fields = Fields(increment);

        Assert.DoesNotContain("loyaltyNumber", fields.Keys);
        Assert.False(Flag(fields["email"], "required"));
        Assert.DoesNotContain("email", ValidatedFields(increment));
        // inherited from global
        Assert.True(Flag(fields["discount"], "readOnly"));
    }

    [Fact]
    public void The_most_specific_scope_wins()
    {
        var increment = Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("region", "NORTH"), ("site", "BCN")));
        var fields = Fields(increment);

        // the site shows what the region hides, and requires taxId
        Assert.Contains("loyaltyNumber", fields.Keys);
        Assert.True(Flag(fields["taxId"], "required"));
        Assert.Contains("taxId", ValidatedFields(increment));
        Assert.DoesNotContain("email", ValidatedFields(increment));
        // the site lifts [ReadOnly] and [Hidden] (no hidden rule left for InternalNote)
        Assert.False(Flag(fields["code"], "readOnly"));
        Assert.Contains("internalNote", fields.Keys);
        Assert.DoesNotContain(Component(increment)["rules"] as JsonArray ?? [],
            r => (string?)r!["fieldName"] == "internalNote");
        // still inherited: the region's email relaxation and the global read-only discount
        Assert.False(Flag(fields["email"], "required"));
        Assert.True(Flag(fields["discount"], "readOnly"));
    }

    [Fact]
    public void The_server_enforces_a_required_override()
    {
        var refused = Assert.Throws<UserFacingException>(() =>
            Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("site", "BCN")), "save", Customer()));
        Assert.Equal("There are validation errors", refused.Title);
        Assert.Contains("• Tax id: Cannot be empty", refused.Message);

        // elsewhere taxId is optional
        Assert.StartsWith("saved", Message(Run(typeof(ScopedCustomer), "scoped-customer", new(), "save", Customer())));
    }

    [Fact]
    public void The_server_honours_a_relaxed_required_field()
    {
        var state = Customer();
        state["email"] = "";
        var refused = Assert.Throws<UserFacingException>(() =>
            Run(typeof(ScopedCustomer), "scoped-customer", new(), "save", state));
        Assert.Contains("Email: Cannot be empty", refused.Message);
        Assert.StartsWith("saved",
            Message(Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("region", "NORTH")), "save", state)));
    }

    [Fact]
    public void The_client_cannot_write_a_read_only_or_hidden_field()
    {
        // discount is read-only everywhere, loyaltyNumber hidden in NORTH: the posted values are dropped
        Assert.Equal("saved 0/null",
            Message(Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("region", "NORTH")), "save", Customer())));
        // in BCN loyaltyNumber is shown again: it is an input, so it is written
        var state = Customer();
        state["taxId"] = "B123";
        Assert.Equal("saved 0/L-9",
            Message(Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("region", "NORTH"), ("site", "BCN")), "save", state)));
    }

    [Fact]
    public void A_field_hidden_by_an_override_carries_no_constraint()
    {
        // Email is [Required]; in LIS it is hidden: no input to fix it, so neither the client nor
        // the server asks for it
        var increment = Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("site", "LIS")));
        Assert.DoesNotContain("email", Fields(increment).Keys);
        Assert.DoesNotContain("email", ValidatedFields(increment));
        var state = Customer();
        state["email"] = "";
        Assert.StartsWith("saved", Message(Run(typeof(ScopedCustomer), "scoped-customer", Ctx(("site", "LIS")), "save", state)));
    }

    [Fact]
    public void A_crud_field_hidden_by_an_override_is_not_asked_for()
    {
        ScopedNotes.Stored["n2"] = new ScopedNote { Id = "n2", Text = "kept", Price = "5" };
        // BCN requires Text, the region SOUTH hides it (inherited): an edit posting it empty is not
        // refused, and the stored text is kept
        var saved = Run(typeof(ScopedNotes), "/scoped-notes/n2/edit", Ctx(("region", "SOUTH"), ("site", "BCN")), "save",
            new() { ["id"] = "n2", ["text"] = "", ["price"] = "5" });
        Assert.DoesNotContain("Please fill", saved.ToJsonString());
        Assert.Equal("kept", ScopedNotes.Stored["n2"].Text);
    }

    [Fact]
    public void An_override_pins_itself_over_a_competing_client_rule()
    {
        var global = Component(Run(typeof(ScopedRuled), "scoped-ruled", new()))["rules"]!.AsArray();
        Assert.Single(global);

        var bcn = Component(Run(typeof(ScopedRuled), "scoped-ruled", Ctx(("site", "BCN"))))["rules"]!.AsArray();
        Assert.Equal(2, bcn.Count);
        Assert.Equal("taxId", (string?)bcn[1]!["fieldName"]);
        Assert.Equal("required", (string?)bcn[1]!["fieldAttribute"]);
        Assert.Equal("true", (string?)bcn[1]!["expression"]);
        Assert.Equal("SetDataValue", (string?)bcn[1]!["action"]);
    }

    [Fact]
    public void Without_scopes_the_chain_is_global_plus_the_caller()
    {
        var store = new InMemoryFieldOverrideStore().Required("user:ann", "ScopedCustomer", "taxId", true);
        var handler = new SyncHandler(new MateuRegistry(typeof(ScopedCustomer).Assembly),
            identity: () => new Identity { Name = "ann" }) { FieldOverrideStores = [store] };
        Assert.True(Flag(Fields(Run(typeof(ScopedCustomer), "scoped-customer", new(), handler: handler))["taxId"], "required"));

        var anonymous = new SyncHandler(new MateuRegistry(typeof(ScopedCustomer).Assembly)) { FieldOverrideStores = [store] };
        Assert.False(Flag(Fields(Run(typeof(ScopedCustomer), "scoped-customer", new(), handler: anonymous))["taxId"], "required"));
    }

    [Fact]
    public void A_crud_save_keeps_the_stored_value_of_a_read_only_field_and_enforces_a_required_one()
    {
        ScopedNotes.Stored["n1"] = new ScopedNote { Id = "n1", Text = "hello", Price = "10" };
        var edit = new Dictionary<string, object?> { ["id"] = "n1", ["text"] = "bye", ["price"] = "1" };
        Run(typeof(ScopedNotes), "/scoped-notes/n1/edit", new(), "save", edit);
        Assert.Equal("bye", ScopedNotes.Stored["n1"].Text);
        Assert.Equal("10", ScopedNotes.Stored["n1"].Price);

        // in BCN the text is required: an empty one is refused and nothing is stored
        var empty = new Dictionary<string, object?> { ["id"] = "n1", ["text"] = "", ["price"] = "10" };
        var refused = Run(typeof(ScopedNotes), "/scoped-notes/n1/edit", Ctx(("site", "BCN")), "save", empty);
        Assert.Contains("Text", refused.ToJsonString());
        Assert.Equal("bye", ScopedNotes.Stored["n1"].Text);
    }

    [Fact]
    public void Each_attribute_is_inherited_on_its_own()
    {
        IFieldOverrideStore store = new FixedStore(
            new("global", "f", true, false, null),
            new("site:A", "f", null, true, null),
            new("user:ann", "f", false, null, true),
            new("site:OTHER", "f", null, null, false));
        var resolved = FieldRuleOverrides.Resolve([store], "V", ["global", "site:A"])["f"];
        Assert.True(resolved.Required);
        Assert.True(resolved.Visible);
        Assert.Equal("site:A", resolved.VisibleScope);
        Assert.Null(resolved.ReadOnly);

        var forAnn = FieldRuleOverrides.Resolve([store], "V", ["global", "site:A", "user:ann"])["f"];
        Assert.False(forAnn.Required);
        Assert.True(forAnn.ReadOnly);
        Assert.Equal("user:ann", forAnn.RequiredScope);
    }

    [Fact]
    public void From_app_context_builds_the_usual_chain()
    {
        var appState = new Dictionary<string, object?> { ["region"] = "NORTH", ["site"] = "", ["other"] = "x" };
        Assert.Equal(["global", "region:NORTH", "user:ann"],
            FieldRuleScopes.FromAppContext(appState, "ann", "region", "site"));
        Assert.Equal(["global"], FieldRuleScopes.FromAppContext(null, null));
    }

    [Fact]
    public void The_in_memory_store_clears_an_entry_when_every_attribute_is_null()
    {
        var store = new InMemoryFieldOverrideStore().Required("global", "V", "f", true).Visible("global", "V", "f", false);
        Assert.Equal(new FieldOverride("global", "f", true, false, null), store.Overrides("V", ["global"]).Single());
        store.Required("global", "V", "f", null).Visible("global", "V", "f", null);
        Assert.Empty(store.Overrides("V", ["global"]));
        store.ReadOnly("site:A", "V", "f", true);
        Assert.Empty(store.Overrides("V", ["global"]));
        Assert.Single(store.Overrides("V", ["global", "site:A"]));
        Assert.Empty(store.ClearAll().Overrides("V", ["global", "site:A"]));
    }

    private sealed class FixedStore(params FieldOverride[] entries) : IFieldOverrideStore
    {
        public IReadOnlyList<FieldOverride> Overrides(string viewId, IReadOnlyList<string> scopeChain) => entries;
    }
}
