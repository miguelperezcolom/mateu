using System.Reflection;
using System.Text.RegularExpressions;
using Mateu.AspNetCore.Testing;
using Mateu.Core;
using Mateu.Uidl;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.ExplorerPorts.Tests;

/// <summary>
/// The C# examples of the Explorer (demo/demo-explorer/src/main/ports) are shown next to the Java
/// ones. Each folder is one example, compiled as a project of its own with the usings a web project
/// has, plus the files of other folders whose types it names (the small demo apps' pages). Every page
/// it declares ([UI], [App], route entry suppliers) answers without an error, and the checks it
/// brings (Check(), of the screens written in YAML) run too. The servers only have to compile.
/// </summary>
public class ExplorerPortsTests
{
    private static readonly string Demo = FindDemo();
    private static readonly string Ports = Path.Combine(Demo, "src", "main", "ports");

    private const string WebUsings = """
        global using global::System; global using global::System.Collections.Generic; global using global::System.IO;
        global using global::System.Linq; global using global::System.Net.Http; global using global::System.Threading;
        global using global::System.Threading.Tasks; global using global::Microsoft.AspNetCore.Builder;
        global using global::Microsoft.AspNetCore.Http; global using global::Microsoft.Extensions.DependencyInjection;
        """;

    private static readonly MetadataReference[] References =
        ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator)
        .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path)).ToArray();

    private static readonly CSharpParseOptions Parse = new(LanguageVersion.Latest);

    private static readonly Dictionary<string, SyntaxTree> Files = Directory
        .GetFiles(Ports, "*.cs", SearchOption.AllDirectories).Order()
        .ToDictionary(file => file, file => CSharpSyntaxTree.ParseText(File.ReadAllText(file), Parse, file));

    private static readonly ILookup<string, string> FilesOfType = Files
        .SelectMany(file => Declared(file.Value).Select(type => (Type: type, File: file.Key)))
        .ToLookup(declared => declared.Type, declared => declared.File);

    public static TheoryData<string> Folders() =>
        new(Files.Keys.Select(file => Path.GetRelativePath(Ports, Path.GetDirectoryName(file)!).Replace('\\', '/'))
            .Distinct().Order());

    [Theory]
    [MemberData(nameof(Folders))]
    public void Every_page_of_the_example_answers(string folder)
    {
        var isServer = folder.EndsWith("/server", StringComparison.Ordinal);
        var example = Compiled(folder, isServer);
        if (isServer) return;

        var checks = example.GetTypes().Select(type => type.GetMethod("Check", BindingFlags.Public | BindingFlags.Static, []))
            .Where(check => check is not null).ToList();
        var routes = example.GetTypes().SelectMany(RoutesOf)
            .Select(route => "/" + Regex.Replace(route.Trim('/').Replace(":date", "2026-12-24"), @":\w+", "1")).ToList();
        Assert.True(checks.Count + routes.Count > 0, $"{folder} declares no page");

        foreach (var check in checks)
            InTheDemoWith(SpecsOf(folder), () => check!.Invoke(null, null));
        if (routes.Count == 0) return;

        using var mateu = MateuTest.Start(services =>
        {
            // as the examples say to do in Program.cs
            foreach (var remotes in example.GetTypes().Where(typeof(IRemoteCatalogSupplier).IsAssignableFrom))
                services.AddSingleton(typeof(IRemoteCatalogSupplier), remotes);
        }, null, example);
        foreach (var route in routes)
        {
            var screen = mateu.Open(route);
            Assert.True(!screen.Messages.Any(m => m.IsError), $"{route}: {string.Join(", ", screen.Messages)}");
            Assert.True(screen.Component.Count > 0, $"{route} drew nothing");
            foreach (var error in new[] { "Page not found", "Route not found", "Unknown metadata type", "Something went wrong" })
                Assert.False(screen.Shows(error), $"{route} shows '{error}'");
        }
    }

    private static Assembly Compiled(string folder, bool isServer)
    {
        var files = Files.Keys.Where(file => Path.GetDirectoryName(file) == Path.Combine([Ports, .. folder.Split('/')])).ToList();
        while (true)
        {
            var compilation = CSharpCompilation.Create(
                "Example." + folder.Replace('/', '.'),
                files.Select(file => Files[file]).Append(CSharpSyntaxTree.ParseText(WebUsings, Parse)),
                References,
                new CSharpCompilationOptions(
                    isServer ? OutputKind.ConsoleApplication : OutputKind.DynamicallyLinkedLibrary,
                    nullableContextOptions: NullableContextOptions.Enable));
            using var built = new MemoryStream();
            var result = compilation.Emit(built);
            if (result.Success) return Assembly.Load(built.ToArray());

            var errors = result.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
            var elsewhere = errors.Where(error => error.Id is "CS0246" or "CS0103" && error.Location.SourceTree is not null)
                .Select(error => error.Location.SourceTree!.GetText().ToString(error.Location.SourceSpan))
                .Distinct().Where(name => FilesOfType[name].Count() == 1).Select(name => FilesOfType[name].Single())
                .Where(file => !files.Contains(file)).Distinct().ToList();
            Assert.True(elsewhere.Count > 0, string.Join("\n", errors));
            files.AddRange(elsewhere);
        }
    }

    private static IEnumerable<string> Declared(SyntaxTree tree) =>
        ((CompilationUnitSyntax)tree.GetRoot()).Members.OfType<BaseTypeDeclarationSyntax>().Select(type => type.Identifier.Text);

    /// <summary>The definitions an example says it needs: "Set MATEU_SPECS_DIR to (folder) before…".</summary>
    private static string SpecsOf(string folder) =>
        Files.Where(file => Path.GetDirectoryName(file.Key) == Path.Combine([Ports, .. folder.Split('/')]))
            .Select(file => Regex.Match(file.Value.ToString(), @"Set MATEU_SPECS_DIR to (\S+)"))
            .First(said => said.Success).Groups[1].Value;

    /// <summary>The examples are written to be run from the demo's folder.</summary>
    private static void InTheDemoWith(string specs, Action check)
    {
        var (folder, before) = (Directory.GetCurrentDirectory(), Environment.GetEnvironmentVariable("MATEU_SPECS_DIR"));
        try
        {
            Directory.SetCurrentDirectory(Demo);
            Environment.SetEnvironmentVariable("MATEU_SPECS_DIR", specs);
            check();
        }
        finally
        {
            Directory.SetCurrentDirectory(folder);
            Environment.SetEnvironmentVariable("MATEU_SPECS_DIR", before);
        }
    }

    private static IEnumerable<string> RoutesOf(Type type)
    {
        var app = type.GetCustomAttribute<AppAttribute>(false);
        var ui = type.GetCustomAttribute<UIAttribute>(false);
        if (app is not null) yield return app.Route is { Length: > 0 } mount ? mount : ui?.Route ?? "";
        else if (ui?.Route is { } route) yield return route;
        if (typeof(IRouteEntrySupplier).IsAssignableFrom(type) && !type.IsAbstract)
            foreach (var entry in ((IRouteEntrySupplier)Activator.CreateInstance(type)!).Routes())
                yield return entry.Route;
    }

    private static string FindDemo()
    {
        for (var at = new DirectoryInfo(AppContext.BaseDirectory); at is not null; at = at.Parent)
        {
            var demo = Path.Combine(at.FullName, "demo", "demo-explorer");
            if (Directory.Exists(Path.Combine(demo, "src", "main", "ports"))) return demo;
        }
        throw new DirectoryNotFoundException("demo/demo-explorer, above " + AppContext.BaseDirectory);
    }
}
