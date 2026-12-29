// Filter hotels by nightly price, opening date and board.
using Mateu.Uidl;

public enum Board { RoomOnly, Breakfast, HalfBoard, AllInclusive }
public record Hotel(string Name, decimal Price, DateOnly OpenedOn, Board Board);

public class Filters
{
    public NumberRange? Price { get; set; }
    public DateRange? OpenedOn { get; set; }
    public HashSet<Board>? Board { get; set; }
}

[UI("stereotype-ranges"), Title("Hotels")]
public class HotelFinder : IListing<Hotel>, IFilterable<Filters>
{
    static readonly List<Hotel> Hotels = [
        new("Sea Breeze", 89, DateOnly.Parse("2015-05-01"), Board.Breakfast),
        new("Old Town Inn", 65, DateOnly.Parse("1998-03-12"), Board.RoomOnly),
        new("Palm Resort", 210, DateOnly.Parse("2021-06-20"), Board.AllInclusive),
        new("Harbour View", 140, DateOnly.Parse("2010-09-09"), Board.HalfBoard),
        new("Mountain Lodge", 120, DateOnly.Parse("2005-11-30"), Board.HalfBoard),
    ];

    public ListingData<Hotel> Search(SearchRequest request)
    {
        var f = request.Filters<Filters>() ?? new Filters();
        return ListingData.From(Hotels.Where(h => (f.Price?.Contains(h.Price) ?? true)
            && (f.OpenedOn?.Contains(h.OpenedOn) ?? true)
            && (f.Board is not { Count: > 0 } || f.Board.Contains(h.Board))));
    }
}
