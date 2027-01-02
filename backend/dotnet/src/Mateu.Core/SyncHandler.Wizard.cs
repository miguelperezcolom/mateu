using System.ComponentModel.DataAnnotations;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Wizard navigation (Java: WizardActionDispatcher).
internal sealed partial class SyncHandler
{
    private UIIncrementDto HandleWizard(Type type, RunActionRqDto rq)
    {
        var wizard = Activator.CreateInstance(type)!;
        BindState(wizard, rq.ComponentState);
        // A list field of the current step: its row-editing actions answer on the wizard state
        // (which carries __step, so the wizard stays on its step).
        if (FieldCrudTarget(type, rq.ActionId) is { } fieldCrud)
            return HandleFieldCrud(fieldCrud.Property, fieldCrud.FieldId, fieldCrud.Suffix, rq);
        var step = StepOf(rq);
        var total = ReflectionMapper.EditableProperties(type)
            .Select(p => p.Find<StepAttribute>()?.Step ?? 1).DefaultIfEmpty(1).Max();
        // the component's route is the one the request consumed, as for any routed view (Java's
        // wire; SyncHandler.Contract's MapView)
        var route = rq.ConsumedRoute ?? "_empty";

        if (NamesNestedLookup(rq.ActionId))
            return NestedLookup(wizard, wizard, rq, ReflectionMapper.EditableProperties(type)
                .Where(p => (p.Find<StepAttribute>()?.Step ?? 1) == step));

        if (rq.ActionId?.StartsWith("search-", StringComparison.Ordinal) == true) return FieldSearch(wizard, rq);
        if (rq.ActionId?.StartsWith("codesearch-", StringComparison.Ordinal) == true) return FieldCodeSearch(type, rq);

        // A completed run (the result step of a CompletionActionLabel wizard) is final: no way
        // back into it, no second completion — even if the wire names back/next anyway.
        var w = (Wizard)wizard;
        var resultStep = w.CompletionActionLabel is not null;
        var finished = string.Equals(StateString(GetState(rq.ComponentState, "__completed")), "true", StringComparison.OrdinalIgnoreCase);
        var completed = (resultStep && step >= total) || finished;
        // A Draftable wizard opened afresh (no position in the state yet) resumes on the step the
        // user left (the Redwood guided-process resumeStepId) — never on a result step.
        if (string.IsNullOrEmpty(rq.ActionId) && !rq.ComponentState.ContainsKey("__step")
            && wizard is IDraftable resumable && resumable.ResumeStep() is { } resume
            && resume >= 1 && resume <= (resultStep ? total - 1 : total))
            step = resume;
        // The completion's target step: the result step, or past the last step for a classic Finish.
        var completionTarget = resultStep ? total : total + 1;
        // the completion button names the wizard's CompletionActionId: on the completion step it
        // moves forward exactly like "next" (which stays accepted there)
        var actionId = resultStep && w.CompletionActionId != "next" && rq.ActionId == w.CompletionActionId
                       && step == WizardBranching.Completing(w, total)
            ? "next"
            : rq.ActionId;
        // A step is left forward only with its required fields filled in: the browser checks them
        // first (Next and the completion are validationRequired) and the server checks them again —
        // the browser is neither trusted nor the only client (Java's
        // WizardActionDispatcher.requiredMissing).
        var forward = !completed && (actionId == "next"
            || (actionId == "complete" && w.CompletionAvailableFromStep is { } early && step >= early && step < total));
        if (forward && StepRequiredMissing(type, wizard, step) is { Count: > 0 } missing)
            return Error(_mapper.Translate("Fill in the required fields") + ": " + string.Join(", ", missing));
        switch (actionId)
        {
            case "back" or "next" or "goToStep" or "skip" or "complete" or "saveDraft" or "saveAndClose" when completed: break;
            // branching (Wizard.StepApplies): the steps that do not apply are skipped both ways
            case "back" when WizardBranching.Previous(w, step, total) is { } previous:
                if (w.BeforeStepNavigate(step, previous) is { } backVeto) return Vetoed(type, w, backVeto, route, step, total, rq);
                step = previous;
                break;
            case "next" when !resultStep && WizardBranching.Next(w, step, total) is null:
                if (w.BeforeStepNavigate(step, completionTarget) is { } finishVeto) return Vetoed(type, w, finishVeto, route, step, total, rq);
                return Completed(type, w, route, step, rq);
            case "next":
                // the completing step moves on to the result step
                var next = WizardBranching.Next(w, step, total) ?? total;
                if (w.BeforeStepNavigate(step, next) is { } nextVeto) return Vetoed(type, w, nextVeto, route, step, total, rq);
                if (resultStep && step == WizardBranching.Completing(w, total) && w.StreamedCompletion() is { } nextRun)
                    return StreamCompletion(nextRun, type, w, route, total, rq);
                w.OnNext(step, next);
                if (resultStep && step == WizardBranching.Completing(w, total) && AnswersCompletion(w))
                    return Completed(type, w, route, next, rq);
                step = next;
                break;
            // "Skip" (Wizard.StepSkippable + WizardDisplay.Skip): moves on WITHOUT requiring the
            // step — never from the completion step, and not when the skip is Off/Disabled (a
            // disabled affordance cannot be forced from the client either).
            case "skip" when WizardBranching.Next(w, step, total) is { } skipTo && w.StepSkippable(step)
                             && w.Display.Skip.Enabled():
                if (w.BeforeStepNavigate(step, skipTo) is { } skipVeto) return Vetoed(type, w, skipVeto, route, step, total, rq);
                w.OnNext(step, skipTo);
                step = skipTo;
                break;
            // Early completion (CompletionAvailableFromStep): offered beside Next from that step on.
            case "complete" when w.CompletionAvailableFromStep is { } from && step >= from && step < total:
                if (w.BeforeStepNavigate(step, completionTarget) is { } completeVeto)
                    return Vetoed(type, w, completeVeto, route, step, total, rq);
                if (!resultStep) return Completed(type, w, route, step, rq);
                if (w.StreamedCompletion() is { } earlyRun) return StreamCompletion(earlyRun, type, w, route, total, rq);
                w.OnNext(step, total);
                if (AnswersCompletion(w)) return Completed(type, w, route, total, rq);
                step = total;
                break;
            // Drafts (IDraftable): the state is bound, never validated — a draft may be incomplete.
            case "saveDraft" or "saveAndClose" when wizard is IDraftable draftable:
                var toggle = rq.ActionId == "saveDraft" ? w.Display.SaveDraft : w.Display.SaveAndClose;
                if (!toggle.Enabled()) break;
                var saved = draftable.SaveDraft();
                if (rq.ActionId == "saveDraft") return MapResult(saved ?? new Message("Draft saved"), rq);
                return MapResult(ClosingAnswer(saved as Message ?? new Message("Draft saved"),
                    draftable.CloseDraft()), rq);
            // The drawer step pager's jump-to-step: `_stepId` = the bullet id "step-N"; jump only
            // BACKWARD (to an already-visited step) so we never skip a step's validation forward.
            case "goToStep" when GoToStepTarget(rq) is { } t && t >= 1 && t < step
                                 && WizardBranching.Applies(w, t, total):
                if (w.BeforeStepNavigate(step, t) is { } jumpVeto) return Vetoed(type, w, jumpVeto, route, step, total, rq);
                step = t;
                break;
            // a method of the wizard: one of its page's buttons, of its triggers or of the buttons the step draws
            default:
                if (WizardMethod(type, w, actionId, step) is not { } method) break;
                ActionGuard.EnsureMayInvoke(type, method, actionId!, w, rq);
                return WizardAnswer(type, w, method.Invoke(w, BuildArguments(method, rq)), route, step, total, rq);
        }
        return FragmentResponse(_mapper.WizardTitleOf(type, w), _mapper.MapWizard(type, wizard, route, step, finished), rq);
    }

