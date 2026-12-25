using Mateu.Uidl;

namespace Mateu.Tests;

public class SharedRoom : WaySheet;

[Offline("shared-rooms")]
public class FrontOfflineRooms : WaySheets<SharedRoom>;

[Offline("shared-rooms")]
public class BackOfflineRooms : WaySheets<SharedRoom>;

[UI("/offline-front"), App("Front")]
public class OfflineFront
{
    [MenuItem("Rooms")] public FrontOfflineRooms Rooms() => new();
}

[UI("/offline-back"), App("Back")]
public class OfflineBack
{
    [MenuItem("Rooms")] public BackOfflineRooms Rooms() => new();
}

/// <summary>Shows none of the lists.</summary>
[UI("/offline-other"), App("Other")]
public class OfflineOther;

[OfflineDataset("shared-rooms", SyncDirection.Both)]
public class SharedRoomsSync() : CrudSyncSource<SharedRoom>(new FrontOfflineRooms());
