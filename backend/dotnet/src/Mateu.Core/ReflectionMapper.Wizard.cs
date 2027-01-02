using System.ComponentModel.DataAnnotations;
using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Wizards (Java: Wizard + WizardButtonBuilder).
internal sealed partial class ReflectionMapper
{
    public ServerSideComponentDto MapWizard(Type type, object instance, string route, int step, bool finished = false)
    {
        var stepProps = EditableProperties(type)
            .Select(p => (p, step: p.Find<StepAttribute>()?.Step ?? 1))
            .ToList();
        var total = stepProps.Count == 0 ? 1 : stepProps.Max(x => x.step);
        var current = Math.Clamp(step, 1, total);
        var currentProps = stepProps.Where(x => x.step == current).Select(x => x.p).ToList();

        // Opt-in result step (Java's @WizardCompletionAction): the penultimate step's forward
        // button is the completion, the last step a read-only result with no navigation.
        var wizard = instance as Wizard;
        var completion = wizard?.CompletionActionLabel;
        var onResult = finished || (completion is not null && current == total);
        var fields = currentProps.Select(p => StepField(p, instance, readOnly: finished || (onResult && total > 1))).ToList();
        var title = WizardTitleOf(type, instance);
        ExpressionNames.Check(type);
        // The heading, progress, step form and buttons are laid out exactly as Java's
        // Wizard.component() (pinned by the conformance corpus, case "wizard").
        var titleText = Client(new TextMetadataDto(title) { Container = "h2" }, null, []) with { Style = "margin: 0;" };
        var progressStyle = type.Find<WizardProgressAttribute>()?.Style;
        // Branching (Wizard.StepApplies): the progress shows only the steps that apply.
        var shownSteps = Enumerable.Range(1, completion is not null && total > 1 ? total - 1 : total)
            .Where(i => WizardBranching.Applies(wizard, i, total)).ToList();
        var position = shownSteps.IndexOf(current) is var at && at >= 0 ? at : shownSteps.Count(i => i < current);
        StepDto Bullet(int i) => new($"step-{i}", wizard?.StepTitle(i) ?? $"Step {i}", null,
            i < current || onResult ? "done" : i == current ? "current" : "upcoming");
        // The progress shows the steps of the process; the result screen is none of them (Java's
        // Wizard.stepItems): with a completion the last step is left out, and its title travels
        // as ResultTitle for the renderer that shows the finished process as one more screen.
        var hasResult = completion is not null && total > 1;
        var plainTotal = shownSteps.Count;
        var resultTitle = hasResult ? wizard?.StepTitle(total) ?? $"Step {total}" : null;
        // "Step 1 of 3 · Guest" (Java's Wizard.progressText); on the result step, its name alone.
        string? ProgressText()
        {
            var stepName = wizard?.StepTitle(current);
            if (onResult && hasResult) return stepName;
            var step = T("Step {0} of {1}").Replace("{0}", $"{position + 1}").Replace("{1}", $"{plainTotal}");
            return string.IsNullOrWhiteSpace(stepName) ? step : $"{step} · {stepName}";
        }
        // [WizardProgress("steps")]: connected step bullets instead of the progress bar
        // (mirrors Java's @WizardProgress(WizardProgressStyle.STEPS)).
        var progress = progressStyle == "steps"
            ? Client(new ProgressStepsMetadataDto(shownSteps.Select(Bullet).ToList())
                { ResultTitle = resultTitle }, "fieldId", [])
                with { Style = "width: 100%;" }
            // Java's ProgressBar: value = the current step (1 on the first one), max = the steps
            // its text counts, full on the result step; which step of how many and its title as text.
            : Client(new ProgressBarMetadataDto(onResult ? plainTotal : position + 1)
                { Max = plainTotal, Text = ProgressText() }, null, []) with { Style = "width: 100%;" };
        // The current step's form: the regular section card of a form (Java's stepForm), under a
        // spacer Div.
        var card = Client(new DivMetadataDto(), null,
            // each step is its own form: its column count is inferred from the STEP's properties
            [SectionCard(null, fields, formType: type, props: currentProps,
                columnsOverride: FormColumnsInference.FormColumns(type, currentProps))]) with
            {
                Style = "width: 100%; margin-top: 1rem;",
            };
        // [WizardLayout]: the step body — the current step alone (default), under a read-only
        // recap of the completed steps ("accumulative") or as one accordion panel per step
        // ("accordion"), mirroring Java's Wizard.component(). The ports keep every step's fields
        // on the wizard itself, so the flattened-state field-name collision Java guards against
        // cannot happen here.
        var layoutMode = type.Find<WizardLayoutAttribute>()?.Mode ?? "steps";
        List<ComponentDto> body = layoutMode switch
        {
            "accordion" => [AccordionBody(type, instance, wizard, stepProps, total, current, fields)],
            "accumulative" => PreviousAnswers(instance, wizard, stepProps, total, current) is { } recap
                ? [recap, card]
                : [card],
            _ => [card],
        };
        // no Back on the first step: there is nowhere to go back to (Java's WizardButtonBuilder)
        // every wizard button is colour "normal" on the wire, like Java's (ButtonMapper's default)
        // [WizardLabels(Back, Next)] words the built-in buttons (Java's backLabel()/nextLabel())
        var labels = type.Find<WizardLabelsAttribute>();
        var backLabel = string.IsNullOrWhiteSpace(labels?.Back) ? T("Back") : T(labels!.Back);
        var nextWord = string.IsNullOrWhiteSpace(labels?.Next) ? T("Next") : T(labels!.Next);
        ComponentDto? back = WizardBranching.Previous(wizard, current, total) is not null
            ? Client(new ButtonMetadataDto(backLabel, "back") { Color = "normal" }, null, [])
            : null;
        var completing = completion is not null && current == WizardBranching.Completing(wizard, total);
        var streamsCompletion = completing && StreamsCompletion(wizard!);
        var nextLabel = completing ? completion!
            : WizardBranching.Next(wizard, current, total) is null ? "Finish" : nextWord;
        // the completion button dispatches the wizard's CompletionActionId (Java: the
        // @WizardCompletionAction method's name); "next" by default
        var nextId = completing ? wizard!.CompletionActionId : "next";
        var next = Client(new ButtonMetadataDto(nextLabel, nextId) { ButtonStyle = "primary", Color = "normal" }, null, []);
        // The transactional affordances (Java's WizardButtonBuilder), between Back and Next:
        // Skip on a skippable step, the draft buttons of an IDraftable wizard and the early
        // completion — each switchable through WizardDisplay (Off = absent, Disabled = inert).
        var barButtons = back is null ? new List<ComponentDto>() : [back];
        var extraActions = new List<ActionDto>();
        if (!onResult && wizard is not null)
        {
            var display = wizard.Display;
            if (WizardBranching.Next(wizard, current, total) is not null && wizard.StepSkippable(current)
                && display.Skip.Shown())
            {
                barButtons.Add(Client(new ButtonMetadataDto(T("Skip"), "skip")
                    { ButtonStyle = "tertiary", Disabled = !display.Skip.Enabled() }, "skip", []));
                extraActions.Add(new ActionDto("skip", ValidationRequired: false));
            }
            if (wizard is IDraftable)
            {
                if (display.SaveDraft.Shown())
                {
                    barButtons.Add(Client(new ButtonMetadataDto(T("Save"), "saveDraft")
                        { Disabled = !display.SaveDraft.Enabled() }, "saveDraft", []));
                    extraActions.Add(new ActionDto("saveDraft", ValidationRequired: false));
                }
                if (display.SaveAndClose.Shown())
                {
                    barButtons.Add(Client(new ButtonMetadataDto(T("Save and close"), "saveAndClose")
                        { Disabled = !display.SaveAndClose.Enabled() }, "saveAndClose", []));
                    extraActions.Add(new ActionDto("saveAndClose", ValidationRequired: false));
                }
            }
            // a user with nothing more to add can finish early, beside Next (not instead of it)
            var completionStep = WizardBranching.Completing(wizard, total);
            if (wizard.CompletionAvailableFromStep is { } from && current >= from && current < completionStep)
            {
                barButtons.Add(Client(new ButtonMetadataDto(T(completion ?? "Finish"), "complete"), "complete", []));
                extraActions.Add(new ActionDto("complete") { Sse = completion is not null && StreamsCompletion(wizard) });
            }
        }
        barButtons.Add(next);
        var bar = Client(new HorizontalLayoutMetadataDto { Justification = "END" }, null, onResult ? [] : barButtons) with { Style = "margin-top: 1rem;" };
        ComponentDto layout;
        if (progressStyle == "rail")
        {
            // [WizardProgress("rail")]: the Redwood Guided Process rail — the step form on the
            // left, a sticky right band with a big current|total counter over the vertical step
            // list (mirrors Java's WizardProgressStyle.RAIL).
            var counter = Client(new TextMetadataDto($"{(onResult ? plainTotal : position + 1)} | {plainTotal}"), null, []) with
                { Style = "font-size: 2rem; font-weight: 300; margin: 0 0 1rem; letter-spacing: .1em;" };
            var steps = Client(new ProgressStepsMetadataDto(
                shownSteps.Select(Bullet).ToList(), Vertical: true)
                { ResultTitle = resultTitle }, "fieldId", []);
            var rail = Client(new VerticalLayoutMetadataDto(), null, [counter, steps]) with
            {
                Style = "flex: 0 0 15rem; align-self: flex-start; position: sticky; top: 1rem;"
                    + " border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));"
                    + " padding-left: 1.5rem;",
            };
            var main = Client(new VerticalLayoutMetadataDto(), null,
                [Client(new VerticalLayoutMetadataDto(), null, [titleText, .. body, bar]) with { Style = "width: 100%" }]) with
                { Style = "flex: 1; min-width: 0;" };
            layout = Client(new HorizontalLayoutMetadataDto(), null, [main, rail]) with
                { Style = "align-items: flex-start; gap: 2rem; width: 100%;" };
        }
        else
        {
            layout = Client(new VerticalLayoutMetadataDto(), null, [titleText, progress, .. body, bar]) with { Style = "width: 100%" };
        }

        // the wizard's own page bars and header pieces, as any page's; its h2 already names it
        var (toolbar, buttons, barMethods, suppliedBars) = PageBars(type, instance);
        var header = new PageMetadataDto(null, null,
            instance is ISubtitleSupplier subtitled ? OptT(subtitled.Subtitle()) : OptT(type.Find<SubtitleAttribute>()?.Value),
            toolbar, buttons)
        {
            Banners = Banners(type, instance), Badges = Badges(type, instance), Kpis = Kpis(type, instance),
        };
        if (header.Toolbar.Count > 0 || header.Buttons.Count > 0 || header.Subtitle is not null
            || header.Banners.Count > 0 || header.Badges.Count > 0 || header.Kpis.Count > 0)
            layout = new ClientSideComponentDto(header, null, [layout], null, null, null);

        // what the class declares: its triggers (and what they run), its bars' buttons — and the buttons the
        // step draws as its fields. Unadvertised, the browser drops them.
        var (triggers, emits) = EventsOf(type);
        var own = (suppliedBars ? toolbar.Concat(buttons).Select(b => b.ActionId) : barMethods.Select(m => Naming.CamelCase(m.Name)))
            .Concat(TriggeredActionIds(type))
            .Where(id => !string.IsNullOrEmpty(id) && ActionGuard.HandlesTreeAction(type, id!))
            .Concat(StepButtonIds(instance, currentProps))
            .Where(id => id is not ("next" or "back" or "skip" or "saveDraft" or "saveAndClose" or "complete")
                         && id != wizard?.CompletionActionId)
            .Distinct()
            .Select(id => WithActionOptions(new ActionDto(id!, ValidationRequired: false), type, id!))
            .ToList();

        var initial = new Dictionary<string, object?> { ["__step"] = current };
        if (finished) initial["__completed"] = true;
        foreach (var (p, _) in stepProps)
        {
            // a field hidden from the caller ([EyesOnly] / [Audience] projection) does not leak its
            // value into the wizard's state either — the rule a form's initialData follows (GA
            // review 2, D4)
            if (!ReadableValues.MayRead(p) || !ForCurrentAudience(p)) continue;
            // a component a step draws (a button) is no state of it
            if (p.GetValue(instance) is IComponent) continue;
            // Grid (list-of-rows) fields ride as row dicts and scalars keep their JSON type
            // (numbers/booleans as-is, dates ISO, enums by name — the grid-cell convention), so
            // every step field round-trips through the componentState (Java parity: the wizard
            // state is typed, not stringified).
            if (GridRowType(p) is { } listed) initial[Naming.CamelCase(p.Name) + RowClass] = listed.FullName;
            initial[Naming.CamelCase(p.Name)] = GridRowType(p) is { } rowType
                ? GridRows(p, rowType, instance)
                // an object of the step is the form of its fields, as in any other page
                : IsNestedFormProperty(p) && p.GetValue(instance) is { } inner ? NestedStateOf(inner)
                : CellValueOf(ReadableValues.OfForm(p.GetValue(instance), p.PropertyType));
        }

        return new ServerSideComponentDto(
            // the current step's list fields advertise their row-editing actions (Java resolves the
            // list on the step the user is on: FieldCrudActionRunner.getViewModelClass)
            Guid.NewGuid().ToString(), type.FullName!, route, [layout], initial,
            // Next validates the step on the client first and Back leaves it as it is (Java's
            // Wizard.actions + its catch-all): unadvertised, neither did anything in the web client.
            [.. NestedLookupActions(type, instance, currentProps), .. FieldActions(currentProps), .. extraActions, .. own,
                .. (onResult ? Array.Empty<ActionDto>()
                    : [new ActionDto("next", ValidationRequired: true)
                        {
                            // on the completion step "next" IS the completion (the default id)
                            Sse = streamsCompletion && wizard!.CompletionActionId == "next",
                        },
                        new ActionDto("back", ValidationRequired: false),
                        .. (completing && wizard!.CompletionActionId != "next"
                            // a streamed completion is called over SSE, or the client waits for
                            // the whole stream and the progress never shows (Java's Wizard.actions)
                            ? [new ActionDto(wizard.CompletionActionId, ValidationRequired: true) { Sse = streamsCompletion }]
                            : Array.Empty<ActionDto>())])],
            // a wizard is a component tree in Java: the tree envelope's default container style
            triggers, "max-width:900px;margin: auto;", null, null)
        {
            EmitsName = emits,
            Rules = MapRules(type, instance, currentProps),
            PageType = PageTypeOf(type),
            // only the CURRENT step's constraints: the others are not on screen (Java's
            // WizardStepInspector)
            Validations = onResult ? [] : MapValidations(type, currentProps),
        };
    }

