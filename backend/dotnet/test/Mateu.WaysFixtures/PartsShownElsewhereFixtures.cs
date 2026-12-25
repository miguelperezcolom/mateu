using Mateu.Uidl;

// What a button of a list's record opens, and one open place shows too. Twice, as in PartsFixtures.cs.

namespace Mateu.Tests.Shown
{
    public class ShownRow : PartsPiece;
    public class ShownOfAMenu : PartsPiece;
    public class ShownOfAPage : PartsPiece;
    public class ShownOfAnotherList : PartsPiece;
    public class ShownParent : PartsPiece;
    public class ShownChildOfAPage : ShownParent;
    public class ShownNowhere : PartsPiece;

    public class ShownOfAMenuAdapter : PartsAdapter<ShownOfAMenu>;
    public class ShownOfAPageAdapter : PartsAdapter<ShownOfAPage>;
    public class ShownOfAnotherListAdapter : PartsAdapter<ShownOfAnotherList>;
    public class ShownChildOfAPageAdapter : PartsAdapter<ShownChildOfAPage>;
    public class ShownNowhereAdapter : PartsAdapter<ShownNowhere>;

    public class ShownDetail : PartsPiece
    {
        [Button] public ShownOfAMenu OpenOfAMenu() => new();
        [Button] public ShownOfAPage OpenOfAPage() => new();
        [Button] public ShownOfAnotherList OpenOfAnotherList() => new();
        [Button] public ShownParent OpenAParent() => new();
        [Button] public ShownNowhere OpenNowhere() => new();
    }

    [UI("/shown")]
    public class ShownList : IListing<ShownRow>, INavigable<ShownDetail, string>
    {
        public ListingData<ShownRow> Search(SearchRequest request) => ListingData.Of(new ShownRow { Id = "7" });
        public ShownDetail View(string id) => new() { Id = "7" };
    }

    [UI("/shown-another")]
    public class ShownAnother : IListing<ShownOfAnotherList>
    {
        public ListingData<ShownOfAnotherList> Search(SearchRequest request) => ListingData.Of(new ShownOfAnotherList { Id = "7" });
    }

    [UI("/shown-page")]
    public class ShownPage
    {
        public ShownOfAPage One { get; set; } = new();
        public ShownChildOfAPage Child { get; set; } = new();
    }

    [UI("/shown-menu"), App("Menu")]
    public class ShownMenu
    {
        [MenuItem("Entry")] public ShownOfAMenu Entry() => new();
    }
}

namespace Mateu.Tests.ShownForARole
{
    public class ShownRow : PartsPiece;
    public class ShownOfAMenu : PartsPiece;
    public class ShownOfAPage : PartsPiece;
    public class ShownOfAnotherList : PartsPiece;
    public class ShownParent : PartsPiece;
    public class ShownChildOfAPage : ShownParent;
    public class ShownNowhere : PartsPiece;

    public class ShownOfAMenuAdapter : PartsAdapter<ShownOfAMenu>;
    public class ShownOfAPageAdapter : PartsAdapter<ShownOfAPage>;
    public class ShownOfAnotherListAdapter : PartsAdapter<ShownOfAnotherList>;
    public class ShownChildOfAPageAdapter : PartsAdapter<ShownChildOfAPage>;
    public class ShownNowhereAdapter : PartsAdapter<ShownNowhere>;

    public class ShownDetail : PartsPiece
    {
        [Button] public ShownOfAMenu OpenOfAMenu() => new();
        [Button] public ShownOfAPage OpenOfAPage() => new();
        [Button] public ShownOfAnotherList OpenOfAnotherList() => new();
        [Button] public ShownParent OpenAParent() => new();
        [Button] public ShownNowhere OpenNowhere() => new();
    }

    [UI("/shown-role"), EyesOnly(Roles = ["boss"])]
    public class ShownList : IListing<ShownRow>, INavigable<ShownDetail, string>
    {
        public ListingData<ShownRow> Search(SearchRequest request) => ListingData.Of(new ShownRow { Id = "7" });
        public ShownDetail View(string id) => new() { Id = "7" };
    }

    [UI("/shown-role-another")]
    public class ShownAnother : IListing<ShownOfAnotherList>
    {
        public ListingData<ShownOfAnotherList> Search(SearchRequest request) => ListingData.Of(new ShownOfAnotherList { Id = "7" });
    }

    [UI("/shown-role-page")]
    public class ShownPage
    {
        public ShownOfAPage One { get; set; } = new();
        public ShownChildOfAPage Child { get; set; } = new();
    }

    [UI("/shown-role-menu"), App("Menu")]
    public class ShownMenu
    {
        [MenuItem("Entry")] public ShownOfAMenu Entry() => new();
    }
}
