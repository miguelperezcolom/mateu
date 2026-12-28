// Offer a light or dark theme on the app header.
using Mateu.Uidl;

[UI("sample"), Title("Dark or light"), ReadOnly]
public class Sample
{
    public string Name { get; set; } = "Ada Lovelace";
    public string Role { get; set; } = "Analyst";
}

[UI("theme-toggle"), App("Theme toggle demo", ThemeToggle = true)]
public class ThemeDemoApp
{
    [MenuItem("Sample")] public Sample Sample() => new();
}