    /// <summary>The wizard's heading: its WizardTitle, else as any page's (an ITitleSupplier, [Title]),
    /// through the Translator.</summary>
    internal string WizardTitleOf(Type type, object wizard) =>
        (wizard as Wizard)?.WizardTitle is { } own ? T(own) : TitleOf(type, wizard);

    /// <summary>The actions of the buttons a step draws as its fields.</summary>
    internal static IEnumerable<string> StepButtonIds(object wizard, IEnumerable<PropertyInfo> stepProperties) =>
        stepProperties.Where(p => ReadableValues.MayRead(p))
            .Select(p => p.GetValue(wizard)).OfType<IComponent>()
            .SelectMany(ComponentMapper.CollectActionIds)
            .Distinct();

    /// <summary>A field of a step: an object is the form of its fields, as in any other page.</summary>
    private ClientSideComponentDto StepField(PropertyInfo p, object instance, bool readOnly) => IsNestedFormProperty(p)
        ? MapNestedFormField(p, instance, readOnly, FormColumns(p.DeclaringType)) : IsComponentProperty(p) && MapIslandField(p, instance, FormColumns(p.DeclaringType)) is { } component
            ? component : MapField(p, instance, readOnly);

    /// <summary>[WizardLayout("accordion")]: one panel per step that applies (the result step
    /// included) — the current one open and editable, completed ones collapsed and read-only,
    /// upcoming ones disabled and empty so their blank fields do not pollute the state (Java's
    /// Wizard.accordionBody).</summary>
    private ComponentDto AccordionBody(Type type, object instance, Wizard? wizard,
        List<(PropertyInfo p, int step)> stepProps, int total, int current,
        List<ClientSideComponentDto> currentFields)
    {
        var panels = new List<ComponentDto>();
        for (var i = 1; i <= total; i++)
        {
            if (!WizardBranching.Applies(wizard, i, total)) continue;
            var upcoming = i > current;
            var props = stepProps.Where(x => x.step == i).Select(x => x.p).ToList();
            List<ComponentDto> form = upcoming
                ? []
                : [SectionCard(null,
                    i == current ? currentFields : props.Select(p => StepField(p, instance, readOnly: true)).ToList(),
                    formType: type, props: props,
                    columnsOverride: FormColumnsInference.FormColumns(type, props))];
            var panelBody = Client(new DivMetadataDto(), null, form) with { Style = "width: 100%;" };
            panels.Add(Client(new AccordionPanelMetadataDto(wizard?.StepTitle(i) ?? $"Step {i}")
            {
                Active = i == current,
                Disabled = upcoming,
            }, null, [panelBody]));
        }
        return Client(new AccordionLayoutMetadataDto(), null, panels) with { Style = "width: 100%;" };
    }

