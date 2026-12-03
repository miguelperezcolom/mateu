using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("multilingual-unit"), Title("Multilingual")]
public class MultilingualUnitForm
{
    [Multilingual(Languages = ["es", "en", "de"])]
    [System.ComponentModel.DataAnnotations.Required]
    public Dictionary<string, string> Description { get; set; } = new();

    [Multilingual]
    public Dictionary<string, string> Slogan { get; set; } = new();

    [Multilingual(Languages = ["es", "en"], Translatable = false)]
    public Dictionary<string, string> LegalName { get; set; } = new();

    [Toolbar]
    public Message Save() => new("saved " + Description.GetValueOrDefault("es"));
}

public record MultilingualProduct(string Code, [property: Multilingual] Dictionary<string, string> Name);

[UI("multilingual-products-unit")]
public class MultilingualProducts : IListing<MultilingualProduct>
{
    public ListingData<MultilingualProduct> Search(SearchRequest request) => new(
    [
        new MultilingualProduct("p1", new() { ["es"] = "Mesa", ["en"] = "Table" }),
        new MultilingualProduct("p2", new() { ["de"] = "Stuhl" }),
    ]);
}

/// <summary>Puts the language in front of the text, refuses German and adds one nobody asked for.</summary>
internal sealed class PrefixTranslator : ITextTranslator
{
    public IReadOnlyDictionary<string, string> Translate(string text, string from, IReadOnlyList<string> to)
    {
        var answer = to.Where(l => l != "de").ToDictionary(l => l, l => l + ":" + text);
        answer["fr"] = "fr:" + text;
        return answer;
    }
}

/// <summary>[Multilingual]: one field holding a text per language (Java's MultilingualFieldSyncTest).</summary>
public class MultilingualTests
{
    private static SyncHandler Handler(bool translator = false, string? languages = null) =>
        new(new MateuRegistry(typeof(MultilingualUnitForm).Assembly))
        {
            Multilingual = new MultilingualSupport(translator ? [new PrefixTranslator()] : [], [], languages ?? "ca, es ,ca"),
        };

