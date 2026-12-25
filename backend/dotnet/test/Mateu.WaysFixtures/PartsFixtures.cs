using Mateu.Uidl;

// What the lists of conformance/who-sees-what/parts.json declare: a class of its own for each part. Twice, since one
// server has both lists: a class that is also of the open one would be open.

namespace Mateu.Tests
{
    public abstract class PartsPiece
    {
        public string Id { get; set; } = "";
        [RestOptions("http://127.0.0.1:18936/countries", Proxy = true)] public string Country { get; set; } = "";
        [Button] public void Ring() => WaySheet.Did.Add("ring");
    }

    public abstract class PartsAdapter<T> : ComponentAdapter<T> where T : PartsPiece, new()
    {
        public override AdaptedView Adapt(T model) => new([], new Dictionary<string, object?> { ["id"] = model.Id }, Actions: ["ring"]);
        public override T Deserialize(IReadOnlyDictionary<string, object?> state) => new() { Id = state.GetValueOrDefault("id") as string ?? "" };
    }
}

namespace Mateu.Tests.Parts
{
    public class PartsDetail : PartsPiece
    {
        public PartsPart Part { get; set; } = new();
        public List<PartsLine> Lines { get; set; } = [new()];
        public PartsShared Shared { get; set; } = new();
        public PartsKept Kept { get; set; } = new();
        [Subresource] public PartsInner? Inner { get; set; }
        [Button] public PartsOpened Open() => new();
        [Button] public object Ask() => new PartsUntold();
        [Button] public object AskTheBoss() => new PartsUntoldForTheBoss();
        [Searchable(typeof(PartsSelector))] public string Chosen { get; set; } = "";
        [Searchable(typeof(PartsUsual))] public string Usual { get; set; } = "";
    }

    public class PartsPart : PartsPiece
    {
        public PartsDeep Deep { get; set; } = new();
    }

    public class PartsDeep : PartsPiece
    {
        public PartsPart? Back { get; set; }
    }

    public class PartsFilters : PartsPiece
    {
        public PartsRange Range { get; set; } = new();
    }

    public class PartsLine : PartsPiece;
    public class PartsShared : PartsPiece;
    public class PartsKept : PartsPiece;
    public class PartsInnerrow : PartsPiece;
    public class PartsOpened : PartsPiece;
    public class PartsUntold : PartsPiece;
    [EyesOnly(Roles = ["boss"])] public class PartsUntoldForTheBoss : PartsPiece;
    public class PartsSelectorrow : PartsPiece;
    public class PartsUsualrow : PartsPiece;
    public class PartsNoFilters;

    public class PartsInner : Crud<PartsInnerrow>
    {
        public override IEnumerable<PartsInnerrow> Fetch(string? search) => [new() { Id = "7", Country = "SEVEN" }];
        public override PartsInnerrow? Get(string id) => Fetch(null).First();
        public override void Save(PartsInnerrow entity) { }
        public override void Delete(string id) { }
    }

    public class PartsSelector : Listing<PartsNoFilters, PartsSelectorrow>, ISelector<PartsSelectorrow>
    {
        public override ListingData<PartsSelectorrow> Search(SearchRequest request) => ListingData.Of(new PartsSelectorrow { Country = "SEVEN" });
        public SelectedItem Selected(PartsSelectorrow row) => new(row.Id, row.Country);
    }

    public class PartsUsual : Listing<PartsNoFilters, PartsUsualrow>, ISelector<PartsUsualrow>
    {
        public override ListingData<PartsUsualrow> Search(SearchRequest request) => ListingData.Of(new PartsUsualrow { Country = "SEVEN" });
        public SelectedItem Selected(PartsUsualrow row) => new(row.Id, row.Country);
    }

    public class PartsEditor : PartsPiece;
    public class PartsForm : PartsPiece;
    public class PartsRow : PartsPiece;
    public class PartsRange : PartsPiece;

    public class PartsDetailAdapter : PartsAdapter<PartsDetail>;
    public class PartsEditorAdapter : PartsAdapter<PartsEditor>;
    public class PartsFormAdapter : PartsAdapter<PartsForm>;
    public class PartsRowAdapter : PartsAdapter<PartsRow>;
    public class PartsFiltersAdapter : PartsAdapter<PartsFilters>;
    public class PartsPartAdapter : PartsAdapter<PartsPart>;
    public class PartsDeepAdapter : PartsAdapter<PartsDeep>;
    public class PartsLineAdapter : PartsAdapter<PartsLine>;
    public class PartsRangeAdapter : PartsAdapter<PartsRange>;
    public class PartsSharedAdapter : PartsAdapter<PartsShared>;
    public class PartsKeptAdapter : PartsAdapter<PartsKept>;
    public class PartsInnerrowAdapter : PartsAdapter<PartsInnerrow>;
    public class PartsOpenedAdapter : PartsAdapter<PartsOpened>;
    public class PartsUntoldAdapter : PartsAdapter<PartsUntold>;
    public class PartsUntoldForTheBossAdapter : PartsAdapter<PartsUntoldForTheBoss>;
    public class PartsSelectorrowAdapter : PartsAdapter<PartsSelectorrow>;

    public abstract class PartsLists : IListing<PartsRow>, IFilterable<PartsFilters>, INavigable<PartsDetail, string>,
        IEditable<PartsEditor, string>, ICreatable<PartsForm, string>
    {
        public ListingData<PartsRow> Search(SearchRequest request) => ListingData.Of(new PartsRow { Id = "7" });
        public PartsDetail View(string id) => new() { Id = "7" };
        public PartsEditor Edit(string id) => new() { Id = "7" };
        public string Save(PartsEditor editor) => "7";
        public PartsForm CreationForm() => new();
        public string Create(PartsForm form) => "7";
    }

