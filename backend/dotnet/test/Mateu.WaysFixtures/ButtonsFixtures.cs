using Mateu.Uidl;

// Forms that only what a list's own actions answer leads to, and the pages that may show one of them too.

namespace Mateu.Tests.Buttons
{
    public class ButtonsWithin : OpeningLoads;
    public class ButtonsOfTheToolbar : OpeningLoads { public ButtonsWithin Held { get; set; } = new(); }
    public class ButtonsOfThePage : OpeningLoads;
    public class ButtonsOfAGroup : OpeningLoads;
    public class ButtonsOfARow : OpeningLoads;
    public class ButtonsOfTheRecord : OpeningLoads;
    public class ButtonsDetail : OpeningLoads;
    public class ButtonsRow : PartsPiece;

    public abstract class ButtonsPlain : IListing<ButtonsRow>, INavigable<ButtonsDetail, string>
    {
        public ListingData<ButtonsRow> Search(SearchRequest request) => ListingData.Of(new ButtonsRow { Id = "7" });
        public ButtonsDetail View(string id) => new();
    }

    public abstract class ButtonsList : ButtonsPlain
    {
        [ListToolbarButton] public ButtonsOfTheToolbar OnTheTicked(List<ButtonsRow> rows) => new();
        [Button] public ButtonsOfThePage OnThePage() => new();
        [GroupAction("Group")] public ButtonsOfAGroup OnAGroup(string value) => new();
        /// <summary>A column names it.</summary>
        public ButtonsOfARow OnARow(ButtonsRow row) => new();
        [ViewToolbarButton] public ButtonsOfTheRecord OnTheRecord() => new();
    }

    [UI("/buttons")] public class ButtonsBare : ButtonsList;
    [UI("/buttons"), EyesOnly(Roles = ["boss"])] public class ButtonsForTheBoss : ButtonsList;

    [UI("/buttons-holds")] public class ButtonsHoldsIt { public ButtonsOfTheToolbar Form { get; set; } = new(); }
    [UI("/buttons-answers")] public class ButtonsAnswersIt { [Button] public ButtonsOfTheToolbar Open() => new(); }
    [UI("/buttons-open-list")] public class ButtonsOpenList : ButtonsPlain { [ListToolbarButton] public ButtonsOfTheToolbar Open(List<ButtonsRow> rows) => new(); }
    public class ButtonsOtherDetail : OpeningLoads { [Button] public ButtonsOfTheToolbar Open() => new(); }
    [UI("/buttons-open-records")]
    public class ButtonsOpenRecords : IListing<ButtonsRow>, INavigable<ButtonsOtherDetail, string>
    {
        public ListingData<ButtonsRow> Search(SearchRequest request) => ListingData.Of(new ButtonsRow { Id = "7" });
        public ButtonsOtherDetail View(string id) => new();
    }

    public class ButtonsOfTheToolbarAdapter : OpeningAdapter<ButtonsOfTheToolbar>;
    public class ButtonsWithinAdapter : OpeningAdapter<ButtonsWithin>;
    public class ButtonsOfThePageAdapter : OpeningAdapter<ButtonsOfThePage>;
    public class ButtonsOfAGroupAdapter : OpeningAdapter<ButtonsOfAGroup>;
    public class ButtonsOfARowAdapter : OpeningAdapter<ButtonsOfARow>;
    public class ButtonsOfTheRecordAdapter : OpeningAdapter<ButtonsOfTheRecord>;
}
