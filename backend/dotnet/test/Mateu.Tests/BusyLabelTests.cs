using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("busy-label"), Title("Busy label")]
public class BusyLabelPage
{
    public string? Name { get; set; } = "Ada";

    [Button, ActionOptions(BusyLabel = "  Saving…  ")]
    public string Save() => "Saved";

    [Button, ActionOptions(BusyLabel = "busy.sending")]
    public string Send() => "Sent";

    [Button, ActionOptions(BusyLabel = "   ")]
    public string Blank() => "Blank";

    [Button]
    public string Plain() => "Plain";
}

/// <summary>The busy button's server half (Java's @Action(busyLabel)): [ActionOptions(BusyLabel)]
/// travels as <c>busyLabel</c> — trimmed, translated like the button labels, omitted when unset or
/// blank — and a YAML definition's <c>actions:</c> entry takes <c>busyLabel:</c>.</summary>
public class BusyLabelTests
{
    private sealed class Spanish : ITranslator
    {
        public string Translate(string key) => key switch
        {
            "busy.sending" => "Enviando…",
            "Saving…" => "Guardando…",
            _ => key,
        };
    }

    private static IReadOnlyList<ActionDto> Actions(ITranslator? translator = null)
    {
        var inc = new SyncHandler(new MateuRegistry(typeof(BusyLabelPage).Assembly), translator).Handle(new RunActionRqDto
        {
            Route = "busy-label", ConsumedRoute = "busy-label", ServerSideType = typeof(BusyLabelPage).FullName,
            ActionId = "", InitiatorComponentId = "c1", Parameters = new(), ComponentState = new(),
        });
        return ((ServerSideComponentDto)inc.Fragments[0].Component!).Actions;
    }

    [Fact]
    public void The_busy_label_travels_trimmed_on_the_action_dto()
    {
        var actions = Actions();
        Assert.Equal("Saving…", actions.Single(a => a.Id == "save").BusyLabel);
        Assert.Equal("busy.sending", actions.Single(a => a.Id == "send").BusyLabel);
    }

    [Fact]
    public void An_unset_or_blank_busy_label_is_omitted_from_the_wire()
    {
        var actions = Actions();
        Assert.Null(actions.Single(a => a.Id == "blank").BusyLabel);
        Assert.Null(actions.Single(a => a.Id == "plain").BusyLabel);
        Assert.DoesNotContain("busyLabel", JsonSerializer.Serialize(actions.Single(a => a.Id == "plain"),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        Assert.Contains("\"busyLabel\":\"Saving", JsonSerializer.Serialize(actions.Single(a => a.Id == "save"),
            new JsonSerializerOptions(JsonSerializerDefaults.Web) { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
    }

    [Fact]
    public void The_busy_label_goes_through_the_app_translator()
    {
        var actions = Actions(new Spanish());
        Assert.Equal("Guardando…", actions.Single(a => a.Id == "save").BusyLabel);
        Assert.Equal("Enviando…", actions.Single(a => a.Id == "send").BusyLabel);
    }

    [Fact]
    public void A_yaml_declared_action_reads_its_busy_label()
    {
        var root = new Dictionary<object, object>
        {
            ["actions"] = new List<object>
            {
                new Dictionary<object, object> { ["id"] = "save", ["busyLabel"] = " Saving… " },
                new Dictionary<object, object> { ["id"] = "blank", ["busyLabel"] = "  " },
                new Dictionary<object, object> { ["id"] = "plain" },
            },
        };
        var declared = YamlDeclaredActions.Of(root);
        Assert.Equal("Saving…", declared.Single(a => a.Dto.Id == "save").Dto.BusyLabel);
        Assert.Null(declared.Single(a => a.Dto.Id == "blank").Dto.BusyLabel);
        Assert.Null(declared.Single(a => a.Dto.Id == "plain").Dto.BusyLabel);
    }

    [Fact]
    public void Without_a_request_translator_the_label_is_kept_as_written()
    {
        var previous = BoundOverlays.Translator.Value;
        BoundOverlays.Translator.Value = null;
        try
        {
            Assert.Equal("Saving…", ReflectionMapper.BusyLabelOf(" Saving… "));
            Assert.Null(ReflectionMapper.BusyLabelOf(null));
            Assert.Null(ReflectionMapper.BusyLabelOf(" "));
        }
        finally
        {
            BoundOverlays.Translator.Value = previous;
        }
    }
}
