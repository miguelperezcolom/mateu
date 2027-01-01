using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("modal-title"), Title("Modal title")]
public class ModalTitlePage
{
    public string? Name { get; set; } = "Ada";

    [Button, ActionOptions(ConfirmationRequired = true, ModalTitle = "  Cancel the booking?  ")]
    public string Cancel() => "Cancelled";

    [Button, ActionOptions(ConfirmationRequired = true, ModalTitle = "   ")]
    public string Blank() => "Blank";
}

/// <summary>An action's modalTitle (Java's @Action(modalTitle)) travels; blank, it is not sent.</summary>
public class ModalTitleTests
{
    [Fact]
    public void The_attribute_sends_it()
    {
        var inc = new SyncHandler(new MateuRegistry(typeof(ModalTitlePage).Assembly)).Handle(new RunActionRqDto
        {
            Route = "modal-title", ConsumedRoute = "modal-title", ServerSideType = typeof(ModalTitlePage).FullName,
            ActionId = "", InitiatorComponentId = "c1", Parameters = new(), ComponentState = new(),
        });
        var actions = ((ServerSideComponentDto)inc.Fragments[0].Component!).Actions;
        Assert.Equal("Cancel the booking?", actions.Single(a => a.Id == "cancel").ModalTitle);
        Assert.Null(actions.Single(a => a.Id == "blank").ModalTitle);
    }

    [Fact]
    public void A_yaml_declared_action_reads_it()
    {
        var root = new Dictionary<object, object>
        {
            ["actions"] = new List<object>
            {
                new Dictionary<object, object> { ["id"] = "cancel", ["modalTitle"] = " Cancel? " },
                new Dictionary<object, object> { ["id"] = "plain" },
            },
        };
        var declared = YamlDeclaredActions.Of(root);
        Assert.Equal("Cancel?", declared.Single(a => a.Dto.Id == "cancel").Dto.ModalTitle);
        Assert.Null(declared.Single(a => a.Dto.Id == "plain").Dto.ModalTitle);
    }
}
