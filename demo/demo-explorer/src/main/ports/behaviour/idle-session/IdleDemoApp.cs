// Warn after ten seconds and sign out after one idle minute.
using Mateu.Uidl;

[UI("desk"), Title("Leave the mouse and keyboard alone for 10 seconds"), ReadOnly]
public class Desk
{
    public string Hint { get; set; } = "A warning dialog appears and counts down; press 'Stay signed in' to keep going.";
}

[UI("idle-session"), App("Idle session demo", IdleTimeoutMinutes = 1, IdleWarningSeconds = 50,
    IdleSignOutUrl = "/behaviour/app/idle-session?signedOut=true")]
public class IdleDemoApp
{
    [MenuItem("Desk")] public Desk Desk() => new();
}
