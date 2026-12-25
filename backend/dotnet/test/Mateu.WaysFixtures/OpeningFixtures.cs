using Mateu.Uidl;

// What a list and a page hold, each loading by the id the request says. Twice, as in PartsFixtures.cs.

namespace Mateu.Tests
{
    public abstract class OpeningLoads : IPostHydrationHandler
    {
        public string Id { get; set; } = "";
        public string Told { get; set; } = "";
        public void OnHydrated() { WaySheet.Did.Add("read"); Told = $"TOLD-{Id}"; }
        [Button] public void Ring() { }
    }

    /// <summary>Makes a class one that the application gives, and draws it with what it loads.</summary>
    public abstract class OpeningAdapter<T> : ComponentAdapter<T> where T : OpeningLoads, new()
    {
        public override AdaptedView Adapt(T model) => new([], new Dictionary<string, object?> { ["told"] = model.Told }, Actions: ["ring"]);
        public override T Deserialize(IReadOnlyDictionary<string, object?> state)
        {
            var model = new T { Id = state.GetValueOrDefault("id") as string ?? "" };
            model.OnHydrated();
            return model;
        }
    }
}

namespace Mateu.Tests.Opening
{
    public class OpeningOfTheDetail : OpeningLoads;
    public class OpeningNested : OpeningLoads;
    public class OpeningOfThePage : OpeningLoads;
    public class OpeningOfThePageToo : OpeningLoads;
    [EyesOnly(Roles = ["boss"])] public class OpeningOfThePageForTheBoss : OpeningLoads;
    public class OpeningDialog : OpeningLoads;
    public class OpeningInnerRow : OpeningLoads;

    public class OpeningInner : Crud<OpeningInnerRow>
    {
        public override IEnumerable<OpeningInnerRow> Fetch(string? search) { WaySheet.Did.Add("rows"); return [new()]; }
        public override OpeningInnerRow? Get(string id) { WaySheet.Did.Add("get"); return new() { Id = id }; }
        public override void Save(OpeningInnerRow entity) { }
        public override void Delete(string id) { }
    }

    public class OpeningDetail : OpeningLoads
    {
        public OpeningOfTheDetail Lazy { get; set; } = new();
        public OpeningNested Nested { get; set; } = new();
        [Subresource] public OpeningInner? Inner { get; set; }
        [Button] public OpeningDialog Open() => new();
    }

    public class OpeningRow : PartsPiece;

    [UI("/opening")]
    public class OpeningList : IListing<OpeningRow>, INavigable<OpeningDetail, string>
    {
        public ListingData<OpeningRow> Search(SearchRequest request) => ListingData.Of(new OpeningRow { Id = "7" });
        public OpeningDetail View(string id) => new() { Id = "7" };
    }

    [UI("/opening-page")]
    public class OpeningPage
    {
        public OpeningOfThePage Lazy { get; set; } = new();
        public OpeningOfThePageForTheBoss Own { get; set; } = new();
        public OpeningOfThePageToo Nested { get; set; } = new();
    }

    /// <summary>What the detail holds, and its button opens, for whoever its file lets see it.</summary>
    public class OpeningHolder
    {
        public OpeningNested Nested { get; set; } = new();
        [Button] public OpeningDialog Open() => new();
    }

    [EyesOnly(Roles = ["boss"])]
    public class OpeningListForTheBoss : Crud<OpeningInnerRow>
    {
        public override IEnumerable<OpeningInnerRow> Fetch(string? search) { WaySheet.Did.Add("rows"); return [new()]; }
        public override OpeningInnerRow? Get(string id) { WaySheet.Did.Add("get"); return new() { Id = id }; }
        public override void Save(OpeningInnerRow entity) { }
        public override void Delete(string id) { }
    }

    public abstract class OpeningHolds
    {
        public OpeningOfThePageForTheBoss Form { get; set; } = new();
        [Subresource] public OpeningListForTheBoss? List { get; set; }
    }

    [UI("/opening-by-address")] public class OpeningByAddress : OpeningHolds;

    [UI("/opening-by-role"), EyesOnly(Roles = ["boss"])] public class OpeningByItsRole : OpeningHolds;

    public class OpeningNestedAdapter : OpeningAdapter<OpeningNested>;
    public class OpeningDialogAdapter : OpeningAdapter<OpeningDialog>;
    public class OpeningOfThePageTooAdapter : OpeningAdapter<OpeningOfThePageToo>;
}

namespace Mateu.Tests.OpeningForARole
{
    public class RoleOpeningOfTheDetail : OpeningLoads;
    public class RoleOpeningNested : OpeningLoads;
    public class RoleOpeningOfThePage : OpeningLoads;
    public class RoleOpeningOfThePageToo : OpeningLoads;
    public class RoleOpeningDialog : OpeningLoads;
    public class RoleOpeningInnerRow : OpeningLoads;

    public class RoleOpeningInner : Crud<RoleOpeningInnerRow>
    {
        public override IEnumerable<RoleOpeningInnerRow> Fetch(string? search) { WaySheet.Did.Add("rows"); return [new()]; }
        public override RoleOpeningInnerRow? Get(string id) { WaySheet.Did.Add("get"); return new() { Id = id }; }
        public override void Save(RoleOpeningInnerRow entity) { }
        public override void Delete(string id) { }
    }

    public class RoleOpeningDetail : OpeningLoads
    {
        public RoleOpeningOfTheDetail Lazy { get; set; } = new();
        public RoleOpeningNested Nested { get; set; } = new();
        [Subresource] public RoleOpeningInner? Inner { get; set; }
        [Button] public RoleOpeningDialog Open() => new();
    }

    public class RoleOpeningRow : PartsPiece;

    [UI("/opening"), EyesOnly(Roles = ["boss"])]
    public class RoleOpeningList : IListing<RoleOpeningRow>, INavigable<RoleOpeningDetail, string>
    {
        public ListingData<RoleOpeningRow> Search(SearchRequest request) => ListingData.Of(new RoleOpeningRow { Id = "7" });
        public RoleOpeningDetail View(string id) => new() { Id = "7" };
    }

    [UI("/opening-page")]
    public class RoleOpeningPage
    {
        public RoleOpeningOfThePage Lazy { get; set; } = new();
        public RoleOpeningOfThePageToo Nested { get; set; } = new();
    }

    /// <summary>What the detail holds, and its button opens, for whoever its file lets see it.</summary>
    public class RoleOpeningHolder
    {
        public RoleOpeningNested Nested { get; set; } = new();
        [Button] public RoleOpeningDialog Open() => new();
    }

    public class RoleOpeningNestedAdapter : OpeningAdapter<RoleOpeningNested>;
    public class RoleOpeningDialogAdapter : OpeningAdapter<RoleOpeningDialog>;
    public class RoleOpeningOfThePageTooAdapter : OpeningAdapter<RoleOpeningOfThePageToo>;
}
