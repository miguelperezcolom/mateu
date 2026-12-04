using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// [App(WebMcp = true)] — mirrors Java's WebMcpSyncTest: the browser offers WebMCP tools only when the app asks.

[UI("webmcp-desk")]
[App("Desk", WebMcp = true)]
public class WebMcpDeskApp;

[UI("webmcp-off")]
[App("Plain desk")]
public class WebMcpOffApp;

public class WebMcpTests
{
    [Fact]
    public void The_app_says_whether_WebMCP_is_on()
    {
        Assert.True(((AppMetadataDto)new ReflectionMapper().MapApp(typeof(WebMcpDeskApp)).Metadata).WebMcp);
        Assert.False(((AppMetadataDto)new ReflectionMapper().MapApp(typeof(WebMcpOffApp)).Metadata).WebMcp);
    }
}