    /// <summary>A classic Finish (no result step): once it has only something good to say, the step stays on the
    /// screen with no buttons, so it cannot be completed again. Anything else is the completion's own answer.</summary>
    private UIIncrementDto Completed(Type type, Wizard w, string route, int step, RunActionRqDto rq)
    {
        var result = w.Completion();
        var said = result is null ? [] : result is IEnumerable<object> many ? many.ToList() : [result];
        // done: nothing, a message that is no error or the wizard itself, with nothing else to look at first (a
        // dialog, a page, an error). Commands and routes go along with it
        var done = said.Count == 0 || said.Any(s => ReferenceEquals(s, w) || s is Message { Variant: not MessageVariant.Error });
        if (!done || !said.All(s => ReferenceEquals(s, w) || s is Message { Variant: not MessageVariant.Error } or UICommandDto or Uri))
            return MapResult(result, rq);
        var page = FragmentResponse(_mapper.WizardTitleOf(type, w), _mapper.MapWizard(type, w, route, step, finished: true), rq);
        var rest = said.Where(s => !ReferenceEquals(s, w)).ToList();
        if (rest.Count == 0) return page;
        // something is said with it: the page did not change its name (Java's wire)
        page = page with { Commands = page.Commands.Where(c => c.Type != "SetWindowTitle").ToList() };
        var answered = MapResult(rest, rq);
        return page with { Messages = [.. page.Messages, .. answered.Messages], Commands = [.. page.Commands, .. answered.Commands] };
    }

