using Mateu.Uidl;

namespace Mateu.Tests;

public class WayExtra
{
    public string Note { get; set; } = "";
    [Button] public void Accept() => WaySheet.Did.Add("accept");
}

public abstract class WaySheet
{
    public static readonly List<string> Did = [];
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [RestOptions("http://127.0.0.1:18934/countries", Proxy = true)] public string Country { get; set; } = "";
    [RestOptions("http://127.0.0.1:18934/rooms/${state.id}", Proxy = true)] public string Room { get; set; } = "";
    public WayExtra Extra { get; set; } = new();
    [Button] public void Ring() => Did.Add("ring");
    [Button, RestAction("http://127.0.0.1:18934/call/${state.id}", Proxy = true)] public void Call() { }
}

/// <summary>A list with one record.</summary>
public abstract class WaySheets<T> : Crud<T>, IRestorable<string> where T : WaySheet, new()
{
    public override IEnumerable<T> Fetch(string? search) => [new() { Id = "7", Name = "SEVEN" }];
    public override T? Get(string id) => Fetch(null).FirstOrDefault(r => r.Id == id);
    public override void Save(T entity) => WaySheet.Did.Add("save " + entity.Id);
    public override void Delete(string id) => WaySheet.Did.Add("delete " + id);
    public void RestoreAllById(IReadOnlyList<string> ids) => WaySheet.Did.AddRange(ids.Select(id => "restore " + id));
}

public abstract class WayAdapter<T> : ComponentAdapter<T> where T : WaySheet, new()
{
    public override AdaptedView Adapt(T model) => new([], new Dictionary<string, object?> { ["id"] = model.Id }, Actions: ["ring"]);
    public override T Deserialize(IReadOnlyDictionary<string, object?> state) => new() { Id = state.GetValueOrDefault("id") as string ?? "" };
}

[UI("/ways-anyone")]
public class WaysAnyone
{
    public string Name { get; set; } = "Anyone";
}

[UI("/ways-other"), App("Other")]
public class WaysOther;

// open

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayOpenSheet : WaySheet;

public class WayOpenAdapter : WayAdapter<WayOpenSheet>;

[UI("/way-open")]
[Offline("ways-wayopen")]
public class WayOpenSheets : WaySheets<WayOpenSheet>;

[OfflineDataset("ways-wayopen", SyncDirection.Both)]
public class WayOpenSync() : CrudSyncSource<WayOpenSheet>(new WayOpenSheets());

// address

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayAddressSheet : WaySheet;

[UI("/way-address")]
[Offline("ways-wayaddress")]
public class WayAddressSheets : WaySheets<WayAddressSheet>;

[OfflineDataset("ways-wayaddress", SyncDirection.Both)]
public class WayAddressSync() : CrudSyncSource<WayAddressSheet>(new WayAddressSheets());

// record address

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayRecordSheet : WaySheet;

[UI("/way-record")]
[Offline("ways-wayrecord")]
public class WayRecordSheets : WaySheets<WayRecordSheet>;

[OfflineDataset("ways-wayrecord", SyncDirection.Both)]
public class WayRecordSync() : CrudSyncSource<WayRecordSheet>(new WayRecordSheets());

// address for a new one

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayNewSheet : WaySheet;

[UI("/way-new")]
[Offline("ways-waynew")]
public class WayNewSheets : WaySheets<WayNewSheet>;

[OfflineDataset("ways-waynew", SyncDirection.Both)]
public class WayNewSync() : CrudSyncSource<WayNewSheet>(new WayNewSheets());

// role

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayRoleSheet : WaySheet;

