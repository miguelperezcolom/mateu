using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

public class NamingTests
{
    [Theory]
    [InlineData("TasksV2", "Tasks V2")]
    [InlineData("S3Bucket", "S3 bucket")]
    [InlineData("Line1", "Line 1")]
    [InlineData("W1Hotel", "W1 hotel")]
    public void AVersionOrACodeStaysInOnePiece(string name, string label)
    {
        Assert.Equal(label, Naming.Humanize(name));
        Assert.Equal(label, Naming.HumanizeConstant(name));
    }
}
