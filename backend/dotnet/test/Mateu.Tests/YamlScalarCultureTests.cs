using System.Globalization;
using Mateu.Core;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>An unquoted YAML number is typed (0.4 is a double): it must be read the same on a server
/// whose culture writes the decimals with a comma.</summary>
public class YamlScalarCultureTests
{
    [Theory]
    [InlineData("en-US")]
    [InlineData("es-ES")]
    public void A_decimal_is_read_whatever_the_servers_culture(string culture)
    {
        var before = CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo(culture);
        try
        {
            var bar = Assert.IsType<ProgressBar>(YamlComponentBuilder.Parse("type: ProgressBar\nvalue: 0.4\ntext: 1.5"));
            Assert.Equal(0.4, bar.Value);
            Assert.Equal("1.5", bar.Text);
        }
        finally
        {
            CultureInfo.CurrentCulture = before;
        }
    }
}
