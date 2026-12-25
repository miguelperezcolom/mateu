using Mateu.Core;
using Mateu.Dtos;
using Mateu.Tests;
using Mateu.Uidl;
using Xunit;

// The classes of an application may have no namespace, or one whose name only starts like one of .NET's.

[UI("/nameless-guest")]
public class NamelessGuest
{
    [Subresource] public NamelessRooms Rooms { get; set; } = new();
}

public class NamelessRooms : AddressedList;

namespace SystemsApp
{
    [EyesOnly(Roles = ["boss"])]
    public sealed class BossPageAttribute : Attribute;

    [UI("/systems-ledger"), BossPage]
    public class SystemsLedger
    {
        public string Total { get; set; } = "LEDGER-TOTAL";
    }

    [UI("/systems-guest")]
    public class SystemsGuest
    {
        [Subresource] public SystemsRooms Rooms { get; set; } = new();
    }

    public class SystemsRooms : AddressedList;
}

namespace Mateu.Tests
{
    [Collection(ProcessWideStateCollection.Name)]
    public sealed class ClassNamespacesTests
    {
        private static UIIncrementDto Ask(string who, string yaml, RunActionRqDto rq)
        {
            var root = Directory.CreateTempSubdirectory("namespaces-").FullName;
            File.WriteAllText(Path.Combine(root, "routes.yaml"), "type: Routes\nroutes:\n" + yaml);
            return new SyncHandler(new MateuRegistry(typeof(ClassNamespacesTests).Assembly), specsDir: root, identity: () => new Identity(Roles: [who]))
            {
                Principal = () => who, PresenceStore = new InMemoryPresenceStore(),
            }.Handle(rq);
        }

        [Theory]
        [InlineData("nameless-guest", typeof(NamelessGuest), typeof(NamelessRooms))]
        [InlineData("systems-guest", typeof(SystemsApp.SystemsGuest), typeof(SystemsApp.SystemsRooms))]
        public void A_closed_address_holds_whatever_the_namespace_of_the_page(string at, Type page, Type list)
        {
            var island = $"/_subresource/{page.Name}/rooms";
            var delete = new RunActionRqDto
            {
                Route = island, ConsumedRoute = island, ServerSideType = list.FullName, ActionId = "delete",
                ComponentState = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object?>>(
                    """{"crud_selected_items": [{"id": "7", "name": "X"}]}""")!,
            };
            var yaml = $"  - {{route: '{at}/rooms/:id', access: {{roles: [boss]}}}}\n";

            AddressedList.Did.Clear();
            Assert.Throws<MateuForbiddenException>(() => Ask("staff", yaml, delete));
            Assert.Empty(AddressedList.Did);

            Ask("boss", yaml, delete);
            Assert.Equal(["delete 7"], AddressedList.Did);
        }

        [Fact]
        public void A_role_inside_an_attribute_holds_whatever_the_namespace_of_the_attribute()
        {
            var load = new RunActionRqDto { Route = "/systems-ledger", ConsumedRoute = "_empty" };
            const string open = "  - {route: 'nothing-here', access: {roles: [boss]}}\n";

            Assert.Contains("LEDGER-TOTAL", System.Text.Json.JsonSerializer.Serialize(Ask("boss", open, load)));
            Assert.Throws<MateuForbiddenException>(() => Ask("staff", open, load));
        }
    }
}