[UI("/way-role")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-wayrole")]
public class WayRoleSheets : WaySheets<WayRoleSheet>;

[OfflineDataset("ways-wayrole", SyncDirection.Both)]
public class WayRoleSync() : CrudSyncSource<WayRoleSheet>(new WayRoleSheets());

// address, and an adapter draws its record

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayAddressAdaptedSheet : WaySheet;

public class WayAddressAdaptedAdapter : WayAdapter<WayAddressAdaptedSheet>;

[UI("/way-addressadapted")]
[Offline("ways-wayaddressadapted")]
public class WayAddressAdaptedSheets : WaySheets<WayAddressAdaptedSheet>;

[OfflineDataset("ways-wayaddressadapted", SyncDirection.Both)]
public class WayAddressAdaptedSync() : CrudSyncSource<WayAddressAdaptedSheet>(new WayAddressAdaptedSheets());

// record address, and an adapter draws its record

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayRecordAdaptedSheet : WaySheet;

public class WayRecordAdaptedAdapter : WayAdapter<WayRecordAdaptedSheet>;

[UI("/way-recordadapted")]
[Offline("ways-wayrecordadapted")]
public class WayRecordAdaptedSheets : WaySheets<WayRecordAdaptedSheet>;

[OfflineDataset("ways-wayrecordadapted", SyncDirection.Both)]
public class WayRecordAdaptedSync() : CrudSyncSource<WayRecordAdaptedSheet>(new WayRecordAdaptedSheets());

// role, and an adapter draws its record

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayRoleAdaptedSheet : WaySheet;

public class WayRoleAdaptedAdapter : WayAdapter<WayRoleAdaptedSheet>;

[UI("/way-roleadapted")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-wayroleadapted")]
public class WayRoleAdaptedSheets : WaySheets<WayRoleAdaptedSheet>;

[OfflineDataset("ways-wayroleadapted", SyncDirection.Both)]
public class WayRoleAdaptedSync() : CrudSyncSource<WayRoleAdaptedSheet>(new WayRoleAdaptedSheets());

// role, and the routes file gives its record an address for it

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayFileSheet : WaySheet;

[UI("/way-file")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-wayfile")]
public class WayFileSheets : WaySheets<WayFileSheet>;

[OfflineDataset("ways-wayfile", SyncDirection.Both)]
public class WayFileSync() : CrudSyncSource<WayFileSheet>(new WayFileSheets());

// role, and the routes file gives its record an open address

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayFileOpenSheet : WaySheet;

[UI("/way-fileopen")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-wayfileopen")]
public class WayFileOpenSheets : WaySheets<WayFileOpenSheet>;

[OfflineDataset("ways-wayfileopen", SyncDirection.Both)]
public class WayFileOpenSync() : CrudSyncSource<WayFileOpenSheet>(new WayFileOpenSheets());

// role, and a button of an open page answers its record

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayAnsweredSheet : WaySheet;

public class WayAnsweredAdapter : WayAdapter<WayAnsweredSheet>;

[UI("/way-answered")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-wayanswered")]
public class WayAnsweredSheets : WaySheets<WayAnsweredSheet>;

[OfflineDataset("ways-wayanswered", SyncDirection.Both)]
public class WayAnsweredSync() : CrudSyncSource<WayAnsweredSheet>(new WayAnsweredSheets());

[UI("/way-answered-mine")]
public class WayAnsweredMine
{
    public string Name { get; set; } = "Mine";
    [Button] public WayAnsweredSheet Mine() => new();
}

// role, and a button for that role answers its record

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayForTheRoleSheet : WaySheet;

public class WayForTheRoleAdapter : WayAdapter<WayForTheRoleSheet>;

[UI("/way-fortherole")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-wayfortherole")]
public class WayForTheRoleSheets : WaySheets<WayForTheRoleSheet>;

[OfflineDataset("ways-wayfortherole", SyncDirection.Both)]
public class WayForTheRoleSync() : CrudSyncSource<WayForTheRoleSheet>(new WayForTheRoleSheets());

[UI("/way-fortherole-mine")]
public class WayForTheRoleMine
{
    public string Name { get; set; } = "Mine";
    [Button, EyesOnly(Roles = ["boss"])] public WayForTheRoleSheet Mine() => new();
}

// role, and a method that is no button answers its record

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayNoButtonSheet : WaySheet;

public class WayNoButtonAdapter : WayAdapter<WayNoButtonSheet>;

[UI("/way-nobutton")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-waynobutton")]
public class WayNoButtonSheets : WaySheets<WayNoButtonSheet>;

[OfflineDataset("ways-waynobutton", SyncDirection.Both)]
public class WayNoButtonSync() : CrudSyncSource<WayNoButtonSheet>(new WayNoButtonSheets());

[UI("/way-nobutton-mine")]
public class WayNoButtonMine
{
    public string Name { get; set; } = "Mine";
    public WayNoButtonSheet Mine() => new();
}

// role, and an open page shows its record

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayShownSheet : WaySheet;

public class WayShownAdapter : WayAdapter<WayShownSheet>;

[UI("/way-shown")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-wayshown")]
public class WayShownSheets : WaySheets<WayShownSheet>;

[OfflineDataset("ways-wayshown", SyncDirection.Both)]
public class WayShownSync() : CrudSyncSource<WayShownSheet>(new WayShownSheets());

[UI("/way-shown-mine")]
public class WayShownMine
{
    public string Name { get; set; } = "Mine";
    public WayShownSheet Mine { get; set; } = new();
}

// role, and an open list has its records

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayTwiceSheet : WaySheet;

public class WayTwiceAdapter : WayAdapter<WayTwiceSheet>;

[UI("/way-twice")]
[EyesOnly(Roles = ["boss"])]
[Offline("ways-waytwice")]
public class WayTwiceSheets : WaySheets<WayTwiceSheet>;

[OfflineDataset("ways-waytwice", SyncDirection.Both)]
public class WayTwiceSync() : CrudSyncSource<WayTwiceSheet>(new WayTwiceSheets());

[UI("/way-twice-other")]
public class WayTwiceOther : WaySheets<WayTwiceSheet>
{
    public override IEnumerable<WayTwiceSheet> Fetch(string? search) => [];
}

// role of the page

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayInPageSheet : WaySheet;

public class WayInPageAdapter : WayAdapter<WayInPageSheet>;

[Offline("ways-wayinpage")]
public class WayInPageSheets : WaySheets<WayInPageSheet>;

[OfflineDataset("ways-wayinpage", SyncDirection.Both)]
public class WayInPageSync() : CrudSyncSource<WayInPageSheet>(new WayInPageSheets());

[UI("/way-inpage")]
[EyesOnly(Roles = ["boss"])]
public class WayInPagePage
{
    public string Name { get; set; } = "Page";
    [Subresource] public WayInPageSheets Sheets { get; set; } = new();
}

// address of the page

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayAtPageSheet : WaySheet;

public class WayAtPageAdapter : WayAdapter<WayAtPageSheet>;

[Offline("ways-wayatpage")]
public class WayAtPageSheets : WaySheets<WayAtPageSheet>;

[OfflineDataset("ways-wayatpage", SyncDirection.Both)]
public class WayAtPageSync() : CrudSyncSource<WayAtPageSheet>(new WayAtPageSheets());

[UI("/way-atpage")]
public class WayAtPagePage
{
    public string Name { get; set; } = "Page";
    [Subresource] public WayAtPageSheets Sheets { get; set; } = new();
}

// address of the page, and one of its own for the list

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayOwnTooSheet : WaySheet;

public class WayOwnTooAdapter : WayAdapter<WayOwnTooSheet>;

[Offline("ways-wayowntoo")]
public class WayOwnTooSheets : WaySheets<WayOwnTooSheet>;

[OfflineDataset("ways-wayowntoo", SyncDirection.Both)]
public class WayOwnTooSync() : CrudSyncSource<WayOwnTooSheet>(new WayOwnTooSheets());

[UI("/way-owntoo")]
public class WayOwnTooPage
{
    public string Name { get; set; } = "Page";
    [Subresource] public WayOwnTooSheets Sheets { get; set; } = new();
}

// role of the field

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayInFieldSheet : WaySheet;

public class WayInFieldAdapter : WayAdapter<WayInFieldSheet>;

[Offline("ways-wayinfield")]
public class WayInFieldSheets : WaySheets<WayInFieldSheet>;

[OfflineDataset("ways-wayinfield", SyncDirection.Both)]
public class WayInFieldSync() : CrudSyncSource<WayInFieldSheet>(new WayInFieldSheets());

[UI("/way-infield")]
public class WayInFieldPage
{
    public string Name { get; set; } = "Page";
    [Subresource] [EyesOnly(Roles = ["boss"])] public WayInFieldSheets Sheets { get; set; } = new();
}

// role of the app

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayInAppSheet : WaySheet;

public class WayInAppAdapter : WayAdapter<WayInAppSheet>;

[Offline("ways-wayinapp")]
public class WayInAppSheets : WaySheets<WayInAppSheet>;

[OfflineDataset("ways-wayinapp", SyncDirection.Both)]
public class WayInAppSync() : CrudSyncSource<WayInAppSheet>(new WayInAppSheets());

[UI("/way-inapp"), App("Way")]
[EyesOnly(Roles = ["boss"])]
public class WayInAppApp
{
    [MenuItem("Sheets")] public WayInAppSheets Sheets() => new();
}

// address of the app

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayAtAppSheet : WaySheet;

public class WayAtAppAdapter : WayAdapter<WayAtAppSheet>;

[Offline("ways-wayatapp")]
public class WayAtAppSheets : WaySheets<WayAtAppSheet>;

[OfflineDataset("ways-wayatapp", SyncDirection.Both)]
public class WayAtAppSync() : CrudSyncSource<WayAtAppSheet>(new WayAtAppSheets());

[UI("/way-atapp"), App("Way")]
public class WayAtAppApp
{
    [MenuItem("Sheets")] public WayAtAppSheets Sheets() => new();
}

// role of the menu entry

[RestData("http://127.0.0.1:18934/data/${state.id}", Proxy = true)]
public class WayInMenuSheet : WaySheet;

public class WayInMenuAdapter : WayAdapter<WayInMenuSheet>;

[Offline("ways-wayinmenu")]
public class WayInMenuSheets : WaySheets<WayInMenuSheet>;

[OfflineDataset("ways-wayinmenu", SyncDirection.Both)]
public class WayInMenuSync() : CrudSyncSource<WayInMenuSheet>(new WayInMenuSheets());

[UI("/way-inmenu"), App("Way")]
public class WayInMenuApp
{
    [MenuItem("Sheets"), EyesOnly(Roles = ["boss"])] public WayInMenuSheets Sheets() => new();
}
