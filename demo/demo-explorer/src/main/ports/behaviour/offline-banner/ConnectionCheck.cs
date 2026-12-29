// Ping the server again after reconnecting.
using Mateu.Uidl;

[UI("offline-banner"), Title("Talk to the server")]
public class ConnectionCheck
{
    [Button] public Message Ping() => new($"The server answered at {DateTime.UtcNow:HH:mm:ss}");
}
