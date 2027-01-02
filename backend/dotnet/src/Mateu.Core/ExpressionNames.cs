using System.Collections.Concurrent;
using System.Reflection;
using System.Text.RegularExpressions;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

/// <summary>The expressions a class declares run in the browser over <c>state</c>, whose keys are the
/// wire names (camelCase): one naming a property as the source does (<c>state.BirthDate</c>) is never
/// true there, so it is said once, with the name it should have.</summary>
internal static partial class ExpressionNames
{
    private static readonly ConcurrentDictionary<Type, bool> Checked = new();

    [GeneratedRegex(@"\bstate\.([A-Za-z_]\w*)")]
    private static partial Regex StateName();

    public static void Check(Type type)
    {
        if (!Checked.TryAdd(type, true)) return;
        foreach (var (written, wire, expression) in Misnamed(type).Distinct())
            MateuLogging.For("Mateu.Expressions").LogWarning(
                "{Type}: an expression names state.{Written}, which the screen does not have; write state.{Wire}: {Expression}",
                type.Name, written, wire, expression);
    }

    public static IEnumerable<(string Written, string Wire, string Expression)> Misnamed(Type type)
    {
        var properties = type.GetProperties(BindingFlags.Public | BindingFlags.Instance);
        var known = properties.Select(p => Naming.CamelCase(p.Name)).ToHashSet();
        var expressions = type.GetCustomAttributes<RuleAttribute>(true).SelectMany(r => new[] { r.Filter, r.Expression })
            .Concat(type.GetCustomAttributes<FormValidationAttribute>(true).Select(v => v.Condition))
            .Concat(type.GetCustomAttributes<TriggerAttribute>(true).Select(t => t.Condition))
            .Concat(properties.SelectMany(p => new[] { p.Find<HiddenAttribute>()?.Value, p.Find<DisabledAttribute>()?.Value }));
        foreach (var expression in expressions)
            if (!string.IsNullOrEmpty(expression))
                foreach (Match match in StateName().Matches(expression))
                {
                    var written = match.Groups[1].Value;
                    if (known.Contains(written)) continue;
                    var meant = properties.FirstOrDefault(p => p.Name == written);
                    if (meant is not null) yield return (written, Naming.CamelCase(meant.Name), expression);
                }
    }
}