    private static JsonNode Json(object value) =>
        JsonNode.Parse(JsonSerializer.Serialize(value, new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        }))!;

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

    private static Dictionary<string, string> Attributes(JsonNode root, string id) =>
        Descendants(root).First(o => o["type"]?.GetValue<string>() == "FormField" && o["fieldId"]?.GetValue<string>() == id)
            ["attributes"]!.AsArray().ToDictionary(a => a!["key"]!.GetValue<string>(), a => a!["value"]!.GetValue<string>());

    private static JsonNode Load(SyncHandler handler) =>
        Json(handler.Handle(new RunActionRqDto { ServerSideType = typeof(MultilingualUnitForm).FullName }));

    private static Dictionary<string, object?> Wire(Dictionary<string, object?> values) =>
        JsonSerializer.Deserialize<Dictionary<string, object?>>(JsonSerializer.Serialize(values))!;

    private static UIIncrementDto Translate(SyncHandler handler, string field, string text, string from, object? targets) =>
        handler.Handle(new RunActionRqDto
        {
            ServerSideType = typeof(MultilingualUnitForm).FullName,
            Route = "multilingual-unit",
            ActionId = "translate-" + field,
            Parameters = Wire(new() { ["_text"] = text, ["_from"] = from, ["_targets"] = targets }),
        });

    private static string Translations(UIIncrementDto answer) =>
        Json(answer)["fragments"]![0]!["data"]!["_translations"]!.ToJsonString();

    [Fact]
    public void The_field_carries_its_languages_and_no_translation_without_a_translator()
    {
        var root = Load(Handler());
        var description = Descendants(root).First(o => o["fieldId"]?.GetValue<string>() == "description" && o["type"]?.GetValue<string>() == "FormField");
        Assert.Equal("multilingual", description["stereotype"]!.GetValue<string>());
        Assert.Equal("string", description["dataType"]!.GetValue<string>());
        Assert.Equal("es,en,de", Attributes(root, "description")["languages"]);
        Assert.False(Attributes(root, "description").ContainsKey("translateActionId"));
        // undeclared: the app's languages, trimmed and without repeats
        Assert.Equal("ca,es", Attributes(root, "slogan")["languages"]);
        Assert.Equal("false", Attributes(root, "legalName")["translatable"]);
        // nothing configured at all: English
        Assert.Equal("en", Attributes(Load(new SyncHandler(new MateuRegistry(typeof(MultilingualUnitForm).Assembly))), "slogan")["languages"]);
    }

    [Fact]
    public void With_a_translator_an_editable_field_offers_translation()
    {
        var root = Load(Handler(translator: true, languages: "es"));
        Assert.Equal("translate-description", Attributes(root, "description")["translateActionId"]);
        // a single language, or translatable = false: no translation
        Assert.False(Attributes(root, "slogan").ContainsKey("translateActionId"));
        Assert.False(Attributes(root, "legalName").ContainsKey("translateActionId"));
        var advertised = Descendants(root).Where(o => o["actions"] is JsonArray)
            .SelectMany(o => o["actions"]!.AsArray()).Select(a => a!["id"]!.GetValue<string>()).ToList();
        Assert.Contains("translate-description", advertised);
    }

    [Fact]
    public void Translating_answers_only_the_translations_of_the_fields_languages()
    {
        var handler = Handler(translator: true);
        Assert.Equal("{\"en\":\"en:Hola\"}", Translations(Translate(handler, "description", "Hola", "es", new[] { "en", "de" })));
        Assert.Equal("{\"en\":\"en:Hola\"}", Translations(Translate(handler, "description", "Hola", "es", null)));
        Assert.Equal("{\"es\":\"es:Hi\"}", Translations(Translate(handler, "description", "Hi", "en", "es, it")));
    }

    [Fact]
    public void Translation_is_refused_where_the_field_does_not_offer_it()
    {
        Assert.ThrowsAny<Exception>(() => Translate(Handler(translator: true), "legalName", "Hola", "es", null));
        Assert.ThrowsAny<Exception>(() => Translate(Handler(), "description", "Hola", "es", null));
        // a caller mistake is told as written (the adapter's error boundary shows it)
        var unknown = Assert.Throws<UserFacingException>(() => Translate(Handler(translator: true), "description", "Hola", "it", null));
        Assert.Equal("Unknown language: it", unknown.Message);
    }

    [Fact]
    public void Required_means_a_text_in_the_main_language()
    {
        var handler = Handler();
        var json = Load(handler).ToJsonString(new JsonSerializerOptions
        {
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        });
        Assert.Contains("state['description'] != null && state['description']['es'] != null", json);
        UIIncrementDto Save(Dictionary<string, object?> state) => handler.Handle(new RunActionRqDto
        {
            ServerSideType = typeof(MultilingualUnitForm).FullName,
            Route = "multilingual-unit",
            ActionId = "save",
            ComponentState = Wire(state),
        });
        // only English: refused as the client would ("Cannot be empty")
        var refused = Assert.Throws<UserFacingException>(() =>
            Save(new() { ["description"] = new Dictionary<string, string> { ["en"] = "Hello", ["es"] = " " } }));
        Assert.Contains("Cannot be empty", refused.Message);
        Assert.Contains("saved Hola", Json(Save(new() { ["description"] = new Dictionary<string, string> { ["es"] = "Hola" } })).ToJsonString());
    }

    [Fact]
    public void A_listing_cell_shows_one_text()
    {
        var rows = Json(Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(MultilingualProducts).FullName,
            Route = "multilingual-products-unit",
            ActionId = "search",
            ComponentState = Wire(new() { ["page"] = 0, ["size"] = 10 }),
        })).ToJsonString();
        // no UI language here: the first one written (the language case is Preferred's test)
        Assert.Contains("\"name\":\"Mesa\"", rows);
        Assert.Contains("\"name\":\"Stuhl\"", rows);
    }

    [Fact]
    public void The_preferred_text_follows_the_language_then_the_first_written()
    {
        var texts = new System.Collections.Specialized.OrderedDictionary { ["es"] = "", ["pt-BR"] = "Mesa", ["en"] = "Table" };
        Assert.Equal("Table", MultilingualSupport.Preferred(texts, "en-GB"));
        Assert.Equal("Mesa", MultilingualSupport.Preferred(texts, "pt"));
        Assert.Equal("Mesa", MultilingualSupport.Preferred(texts, null));
        Assert.Equal("", MultilingualSupport.Preferred(new Dictionary<string, string>(), "en"));
    }

    [Fact]
    public void A_selected_row_reads_its_cell_text_back_as_the_main_language()
    {
        // a listing cell carries ONE text; a selected row bound back gets it as {language: text}
        var support = new MultilingualSupport([], [], "en");
        var p = typeof(MultilingualUnitForm).GetProperty(nameof(MultilingualUnitForm.Description))!;
        Assert.Equal(new Dictionary<string, string> { ["es"] = "Mesa" }, support.FromCell(p, "Mesa"));
        Assert.Equal(new Dictionary<string, string> { ["es"] = "Mesa" },
            support.FromCell(p, JsonDocument.Parse("\"Mesa\"").RootElement));
        Assert.Null(support.FromCell(p, JsonDocument.Parse("{\"es\":\"Mesa\"}").RootElement));
        Assert.Null(support.FromCell(typeof(MultilingualUnitForm).GetProperty("Slogan")!.DeclaringType!.GetProperty("LegalName")!, 3));
    }
}
