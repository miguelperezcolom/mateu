using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// [AI(...)] on the app class → the chat panel's settings on AppMetadataDto, trimmed, blank = none
// (mirrors Java's AppSyncTest.theChatsFollowModeButtonCarriesTheAppsOwnLabels /
// theChatsSavedConversationsUrlTravelsTrimmed).
[App("Copilot App")]
[AI("/ai/chat", FollowLabel = " Copilot ", FollowingLabel = "Following the copilot",
    Conversations = " /ai/api/conversations ")]
public class CopilotApp
{
    [MenuItem("Things")] public Things Home() => new();
}

[App("Plain chat App")]
[AI("/ai/chat")]
public class PlainChatApp
{
    [MenuItem("Things")] public Things Home() => new();
}

public class AiChatSettingsTests
{
    private static JsonElement Meta(Type app)
    {
        var handler = new SyncHandler(new MateuRegistry(app.Assembly));
        var inc = handler.Handle(new RunActionRqDto { ServerSideType = app.FullName });
        var json = JsonSerializer.Serialize(inc, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        return JsonDocument.Parse(json).RootElement.GetProperty("fragments")[0]
            .GetProperty("component").GetProperty("metadata");
    }

    private static string? Text(JsonElement meta, string name) =>
        meta.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    [Fact]
    public void The_chats_labels_and_saved_conversations_travel_trimmed()
    {
        var meta = Meta(typeof(CopilotApp));
        Assert.Equal("/ai/chat", Text(meta, "sseUrl"));
        Assert.Equal("Copilot", Text(meta, "followLabel"));
        Assert.Equal("Following the copilot", Text(meta, "followingLabel"));
        Assert.Equal("/ai/api/conversations", Text(meta, "conversationsUrl"));
    }

    [Fact]
    public void An_app_without_them_leaves_them_to_the_renderer()
    {
        var meta = Meta(typeof(PlainChatApp));
        Assert.Equal("/ai/chat", Text(meta, "sseUrl"));
        Assert.Null(Text(meta, "followLabel"));
        Assert.Null(Text(meta, "conversationsUrl"));
    }
}
