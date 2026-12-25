using System.Reflection;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Tests.Buttons;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>What the buttons of a list say they answer goes with the list: whoever can't open the list can't open it
/// either. What closes only the records leaves it open, but for the buttons that the list puts on the page of a record.
/// Java and Python have the same test (ButtonsOfAList); TypeScript's methods don't say what they answer.</summary>
public sealed class ButtonsOfAListTests
{
    private static readonly Type[] Forms = [typeof(ButtonsOfTheToolbar), typeof(ButtonsWithin), typeof(ButtonsOfThePage), typeof(ButtonsOfAGroup), typeof(ButtonsOfARow), typeof(ButtonsOfTheRecord)];

    /// <summary>An application with only those classes.</summary>
    private sealed class Only(params Type[] types) : Assembly
    {
        public override Type[] GetTypes() => types;
        public override string[] GetManifestResourceNames() => [];
        public override AssemblyName GetName() => new("Only");
        public override object[] GetCustomAttributes(Type attributeType, bool inherit) => (object[])Array.CreateInstance(attributeType, 0);
        public override string Location => "";
    }

    private static async Task<string> Answers(Type[] pages, string[] closed, string role)
    {
        var specs = Directory.CreateTempSubdirectory("buttons-").FullName;
        File.WriteAllText(Path.Combine(specs, "routes.yaml"), closed.Length == 0 ? "type: Routes\nroutes: []\n"
            : "type: Routes\nroutes:\n" + string.Concat(closed.Select(at => $"  - {{route: '{at}', access: {{roles: [boss]}}}}\n")));
        var adapters = Forms.Select(f => typeof(ButtonsBare).Assembly.GetType(f.FullName + "Adapter")!);
        var handler = new SyncHandler(new MateuRegistry(new Only([.. pages, .. adapters])), specsDir: specs,
            identity: () => new Identity([role]) { Name = role });
        var said = new List<string>();
        foreach (var form in Forms)
        foreach (var action in new[] { "", "ring" })
        {
            WaySheet.Did.Clear();
            try
            {
                await handler.HandleAsync(new RunActionRqDto
                {
                    ServerSideType = form.FullName!, Route = "", ConsumedRoute = "_empty", ActionId = action, InitiatorComponentId = "x",
                    ComponentState = new Dictionary<string, object?> { ["id"] = "7" }, Parameters = [],
                });
                said.Add(WaySheet.Did.Count > 0 ? "o" : "?");
            }
            catch (MateuForbiddenException) { said.Add(WaySheet.Did.Count > 0 ? "!" : "-"); }
        }
        return string.Concat(said);
    }

    /// <summary>For each form, to open it and its button: 'o' when it answers, '-' when it is refused with nothing read.</summary>
    [Theory]
    [InlineData(typeof(ButtonsForTheBoss), null, "------------")]
    [InlineData(typeof(ButtonsBare), "buttons", "------------")]
    [InlineData(typeof(ButtonsBare), "buttons/:id", "oooooooooo--")]
    [InlineData(typeof(ButtonsBare), null, "oooooooooooo")]
    public async Task What_the_buttons_of_a_list_answer_goes_with_it(Type page, string? closed, string staff)
    {
        Assert.Equal(staff, await Answers([page], closed is null ? [] : [closed], "staff"));
        Assert.Equal("oooooooooooo", await Answers([page], closed is null ? [] : [closed], "boss"));
    }

    [Theory]
    [InlineData(typeof(ButtonsHoldsIt), false)]
    [InlineData(typeof(ButtonsAnswersIt), false)]
    [InlineData(typeof(ButtonsOpenList), false)]
    [InlineData(typeof(ButtonsOpenList), true)]
    [InlineData(typeof(ButtonsOpenRecords), false)]
    public async Task What_an_open_page_shows_too_stays_open(Type other, bool withItsRecordsClosed) =>
        Assert.Equal("oooo--------", await Answers([typeof(ButtonsForTheBoss), other], withItsRecordsClosed ? ["buttons-open-list/:id"] : [], "staff"));
}
