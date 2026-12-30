namespace Mateu.Uidl;

/// <summary>A view that takes an uploaded file: a listing gets an Import button. The renderer sends the
/// picked file to the app's <c>/upload</c> endpoint and hands its answer to <see cref="ProcessUpload"/> as
/// the file id. What it returns is the answer of the action, as of any other (Java's
/// <c>UploadEnabled</c>).</summary>
public interface IUploadEnabled
{
    object? ProcessUpload(string? fileId);
}
