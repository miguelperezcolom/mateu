// Supply the state and actions for general-overview-page in routes.yaml.
using Mateu.Uidl;

[UI]
public class SmkMuseum
{
    public string Name { get; set; } = "SMK — Statens Museum for Kunst";
    public string City { get; set; } = "Copenhagen";
    public string Country { get; set; } = "Denmark";
    public int Founded { get; set; } = 1896;
    public int Works { get; set; } = 640;
    public int Departments { get; set; } = 4;
    public string Director { get; set; } = "Mikkel Bogh";
    public string Website { get; set; } = "https://open.smk.dk";
    public string Description { get; set; } = "The National Gallery of Denmark: the Danish Golden Age, Dutch masters, prints and drawings and the royal cast collection.";
}
