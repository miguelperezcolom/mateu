using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary><see cref="IUploadEnabled"/>'s Import: whether a listing offers it, and the method its
/// <c>process-import</c> action runs (Java's ImportActionRunner).</summary>
internal static class UploadImport
{
    public const string OpenAction = "import";
    public const string Action = "process-import";

    /// <summary>The method of <paramref name="type"/> implementing ProcessUpload (its gates are read off
    /// it); null when the type takes no uploads.</summary>
    public static MethodInfo? Method(Type type)
    {
        if (!typeof(IUploadEnabled).IsAssignableFrom(type) || type.IsInterface) return null;
        return type.GetInterfaceMap(typeof(IUploadEnabled)).TargetMethods[0];
    }

    /// <summary>Puts the Import button at <paramref name="at"/> when the view takes uploads and the
    /// caller may hand it one; null otherwise.</summary>
    public static ButtonDto? AddTo(Type type, List<ButtonDto> toolbar, List<ActionDto> actions, int at, Func<string, string> translate)
    {
        if (Method(type) is not { } method || !ActionGuard.Authorized(method.Find<EyesOnlyAttribute>())) return null;
        var button = new ButtonDto(translate("Import"), OpenAction);
        toolbar.Insert(at, button);
        actions.Add(new ActionDto(OpenAction, ValidationRequired: false));
        actions.Add(new ActionDto(Action, ValidationRequired: false));
        return button;
    }
}