    /// <summary>Whether the wizard says what its completion answers (an overridden <see cref="Wizard.Completion"/>):
    /// a wizard with a result step then lands on it with that answer, as a result-less one does.</summary>
    private static bool AnswersCompletion(Wizard w) =>
        w.GetType().GetMethod(nameof(Wizard.Completion), Type.EmptyTypes)!.DeclaringType != typeof(Wizard);

    private static MethodInfo? WizardMethod(Type type, Wizard wizard, string? actionId, int step)
    {
        if (string.IsNullOrEmpty(actionId) || actionId is "next" or "back" or "goToStep" or "skip" or "complete"
                or "saveDraft" or "saveAndClose" || actionId == wizard.CompletionActionId)
            return null;
        if (ActionGuard.ResolveAction(type, wizard, actionId, null) is { } declared) return declared;
        var onStep = ReflectionMapper.EditableProperties(type).Where(p => (p.Find<StepAttribute>()?.Step ?? 1) == step);
        return ReflectionMapper.StepButtonIds(wizard, onStep).Contains(actionId) && ActionGuard.HandlesTreeAction(type, actionId)
            ? ActionGuard.RowMethod(type, actionId)
            : null;
    }

    /// <summary>What BeforeStepNavigate answered instead of moving: the wizard itself (alone or among others) is
    /// drawn again with its new state; anything else is the answer as it is, so a message leaves the screen as the
    /// user has it (Java's WizardActionDispatcher).</summary>
    private UIIncrementDto Vetoed(Type type, Wizard w, object veto, string route, int step, int total, RunActionRqDto rq) =>
        ReferenceEquals(veto, w) || (veto is IEnumerable<object> many && many.Any(item => ReferenceEquals(item, w)))
            ? WizardAnswer(type, w, veto, route, step, total, rq)
            : MapResult(veto, rq);

