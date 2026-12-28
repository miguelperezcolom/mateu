// Only release the room after explicit confirmation.
using Mateu.Uidl;

[UI("confirmations"), Title("Room 214")]
public class RoomRelease
{
    public string Guest { get; set; } = "Ada Lovelace";

    [Button("Release room"), ActionOptions(ConfirmationRequired = true,
        ConfirmationTitle = "Release room 214?",
        ConfirmationMessage = "Ada Lovelace's booking loses the room. This cannot be undone.",
        ConfirmationText = "Release it", ConfirmationDenialText = "Keep it")]
    public Message Release() => Message.Warning("Room 214 released");
}
