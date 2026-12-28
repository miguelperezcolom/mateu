namespace Mateu.Core;

// Offline sync: the server's validation of a change made on a device (Java's
// ServerConstraintCheck.fieldViolations).
internal sealed partial class ReflectionMapper
{
    /// <summary>Field id → the first message of every constraint <paramref name="instance"/> breaks,
    /// over the fields its crud form renders in <paramref name="mode"/> ("new" | "edit"); a field of
    /// an [Inline] nested object as <c>parent-child</c>. Empty when it is valid.</summary>
    internal Dictionary<string, string> FieldViolations(Type type, object instance, string mode)
    {
        var found = new Dictionary<string, string>();
        InCrudForm(mode, () =>
        {
            Collect(type, instance, "", 0);
            return 0;
        });
        return found;

        void Collect(Type t, object value, string prefix, int depth)
        {
            foreach (var p in EditableProperties(t).Where(IsInlineNestedForm))
                if (depth < 8 && !HiddenInForm(p, mode) && !RepeatsAHolder(p, t, p.GetValue(value)))
                {
                    var nested = p.GetValue(value) ?? Activator.CreateInstance(p.PropertyType)!;
                    HeldBy(t, () => Collect(nested.GetType(), nested, prefix + Naming.CamelCase(p.Name) + "-", depth + 1));
                }
            foreach (var (property, message) in BrokenConstraints(t, value,
                         p => !IsInlineNestedForm(p) && !HiddenInForm(p, mode)))
                found.TryAdd(prefix + Naming.CamelCase(property.Name), T(message));
        }
    }
}
