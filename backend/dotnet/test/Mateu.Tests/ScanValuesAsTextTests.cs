using System.Text.RegularExpressions;
using Xunit;

namespace Mateu.Tests;

/// <summary>What a property holds is read, to be sent or written as text, only where the code asks who is reading. A
/// member that reads <c>p.GetValue(x)</c> and does not ask says here why it may.</summary>
public sealed class ScanValuesAsTextTests
{
    private static readonly Regex Member = new(@"^    (public|private|internal|protected|static)\b");
    private static readonly Regex Name = new(@"(\w+)\s*(<[\w, ]+>)?\(");
    private static readonly Regex Reads = new(@"(?<![""\w)])(p|property|prop|x\.p|\w*[Pp]roperty|hp|c|field)\??\.GetValue\(");
    private static readonly Regex Asks = new(@"\b(MayRead\w*|MayWrite|Theirs|ReadableValues\.Of\w*|Said|Hides|Keeps|Offered)\b");

    private static readonly Dictionary<string, string[]> Allowed = new()
    {
        ["walks a definition, a component or an application's own catalogue, not a record"] =
        [
            "ActionEnablement.cs:FindButton", "ActionGuard.cs:Walk", "ActionNames.cs:Walk", "Catalogues.cs:DerivedFrom", "Catalogues.cs:WalkTree",
            "LayoutDeltaApplier.cs:RewriteMembers", "MicroFrontendTree.cs:Collect", "MicroFrontendTree.cs:Rewrite",
            "SyncHandler.Breadcrumbs.cs:InMetadata", "SyncHandler.Contract.cs:WalkMetadata", "SyncHandler.RestSources.cs:",
            "SyncHandler.cs:DefinitionWindowTitle", "YamlDeclaredActions.cs:CollectSources", "YamlDeclaredActions.cs:Collect",
        ],
        ["compares or copies what the server has: nothing of it is sent"] =
        [
            "PageScope.cs:ValueOf", "SyncHandler.Crud.cs:SavedWithoutId", "SyncHandler.Crud.cs:CopyOf", "SyncHandler.Held.cs:OfOtherClass",
            "SyncHandler.Held.cs:HoldsNow", "SyncHandler.Held.cs:In", "SyncHandler.IslandLists.cs:ApplyScope", "SyncHandler.State.cs:BindNested",
        ],
        ["is what the server seals and takes out before it answers"] =
            ["ReflectionMapper.Subresources.cs:SimpleValue", "ReflectionMapper.Subresources.cs:MapOrchestratorField"],
        ["is given the properties the caller may read"] =
        [
            "ReflectionMapper.Forms.cs:FoldoutEmpty", "ReflectionMapper.Forms.cs:MapFields", "ReflectionMapper.Islands.cs:MapIslandField",
            "ReflectionMapper.NestedForms.cs:NestedValue", "ReflectionMapper.NestedForms.cs:FormHeld",
            "ReflectionMapper.NestedForms.cs:NestedLookupActions", "SyncHandler.Search.cs:PageRows", "SyncHandler.Search.cs:RowDict",
            "SyncHandler.Search.cs:CrudSearch", "SyncHandler.Search.cs:MatchesFilters", "SyncHandler.Search.cs:WithLookupLabels",
            "Archetypes.cs:Component", "Archetypes.cs:ComposeDashboard", "Archetypes.cs:ComposeWelcome",
        ],
        ["says what is wrong in what the caller has just sent"] =
        [
            "ReflectionMapper.Offline.cs:FieldViolations", "ReflectionMapper.PageMetadata.cs:RowViolations",
            "ReflectionMapper.PageMetadata.cs:AddViolations", "SyncHandler.Crud.cs:RequiredMissing",
        ],
    };

    [Fact]
    public void A_value_is_read_where_the_code_asks_who_reads()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Mateu.Core"))) dir = dir.Parent;
        var found = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(Path.Combine(dir!.FullName, "src"), "*.cs", SearchOption.AllDirectories)
                     .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")))
        {
            var lines = File.ReadAllLines(file);
            var starts = Enumerable.Range(0, lines.Length).Where(i => Member.IsMatch(lines[i])).Append(lines.Length).ToList();
            foreach (var (start, end) in starts.Zip(starts.Skip(1)))
            {
                var body = string.Join('\n', lines[start..end].Where(l => !l.TrimStart().StartsWith("//", StringComparison.Ordinal)));
                if (Reads.IsMatch(body) && !Asks.IsMatch(body)) found.Add($"{Path.GetFileName(file)}:{Name.Match(lines[start]).Groups[1].Value}");
            }
        }
        var allowed = Allowed.Values.SelectMany(a => a).ToHashSet();
        Assert.Empty(found.Except(allowed));
        Assert.Empty(allowed.Except(found));
    }
}