    [UI("/parts-list")]
    public class PartsList : PartsLists;

    [UI("/parts-anyone")]
    public class PartsAnyone
    {
        public PartsShared Shared { get; set; } = new();
        [Searchable(typeof(PartsUsual))] public string Usual { get; set; } = "";
    }

    [UI("/parts-kept")]
    public class PartsKeptPage
    {
        public PartsKept Kept { get; set; } = new();
    }
}

namespace Mateu.Tests.PartsForARole
{
    public class PartsDetail : PartsPiece
    {
        public PartsPart Part { get; set; } = new();
        public List<PartsLine> Lines { get; set; } = [new()];
        public PartsShared Shared { get; set; } = new();
        public PartsKept Kept { get; set; } = new();
        [Subresource] public PartsInner? Inner { get; set; }
        [Button] public PartsOpened Open() => new();
        [Button] public object Ask() => new PartsUntold();
        [Button] public object AskTheBoss() => new PartsUntoldForTheBoss();
        [Searchable(typeof(PartsSelector))] public string Chosen { get; set; } = "";
        [Searchable(typeof(PartsUsual))] public string Usual { get; set; } = "";
    }

    public class PartsPart : PartsPiece
    {
        public PartsDeep Deep { get; set; } = new();
    }

    public class PartsDeep : PartsPiece
    {
        public PartsPart? Back { get; set; }
    }

    public class PartsFilters : PartsPiece
    {
        public PartsRange Range { get; set; } = new();
    }

    public class PartsLine : PartsPiece;
    public class PartsShared : PartsPiece;
    public class PartsKept : PartsPiece;
    public class PartsInnerrow : PartsPiece;
    public class PartsOpened : PartsPiece;
    public class PartsUntold : PartsPiece;
    [EyesOnly(Roles = ["boss"])] public class PartsUntoldForTheBoss : PartsPiece;
    public class PartsSelectorrow : PartsPiece;
    public class PartsUsualrow : PartsPiece;
    public class PartsNoFilters;

    public class PartsInner : Crud<PartsInnerrow>
    {
        public override IEnumerable<PartsInnerrow> Fetch(string? search) => [new() { Id = "7", Country = "SEVEN" }];
        public override PartsInnerrow? Get(string id) => Fetch(null).First();
        public override void Save(PartsInnerrow entity) { }
        public override void Delete(string id) { }
    }

    public class PartsSelector : Listing<PartsNoFilters, PartsSelectorrow>, ISelector<PartsSelectorrow>
    {
        public override ListingData<PartsSelectorrow> Search(SearchRequest request) => ListingData.Of(new PartsSelectorrow { Country = "SEVEN" });
        public SelectedItem Selected(PartsSelectorrow row) => new(row.Id, row.Country);
    }

    public class PartsUsual : Listing<PartsNoFilters, PartsUsualrow>, ISelector<PartsUsualrow>
    {
        public override ListingData<PartsUsualrow> Search(SearchRequest request) => ListingData.Of(new PartsUsualrow { Country = "SEVEN" });
        public SelectedItem Selected(PartsUsualrow row) => new(row.Id, row.Country);
    }

    public class PartsEditor : PartsPiece;
    public class PartsForm : PartsPiece;
    public class PartsRow : PartsPiece;
    public class PartsRange : PartsPiece;

    public class PartsDetailAdapter : PartsAdapter<PartsDetail>;
    public class PartsEditorAdapter : PartsAdapter<PartsEditor>;
    public class PartsFormAdapter : PartsAdapter<PartsForm>;
    public class PartsRowAdapter : PartsAdapter<PartsRow>;
    public class PartsFiltersAdapter : PartsAdapter<PartsFilters>;
    public class PartsPartAdapter : PartsAdapter<PartsPart>;
    public class PartsDeepAdapter : PartsAdapter<PartsDeep>;
    public class PartsLineAdapter : PartsAdapter<PartsLine>;
    public class PartsRangeAdapter : PartsAdapter<PartsRange>;
    public class PartsSharedAdapter : PartsAdapter<PartsShared>;
    public class PartsKeptAdapter : PartsAdapter<PartsKept>;
    public class PartsInnerrowAdapter : PartsAdapter<PartsInnerrow>;
    public class PartsOpenedAdapter : PartsAdapter<PartsOpened>;
    public class PartsUntoldAdapter : PartsAdapter<PartsUntold>;
    public class PartsUntoldForTheBossAdapter : PartsAdapter<PartsUntoldForTheBoss>;
    public class PartsSelectorrowAdapter : PartsAdapter<PartsSelectorrow>;

    public abstract class PartsLists : IListing<PartsRow>, IFilterable<PartsFilters>, INavigable<PartsDetail, string>,
        IEditable<PartsEditor, string>, ICreatable<PartsForm, string>
    {
        public ListingData<PartsRow> Search(SearchRequest request) => ListingData.Of(new PartsRow { Id = "7" });
        public PartsDetail View(string id) => new() { Id = "7" };
        public PartsEditor Edit(string id) => new() { Id = "7" };
        public string Save(PartsEditor editor) => "7";
        public PartsForm CreationForm() => new();
        public string Create(PartsForm form) => "7";
    }

    [UI("/parts-role"), EyesOnly(Roles = ["boss"])]
    public class PartsList : PartsLists;

    [UI("/parts-role-anyone")]
    public class PartsAnyone
    {
        public PartsShared Shared { get; set; } = new();
        [Searchable(typeof(PartsUsual))] public string Usual { get; set; } = "";
    }

    [UI("/parts-role-kept")]
    public class PartsKeptPage
    {
        public PartsKept Kept { get; set; } = new();
    }
}