    /// <summary>What a method of the wizard answered, on the wizard: nothing or the wizard itself redraws it with
    /// its new state, a Message is said over it (Java's WizardActionDispatcher).</summary>
    private UIIncrementDto WizardAnswer(Type type, Wizard w, object? result, string route, int step, int total,
        RunActionRqDto rq)
    {
        UIIncrementDto Redrawn() => FragmentResponse(_mapper.WizardTitleOf(type, w),
            _mapper.MapWizard(type, w, route, step), rq);

        if (result is null || ReferenceEquals(result, w)) return Redrawn();
        var items = result is IEnumerable<object> many ? many.ToList() : [result];
        var rest = items.Where(item => !ReferenceEquals(item, w)).ToList();
        var onlyMessages = rest.All(item => item is Message);
        if (!onlyMessages && rest.Count == items.Count) return MapResult(result, rq);
        var page = Redrawn();
        // only messages: the page did not change its name
        if (rest.Count == items.Count) page = page with { Commands = page.Commands.Where(c => c.Type != "SetWindowTitle").ToList() };
        var said = MapResult(rest, rq);
        return page with
        {
            Messages = [.. page.Messages, .. said.Messages],
            Commands = [.. page.Commands, .. said.Commands],
        };
    }

    /// <summary>The labels of the step's required fields left empty — only the ones the caller sees
    /// and can edit (a locked field carries no constraint).</summary>
    private List<string> StepRequiredMissing(Type type, object wizard, int step) =>
        ReflectionMapper.EditableProperties(type)
            .Where(p => (p.Find<StepAttribute>()?.Step ?? 1) == step && p.Find<RequiredAttribute>() is not null)
            .Where(p => p.Find<HiddenAttribute>() is null && ReadableValues.MayRead(p)
                        && ReflectionMapper.IsEditable(type, p))
            .Where(p => p.GetValue(wizard) switch
            {
                null => true,
                string text => string.IsNullOrWhiteSpace(text),
                System.Collections.ICollection items => items.Count == 0,
                _ => false,
            })
            .Select(p => _mapper.Translate(p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name)))
            .ToList();

    /// <summary>The answer of "Save and close" (mirrors Java's WizardActionDispatcher.closingAnswer):
    /// the page is marked clean, then what CloseDraft returned decides the rest. Only a route
    /// (string / Uri) navigates; null lands on "/"; a Message is shown INSTEAD of the default toast
    /// and the default landing applies; a UI command or anything else is applied as such — it is
    /// never turned into a URL.</summary>
    internal static List<object> ClosingAnswer(Message defaultToast, object? close)
    {
        var answer = new List<object> { close as Message ?? defaultToast, UICommandDto.MarkAsClean() };
        switch (close)
        {
            case null or Message:
                answer.Add(UICommandDto.NavigateTo("/"));
                break;
            case string route:
                answer.Add(UICommandDto.NavigateTo(route));
                break;
            case Uri uri:
                answer.Add(UICommandDto.NavigateTo(uri.OriginalString));
                break;
            case IEnumerable<object> many:
                answer.AddRange(many);
                break;
            default:
                answer.Add(close);
                break;
        }
        return answer;
    }

    /// <summary>A streamed completion (Java's WizardActionDispatcher on a Flux): the task's progress
    /// is not the answer, it is the way to it — once it is over the wizard lands on its result
    /// step, built then; a task reporting an error stays on the step.</summary>
    private UIIncrementDto StreamCompletion(LongTaskRun run, Type type, Wizard w, string route, int total,
        RunActionRqDto rq) =>
        ParkStream(Then(run, () => FragmentResponse(_mapper.WizardTitleOf(type, w),
            _mapper.MapWizard(type, w, route, total), rq)), rq);

    private static int? GoToStepTarget(RunActionRqDto rq)
    {
        if (!rq.Parameters.TryGetValue("_stepId", out var v)) return null;
        var s = v is JsonElement { ValueKind: JsonValueKind.String } je ? je.GetString() : v?.ToString();
        return s is not null && s.StartsWith("step-") && int.TryParse(s.AsSpan(5), out var n) ? n : null;
    }

    private static int StepOf(RunActionRqDto rq) =>
        rq.ComponentState.TryGetValue("__step", out var v) && v is JsonElement { ValueKind: JsonValueKind.Number } el
            ? el.GetInt32() : 1;
}
