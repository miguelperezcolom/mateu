using System.Reflection;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Builds a listing's summary band ([Summary] on the row class): one line per distinct
/// value of <c>By</c>, one value per [Aggregate] column in declaration order — label = the
/// column's label, dataType = integer for a count, money for a [Money] column, integer for an
/// integral property (number for its average), else number. Lines are ordered case-insensitively
/// by value; a blank <c>By</c> gives one unlabelled line. The same rule as Java's SummaryBands
/// (3.0.23).</summary>
internal static class SummaryBands
{
    internal static SummaryAttribute? DeclaredOn(Type rowType) => rowType.Find<SummaryAttribute>();

    /// <summary>Whether the [Summary] band of a row class may be sent to this caller: it totals
    /// every [Aggregate] column, one line per value of its key — when the caller may not read one
    /// of them it is left out whole, the listing's own band too (Java's
    /// DataMapper.withoutHiddenSummaries).</summary>
    internal static bool IsTheCallers(Type rowType)
    {
        var by = DeclaredOn(rowType)?.By?.Trim();
        return ReflectionMapper.EditableProperties(rowType).All(p => ReadableValues.MayRead(p)
            || !(p.Find<AggregateAttribute>() is not null || p.Name == by || Naming.CamelCase(p.Name) == by));
    }

    /// <summary>The band computed in memory over <paramref name="rows"/> (a crud's whole filtered
    /// set, or the rows a custom listing returned); null when the row class declares no [Summary].</summary>
    internal static ListingSummaryBand? FromRows(Type rowType, IReadOnlyList<object> rows)
    {
        if (DeclaredOn(rowType) is not { } declared || !IsTheCallers(rowType)) return null;
        var props = ReflectionMapper.EditableProperties(rowType).ToList();
        var aggregates = props
            .Select(p => (Property: p, Attribute: p.Find<AggregateAttribute>()))
            .Where(x => x.Attribute is not null && ReadableValues.MayRead(x.Property))
            .Select(x => (x.Property, x.Attribute!.Function))
            .ToList();
        var lines = new List<SummaryLine>();
        var by = string.IsNullOrWhiteSpace(declared.By) ? null : declared.By.Trim();
        if (by is null)
        {
            lines.Add(LineOf(null, aggregates, rows));
        }
        else
        {
            var byProperty = props.FirstOrDefault(p => Naming.CamelCase(p.Name) == by || p.Name == by);
            if (byProperty is null || !ReadableValues.MayRead(byProperty)) return null;
            foreach (var group in rows
                         .GroupBy(row => SyncHandler.Said(byProperty.GetValue(row)) ?? "null")
                         .OrderBy(g => g.Key, StringComparer.OrdinalIgnoreCase))
                lines.Add(LineOf(group.Key, aggregates, group.ToList()));
        }
        return new ListingSummaryBand(lines);
    }

    private static SummaryLine LineOf(string? label,
        List<(PropertyInfo Property, AggregateFunction Function)> aggregates, IReadOnlyList<object> rows) =>
        new(label, aggregates.Select(a => new SummaryValue(
            a.Property.Find<LabelAttribute>()?.Value ?? Naming.Humanize(a.Property.Name),
            Aggregate(rows, a.Property, a.Function),
            DataTypeOf(a.Property, a.Function))).ToList());

    /// <summary>count = the non-null values; sum/avg/min/max over the numeric values as doubles,
    /// none = no value (Java's SummaryBands.aggregateOver).</summary>
    private static object? Aggregate(IReadOnlyList<object> rows, PropertyInfo property, AggregateFunction function)
    {
        var values = rows.Select(property.GetValue).Where(v => v is not null).ToList();
        if (function == AggregateFunction.Count) return (long)values.Count;
        var numbers = values
            .Where(v => v is byte or sbyte or short or ushort or int or uint or long or ulong or float or double or decimal)
            .Select(v => Convert.ToDouble(v))
            .ToList();
        if (numbers.Count == 0) return null;
        return function switch
        {
            AggregateFunction.Sum => numbers.Sum(),
            AggregateFunction.Avg => numbers.Average(),
            AggregateFunction.Min => numbers.Min(),
            AggregateFunction.Max => numbers.Max(),
            _ => null,
        };
    }

    private static string DataTypeOf(PropertyInfo property, AggregateFunction function)
    {
        if (function == AggregateFunction.Count) return "integer";
        if (property.Find<MoneyAttribute>() is not null) return "money";
        var type = Nullable.GetUnderlyingType(property.PropertyType) ?? property.PropertyType;
        if (type == typeof(int) || type == typeof(long) || type == typeof(short)
            || type == typeof(System.Numerics.BigInteger))
            return function == AggregateFunction.Avg ? "number" : "integer";
        return "number";
    }

    /// <summary>The band on the wire: lines[{label?, values[{label, value?, dataType, tone?}]}].</summary>
    internal static Dictionary<string, object?> ToWire(ListingSummaryBand band) => new()
    {
        ["lines"] = band.Lines.Select(line =>
        {
            var wire = new Dictionary<string, object?>();
            if (line.Label is not null) wire["label"] = line.Label;
            wire["values"] = line.Values.Select(v =>
            {
                var value = new Dictionary<string, object?> { ["label"] = v.Label };
                if (v.Value is not null) value["value"] = v.Value;
                value["dataType"] = v.DataType;
                if (!string.IsNullOrWhiteSpace(v.Tone)) value["tone"] = v.Tone;
                return value;
            }).ToList();
            return wire;
        }).ToList(),
    };
}
