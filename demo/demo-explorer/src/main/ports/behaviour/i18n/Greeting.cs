// Use the same catalogue keys for the title, required name and greeting button.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

[UI("i18n"), Title("${i18n.explorer.i18n.title}")]
public class Greeting
{
    [Required, Label("${i18n.explorer.i18n.name}")]
    public string Name { get; set; } = "";

    [Button("${i18n.explorer.i18n.greet}")]
    public Message Greet() => new("👋 " + Name);
}
