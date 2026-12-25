using Mateu.Uidl;

// The two lists of conformance/who-sees-what/two-lists.json. A role is written on the class, and one server has them
// all, so there is a pair for each: neither, the first, the second or both for a role.

namespace Mateu.Tests.TwoLists
{
    public class TwoRow : PartsPiece;
    public class TwoNested : PartsPiece;
    public class TwoOpened : PartsPiece;
    public class TwoInnerrow : PartsPiece;
    public class TwoNestedAdapter : PartsAdapter<TwoNested>;
    public class TwoOpenedAdapter : PartsAdapter<TwoOpened>;
    public class TwoInnerrowAdapter : PartsAdapter<TwoInnerrow>;

    public class TwoInner : Crud<TwoInnerrow>
    {
        public override IEnumerable<TwoInnerrow> Fetch(string? search) => [new() { Id = "7", Country = "SEVEN" }];
        public override TwoInnerrow? Get(string id) => Fetch(null).First();
        public override void Save(TwoInnerrow entity) { }
        public override void Delete(string id) { }
    }

    public class TwoFirst : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    public class TwoSecond : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    [UI("/twolists-first")]
    public class TwoCrud : Crud<TwoFirst>
    {
        public override IEnumerable<TwoFirst> Fetch(string? search) => [new() { Id = "7" }];
        public override TwoFirst? Get(string id) => Fetch(null).First();
        public override void Save(TwoFirst entity) { }
        public override void Delete(string id) { }
    }

    [UI("/twolists-second")]
    public class TwoList : IListing<TwoRow>, INavigable<TwoSecond, string>
    {
        public ListingData<TwoRow> Search(SearchRequest request) => ListingData.Of(new TwoRow { Id = "7" });
        public TwoSecond View(string id) => new() { Id = "7" };
    }
}

namespace Mateu.Tests.TwoListsFirstForARole
{
    public class TwoRow : PartsPiece;
    public class TwoNested : PartsPiece;
    public class TwoOpened : PartsPiece;
    public class TwoInnerrow : PartsPiece;
    public class TwoNestedAdapter : PartsAdapter<TwoNested>;
    public class TwoOpenedAdapter : PartsAdapter<TwoOpened>;
    public class TwoInnerrowAdapter : PartsAdapter<TwoInnerrow>;

    public class TwoInner : Crud<TwoInnerrow>
    {
        public override IEnumerable<TwoInnerrow> Fetch(string? search) => [new() { Id = "7", Country = "SEVEN" }];
        public override TwoInnerrow? Get(string id) => Fetch(null).First();
        public override void Save(TwoInnerrow entity) { }
        public override void Delete(string id) { }
    }

    public class TwoFirst : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    public class TwoSecond : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    [UI("/twolistsfirstforarole-first"), EyesOnly(Roles = ["boss"])]
    public class TwoCrud : Crud<TwoFirst>
    {
        public override IEnumerable<TwoFirst> Fetch(string? search) => [new() { Id = "7" }];
        public override TwoFirst? Get(string id) => Fetch(null).First();
        public override void Save(TwoFirst entity) { }
        public override void Delete(string id) { }
    }

    [UI("/twolistsfirstforarole-second")]
    public class TwoList : IListing<TwoRow>, INavigable<TwoSecond, string>
    {
        public ListingData<TwoRow> Search(SearchRequest request) => ListingData.Of(new TwoRow { Id = "7" });
        public TwoSecond View(string id) => new() { Id = "7" };
    }
}

namespace Mateu.Tests.TwoListsSecondForARole
{
    public class TwoRow : PartsPiece;
    public class TwoNested : PartsPiece;
    public class TwoOpened : PartsPiece;
    public class TwoInnerrow : PartsPiece;
    public class TwoNestedAdapter : PartsAdapter<TwoNested>;
    public class TwoOpenedAdapter : PartsAdapter<TwoOpened>;
    public class TwoInnerrowAdapter : PartsAdapter<TwoInnerrow>;

    public class TwoInner : Crud<TwoInnerrow>
    {
        public override IEnumerable<TwoInnerrow> Fetch(string? search) => [new() { Id = "7", Country = "SEVEN" }];
        public override TwoInnerrow? Get(string id) => Fetch(null).First();
        public override void Save(TwoInnerrow entity) { }
        public override void Delete(string id) { }
    }

    public class TwoFirst : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    public class TwoSecond : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    [UI("/twolistssecondforarole-first")]
    public class TwoCrud : Crud<TwoFirst>
    {
        public override IEnumerable<TwoFirst> Fetch(string? search) => [new() { Id = "7" }];
        public override TwoFirst? Get(string id) => Fetch(null).First();
        public override void Save(TwoFirst entity) { }
        public override void Delete(string id) { }
    }

    [UI("/twolistssecondforarole-second"), EyesOnly(Roles = ["boss"])]
    public class TwoList : IListing<TwoRow>, INavigable<TwoSecond, string>
    {
        public ListingData<TwoRow> Search(SearchRequest request) => ListingData.Of(new TwoRow { Id = "7" });
        public TwoSecond View(string id) => new() { Id = "7" };
    }
}

namespace Mateu.Tests.TwoListsForARole
{
    public class TwoRow : PartsPiece;
    public class TwoNested : PartsPiece;
    public class TwoOpened : PartsPiece;
    public class TwoInnerrow : PartsPiece;
    public class TwoNestedAdapter : PartsAdapter<TwoNested>;
    public class TwoOpenedAdapter : PartsAdapter<TwoOpened>;
    public class TwoInnerrowAdapter : PartsAdapter<TwoInnerrow>;

    public class TwoInner : Crud<TwoInnerrow>
    {
        public override IEnumerable<TwoInnerrow> Fetch(string? search) => [new() { Id = "7", Country = "SEVEN" }];
        public override TwoInnerrow? Get(string id) => Fetch(null).First();
        public override void Save(TwoInnerrow entity) { }
        public override void Delete(string id) { }
    }

    public class TwoFirst : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    public class TwoSecond : PartsPiece
    {
        public TwoNested Nested { get; set; } = new();
        [Subresource] public TwoInner? Inner { get; set; }
        [Button] public TwoOpened Open() => new();
    }

    [UI("/twolistsforarole-first"), EyesOnly(Roles = ["boss"])]
    public class TwoCrud : Crud<TwoFirst>
    {
        public override IEnumerable<TwoFirst> Fetch(string? search) => [new() { Id = "7" }];
        public override TwoFirst? Get(string id) => Fetch(null).First();
        public override void Save(TwoFirst entity) { }
        public override void Delete(string id) { }
    }

    [UI("/twolistsforarole-second"), EyesOnly(Roles = ["boss"])]
    public class TwoList : IListing<TwoRow>, INavigable<TwoSecond, string>
    {
        public ListingData<TwoRow> Search(SearchRequest request) => ListingData.Of(new TwoRow { Id = "7" });
        public TwoSecond View(string id) => new() { Id = "7" };
    }
}
