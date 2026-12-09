using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// ── Fixture (mirrors Java's ActionOriginSyncTest) ──

[UI("origin")]
public class OriginForm
{
    public string Name { get; set; } = "x";

    [Action]
    public Message Echo(RunActionRqDto rq) =>
        new($"{rq.Origin?.Trigger ?? "unknown"}|{rq.Origin?.ControlId}|{rq.Origin?.FieldId}");
}

/// <summary>An action tells where it came from: the origin the client sent rides
/// <c>RunActionRqDto.Origin</c>; an older client sends none.</summary>
public class ActionOriginTests
{
    private static string Echo(ActionOriginDto? origin) =>
        Assert.Single(new SyncHandler(new MateuRegistry(typeof(OriginForm).Assembly))
            .Handle(new RunActionRqDto
            {
                Route = "origin",
                ActionId = "echo",
                ServerSideType = typeof(OriginForm).FullName,
                Origin = origin,
            }).Messages).Text;

    [Fact]
    public void The_action_reads_the_origin_the_client_sent() =>
        Assert.Equal("shortcut|save-button|", Echo(new ActionOriginDto("shortcut", "save-button")));

    [Fact]
    public void No_origin_is_unknown() => Assert.Equal("unknown||", Echo(null));

    [Fact]
    public void A_kind_nobody_knows_is_unknown() =>
        Assert.Equal("unknown", new ActionOriginDto("telepathy").Trigger);
}