    /// <summary>[WizardLayout("accumulative")]: one compact card recapping every completed step
    /// that applies as "label: value" lines under the step's title — only the values the user
    /// filled in; null when there is nothing to recap yet (Java's Wizard.previousAnswersCard).</summary>
    private ComponentDto? PreviousAnswers(object instance, Wizard? wizard,
        List<(PropertyInfo p, int step)> stepProps, int total, int current)
    {
        var lines = new List<ComponentDto>
        {
            Client(new TextMetadataDto(T("Previous answers")) { Container = "h4" }, null, [])
                with { Style = "margin: 0 0 0.25rem 0;" },
        };
        var any = false;
        for (var i = 1; i < current; i++)
        {
            if (!WizardBranching.Applies(wizard, i, total)) continue;
            // one the caller may not read was not among what they answered
            var answers = stepProps.Where(x => x.step == i && ReadableValues.MayRead(x.p) && ForCurrentAudience(x.p))
                .Select(x => (label: T(x.p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(x.p.Name)),
                    value: SyncHandler.Said(x.p.GetValue(instance), AnswerText)))
                .Where(a => !string.IsNullOrWhiteSpace(a.value))
                .ToList();
            if (answers.Count == 0) continue;
            any = true;
            lines.Add(Client(new TextMetadataDto(wizard?.StepTitle(i) ?? $"Step {i}") { Container = "h5" }, null, [])
                with
                {
                    Style = "margin: 0.5rem 0 0.15rem 0; color: var(--lumo-secondary-text-color);"
                        + " font-size: var(--lumo-font-size-s);",
                });
            foreach (var (label, value) in answers)
                lines.Add(Client(new HorizontalLayoutMetadataDto { Spacing = false }, null,
                [
                    Client(new TextMetadataDto(label + ":") { Container = "span" }, null, []) with
                    {
                        Style = "font-weight: 600; min-width: 8rem; color: var(--lumo-secondary-text-color);",
                    },
                    Client(new TextMetadataDto(value!) { Container = "span" }, null, []),
                ]) with { Style = "gap: 0.5rem; align-items: baseline;" });
        }
        if (!any) return null;
        var content = Client(new VerticalLayoutMetadataDto(), null, lines) with { Style = "gap: 0;" };
        return Client(new CardMetadataDto(content), null, []) with { Style = "width: 100%;" };
    }

    /// <summary>A recap value as Java's String.valueOf writes it: booleans in lower case, enums by
    /// name, whole floating-point numbers with ".0"; null for no value.</summary>
    internal static string? AnswerText(object? value) => value switch
    {
        null => null,
        bool b => b ? "true" : "false",
        double d when double.IsFinite(d) && d == Math.Floor(d) && Math.Abs(d) < 1e7 => d.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture),
        float f when float.IsFinite(f) && f == MathF.Floor(f) && Math.Abs(f) < 1e7 => f.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture),
        IFormattable formattable => formattable.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
        _ => value.ToString(),
    };

    /// <summary>Whether <paramref name="wizard"/> overrides <see cref="Wizard.StreamedCompletion"/>:
    /// its completion is then called over SSE, or the client waits for the whole stream and the
    /// progress never shows (Java advertises a completion returning a Flux with sse).</summary>
    internal static bool StreamsCompletion(Wizard wizard) =>
        wizard.GetType().GetMethod(nameof(Wizard.StreamedCompletion), Type.EmptyTypes)?.DeclaringType != typeof(Wizard);
}
