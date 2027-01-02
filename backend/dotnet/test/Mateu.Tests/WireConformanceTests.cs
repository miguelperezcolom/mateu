using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;
using Mateu.Tests.Wire;
using Range = System.ComponentModel.DataAnnotations.RangeAttribute;
using Required = System.ComponentModel.DataAnnotations.RequiredAttribute;

namespace Mateu.Tests;

/// <summary>
/// The .NET half of the shared wire conformance corpus (see <c>conformance/README.md</c>).
///
/// <para>The expectation lives in a file OUTSIDE this port, generated from the Java reference. That
/// is the whole point: .NET does not assert what .NET does, it asserts that .NET meets the spec —
/// and when it does not, the gap is visible here instead of waiting for someone who knows all three
/// codebases to walk a feature across them.</para>
/// </summary>
public class WireConformanceTests
{
    private static readonly string Corpus =
        Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../../../conformance/cases"));

    /// <summary>Values servers legitimately disagree on. Dropped rather than argued about — a corpus
    /// that reports noise gets ignored.</summary>
    /// <para><c>homeServerSideType</c> is a server type name exactly like <c>serverSideType</c> (a
    /// Java binary class name vs a CLR full name, by construction never equal); the Java and Python
    /// normalisers do not list it yet — it belongs in theirs too.</para>
    /// <para>NOT <c>targetComponentId</c>: the request's initiator echoed, the same in every server
    /// (dropping it hid the ports' "ux_main" page-load target, which Redwood painted nowhere).</para>
    private static readonly HashSet<string> Volatile_ =
        ["id", "structureHash", "generatedAt", "serverSideType", "homeServerSideType"];

    /// <summary>Mirrors the Java and Python normalisers: drop volatile and DEFAULT members, sort
    /// keys. "Absent" and "at its default" are the same thing to a renderer.</summary>
    /// An ACTION's id is not volatile: it is the name the client sends, so a missing or renamed action
    /// is a contract break (dropped with every generated id, the ports' CRUD forms shipped with dead
    /// Save/Edit buttons unnoticed).
    internal static JsonNode? Normalise(JsonNode? node, bool inActions = false)
    {
        switch (node)
        {
            case JsonObject obj:
            {
                var result = new JsonObject();
                foreach (var name in obj.Select(p => p.Key).OrderBy(n => n, StringComparer.Ordinal))
                {
                    if (Volatile_.Contains(name) && !(name == "id" && inActions)) continue;
                    // a token of this server's own: its tests say when a page carries one
                    if (name == "_pageSeal") continue;
                    // a page's seal (ScopeSeals): a per-run secret and an expiry, so its value is masked
                    if (name == "_seal" && obj[name] is JsonValue { } sealValue && sealValue.GetValueKind() == JsonValueKind.String)
                    {
                        result[name] = SealPlaceholder;
                        continue;
                    }
                    var value = Normalise(obj[name]?.DeepClone(), name == "actions");
                    if (IsDefault(value) && !(MeaningfulZero.Contains(name) && IsZero(value))) continue;
                    result[name] = value;
                }
                return result;
            }
            case JsonArray array:
            {
                var result = new JsonArray();
                foreach (var item in array) result.Add(Normalise(item?.DeepClone(), inActions));
                return result;
            }
            // A number compares by VALUE, not by spelling: Java writes a double weight as 3.0,
            // System.Text.Json as 3 — the same number to every renderer.
            case JsonValue v when v.GetValueKind() == JsonValueKind.Number && v.TryGetValue<double>(out var d):
                return JsonValue.Create(d);
            // the error boundary's per-request reference id: a log key, masked (Java's REFERENCE)
            case JsonValue v when v.GetValueKind() == JsonValueKind.String
                                  && Reference.IsMatch(v.GetValue<string>()):
                return JsonValue.Create(Reference.Replace(v.GetValue<string>(), "Reference: <ref>"));
            case JsonValue v when v.GetValueKind() == JsonValueKind.String && v.GetValue<string>().Contains("_seal="):
                return JsonValue.Create(Seal.Replace(v.GetValue<string>(), "_seal=" + SealPlaceholder));
            default:
                return node;
        }
    }

    /// <summary>Members whose zero value is NOT their absent value: a renderer reads an absent one
    /// as a non-zero default, so <c>false</c>/<c>0</c> must be sent explicitly and is kept here
    /// (<c>duration</c> 0 = a sticky toast; the booleans default to TRUE when absent;
    /// <c>debounceMillis</c> 0 = no debounce). Identical in the three runners (Java's
    /// <c>MEANINGFUL_ZERO</c>) and listed in reference/wire-specification.md.</summary>
    private static readonly HashSet<string> MeaningfulZero =
        ["duration", "visible", "opened", "open", "searchable", "centered", "asideSticky", "debounceMillis"];

    private static readonly System.Text.RegularExpressions.Regex Reference =
        new("Reference: [A-Za-z0-9-]+");

    private const string SealPlaceholder = "<seal>";

    private static readonly System.Text.RegularExpressions.Regex Seal = new("_seal=[^&\"]+");

    /// <summary>A request naming <c>&lt;seal&gt;</c> gets a real one: what the island's page would have
    /// sealed — the <c>_subresource/&lt;Host&gt;/&lt;field&gt;</c> it names, with the state's values of
    /// the names its <c>_scope</c> lists.</summary>
    private static string WithSeal(string route, Type view, IReadOnlyDictionary<string, object?> state)
    {
        if (!route.Contains(SealPlaceholder)) return route;
        var path = route.Split('?')[0].Trim('/').Split('/');
        var query = route.Split('?', 2)[1].Split('&').Select(p => p.Split('=', 2)).ToDictionary(p => p[0], p => p.Length > 1 ? p[1] : "");
        var scope = (query.GetValueOrDefault("_scope") ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries)
            .ToDictionary(n => n, n => state.GetValueOrDefault(n));
        return route.Replace(SealPlaceholder, Uri.EscapeDataString(ScopeSeals.Issue(view, path[1] + "." + path[2], scope, true, new object())!));
    }

    private static bool IsZero(JsonNode? value) =>
        value is JsonValue v && (v.GetValueKind() is JsonValueKind.False or JsonValueKind.Number);

    private static bool IsDefault(JsonNode? value)
    {
        if (value is null) return true;
        if (value is JsonArray a) return a.Count == 0;
        if (value is JsonObject o) return o.Count == 0;
        if (value is JsonValue v)
        {
            if (v.TryGetValue<bool>(out var b)) return !b;
            if (v.TryGetValue<double>(out var d)) return d == 0d;
            if (v.TryGetValue<string>(out var s)) return s.Length == 0;
        }
        return false;
    }

    private static JsonNode Actual(Type view, string? @case = null)
    {
        // A YAML case (a specs/ui/ directory of its own): the handler reads ITS definitions
        var specs = @case is null ? null : Path.Combine(Corpus, @case, "specs", "ui");
        var yaml = specs is not null && Directory.Exists(specs);
        // A case with a request.json is pinned on that (second) request to its fixture type, not on
        // the first load — identical in the three runners.
        var requestFile = @case is null ? null : Path.Combine(Corpus, @case, "request.json");
        // a YAML case may name the deployment's environment (specs/ui/environments/<name>.yaml):
        // set for that case's handler alone, as a deployment would (MateuOptions.Environment)
        var environment = yaml && requestFile is not null && File.Exists(requestFile)
            ? JsonNode.Parse(File.ReadAllText(requestFile))!["environment"]?.GetValue<string>()
            : null;
        // a YAML case is served from its own specs alone, as Java boots a Mateu for it: none of
        // this assembly's fixture routes may answer for it (the test classes declare "order"…)
        var registry = yaml
            ? new MateuRegistry(typeof(Mateu.Uidl.Wizard).Assembly)
            : new MateuRegistry(typeof(Wire.SimpleForm).Assembly);
        var handler = yaml
            ? new SyncHandler(registry, specsDir: specs,
                restSources: environment is null ? null : new RestSourceRegistry(registry, specs, environment))
            : new SyncHandler(registry);
        RunActionRqDto rq = new() { ServerSideType = view.FullName };
        if (requestFile is not null && File.Exists(requestFile))
        {
            var req = JsonNode.Parse(File.ReadAllText(requestFile))!.AsObject();
            var requestState = req["componentState"] is JsonObject sent
                ? JsonSerializer.Deserialize<Dictionary<string, object?>>(sent.ToJsonString())!
                : new Dictionary<string, object?>();
            rq = new RunActionRqDto
            {
                // a request.json naming "serverSideType": null is a FRESH load (no type yet)
                ServerSideType = yaml ? null
                    : req.ContainsKey("serverSideType") ? req["serverSideType"]?.GetValue<string>()
                    : view.FullName,
                Route = WithSeal(req["route"]?.GetValue<string>() ?? "", view, requestState),
                ConsumedRoute = req["consumedRoute"]?.GetValue<string>(),
                ActionId = req["actionId"]?.GetValue<string>() ?? "",
                ComponentState = req["componentState"] is JsonObject state
                    ? JsonSerializer.Deserialize<Dictionary<string, object?>>(state.ToJsonString())!
                    : new Dictionary<string, object?>(),
                Parameters = req["parameters"] is JsonObject parameters
                    ? JsonSerializer.Deserialize<Dictionary<string, object?>>(parameters.ToJsonString())!
                    : new Dictionary<string, object?>(),
                // where the action came from, as the client tells it (click, shortcut…)
                Origin = req["origin"] is JsonObject origin
                    ? JsonSerializer.Deserialize<ActionOriginDto>(origin.ToJsonString(),
                        new JsonSerializerOptions(JsonSerializerDefaults.Web))
                    : null,
            };
        }
        UIIncrementDto increment;
        try
        {
            increment = handler.Handle(rq);
        }
        catch (Exception error)
        {
            // the adapter's error boundary (MateuExtensions), as it travels
            increment = MateuErrors.Increment(error, "conformance", detailed: false);
        }
        var json = JsonSerializer.Serialize(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var normalised = Normalise(JsonNode.Parse(json))!;
        // the page's actions of the ActionsUnpinned cases stay out on every side
        if (@case is not null && ActionsUnpinned.Contains(@case) && normalised["fragments"] is JsonArray pages)
            foreach (var fragment in pages.OfType<JsonObject>())
                (fragment["component"] as JsonObject)?.Remove("actions");
        if (@case is not null && MediatedForms.Contains(@case) && normalised["fragments"] is JsonArray forms)
            foreach (var fragment in forms.OfType<JsonObject>())
                (fragment["component"] as JsonObject)?.Remove("route");
        return @case is not null && Mediated.Contains(@case)
            ? WithoutMediatorProtocol(normalised, FormStatePinned.Contains(@case))
            : normalised;
    }

    /// <summary>Cases whose Java reference answers the first load with a MEDIATOR shell and the
    /// listing on the content load (a CRUD, or a listing promoted to one). The corpus pins that
    /// content; what it leaves out on every side is the mediator PROTOCOL around it — the content's
    /// <c>actions</c> (Java lets New/View/Delete bubble to its mediator, .NET answers them in place)
    /// and the mediator's private routing state (<c>initialData</c>/<c>state</c>). Mirrors Java's
    /// <c>MEDIATED</c> and Python's.</summary>
    /// <para>The wizard is the same story: Java's is a mediator too (a <c>*</c> catch-all, its
    /// position in its own state), .NET lists next/back/skip/the completion and keeps
    /// <c>__step</c> — so its actions and state stay out as well.</para>
    private static readonly HashSet<string> Mediated =
        ["wizard-rules", "wizard-rules-next", "wizard-rules-veto", "wizard-step-button", "wizard-toolbar-run", "record-page-banner-buttons", "split-listing", "crud", "crud-grouped", "listing-navigable", "listing-navigable-header", "wizard", "wizard-step-2", "wizard-accordion", "wizard-accumulative", "crud-new", "crud-edit", "crud-view",
         "record-edit-in-place", "crud-hidden-in", "crud-hidden-in-edit", "crud-hidden-in-new",
         "crud-hidden-constraints-edit", "crud-hidden-constraints-new",
         "editable-view", "editable-view-edit", "foldout-detail", "view-toolbar-button", "bulk-actions", "crud-nested-form", "routed-tabs-crud-new", "routed-tabs-crud-listing", "subresource-listing",
         "wizard-labels", "crud-generated-new", "crud-generated-edit",
         "listing-own-actions", "wizard-completed"];

    /// <summary>Cases whose page advertises several bare action methods side by side — the
    /// CollectionDetail archetype's search / view / selectCollectionItem / filterCollection. Java
    /// advertises them in the JVM's method order, which is unspecified, so the page's
    /// <c>actions</c> stay out on every side (as for the wizard); each server's own tests assert
    /// the four ids as a set. Everything else — the listing, the rows, the state
    /// (<c>_selectedId</c>) — is pinned. Mirrors Java's <c>ACTIONS_UNPINNED</c> and Python's.</summary>
    private static readonly HashSet<string> ActionsUnpinned =
        ["collection-detail", "collection-detail-tree", "collection-detail-tree-view"];

    /// <summary>The CRUD's record forms: Java's mediator answers them on the CRUD's own route, the
    /// ports on the record's (<c>/new</c>, <c>/P-001/edit</c>) — the mediator protocol, left out on
    /// every side (Java's <c>MEDIATED_FORMS</c>).</summary>
    private static readonly HashSet<string> MediatedForms =
        ["record-page-banner-buttons", "split-listing", "crud-new", "crud-edit", "crud-view", "record-edit-in-place", "crud-hidden-in-edit", "crud-hidden-in-new",
         "crud-hidden-constraints-edit", "crud-hidden-constraints-new", "editable-view", "editable-view-edit", "foldout-detail", "view-toolbar-button",
         "crud-nested-form", "routed-tabs-crud-new", "routed-tabs-crud-listing", "subresource-listing",
         "crud-generated-new", "crud-generated-edit"];

    /// <summary>Drops the mediator protocol of a mediated case — identical in the three runners.</summary>
    /// <summary>Mediated record forms whose FORM state is pinned all the same (Java's
    /// FORM_STATE_PINNED): the record's field values are the form's, only the <c>_</c>-prefixed
    /// routing keys are protocol.</summary>
    private static readonly HashSet<string> FormStatePinned =
        ["routed-tabs-crud-new", "crud-generated-new", "crud-generated-edit"];

    private static void WithoutPrivateKeys(JsonNode? state)
    {
        if (state is not JsonObject o) return;
        foreach (var key in o.Select(kv => kv.Key).Where(k => k.StartsWith('_')).ToList()) o.Remove(key);
    }

    private static JsonNode WithoutMediatorProtocol(JsonNode increment, bool keepFormState = false)
    {
        if (increment["fragments"] is JsonArray fragments)
            foreach (var fragment in fragments.OfType<JsonObject>())
            {
                if (keepFormState)
                {
                    WithoutPrivateKeys(fragment["state"]);
                    WithoutPrivateKeys((fragment["component"] as JsonObject)?["initialData"]);
                }
                else fragment.Remove("state");
                if (fragment["component"] is JsonObject component)
                {
                    // the mediator's own actions (create/save, their bubbling) are protocol; a nested
                    // data object's actions are the FORM's — the record form advertises what its
                    // sub-forms dispatch (Java's withoutMediatorProtocol)
                    if (component["actions"] is JsonArray actions)
                    {
                        foreach (var a in actions.Where(a =>
                                     !((a as JsonObject)?["id"]?.GetValue<string>() ?? "").StartsWith("nested-form-action-")).ToList())
                            actions.Remove(a);
                        if (actions.Count == 0) component.Remove("actions");
                    }
                    if (!keepFormState) component.Remove("initialData");
                    // the mediator's own refresh subscriptions ("mateu-crud:*" events); .NET
                    // re-renders the listing in place
                    if (component["triggers"] is JsonArray triggers)
                        foreach (var t in triggers.OfType<JsonObject>().Where(t =>
                                     (t["eventName"]?.GetValue<string>() ?? "").StartsWith("mateu-crud:")).ToList())
                            triggers.Remove(t);
                }
            }
        return increment;
    }

    private static JsonNode Expected(string @case) =>
        Normalise(JsonNode.Parse(File.ReadAllText(Path.Combine(Corpus, @case, "expected.json"))))!;

    public static TheoryData<string, Type> Cases => new()
    {
        { "simple-form", typeof(Wire.SimpleForm) },
        { "page-header", typeof(PageHeader) },
        { "tabs", typeof(Tabs) },
        { "zones", typeof(Wire.ZonedForm) },
        { "zones-band", typeof(Wire.ZonedBandForm) },
        { "money-field", typeof(MoneyField) },
        { "banner", typeof(BannerPage) },
        { "fab", typeof(FabPage) },
        { "separator-text", typeof(SeparatorText) },
        { "client-rules", typeof(ClientRules) },
        { "static-view", typeof(StaticAbout) },
        { "small-enum-radio", typeof(SmallEnumRadio) },
        { "dashboard", typeof(DashboardPage) },
        { "collection-detail", typeof(Wire.HotelCollection) },
        { "collection-detail-tree", typeof(Wire.CatalogueTree) },
        { "collection-detail-tree-view", typeof(Wire.CatalogueTree) },
        { "app-in-code", typeof(AppInCode) },
        { "app-in-code-full", typeof(AppInCodeFull) },
        { "app-widgets", typeof(WidgetsApp) },
        { "app-widget-supplier", typeof(WidgetSupplierApp) },
        { "page-favicon", typeof(PageFavicon) },
        { "validation", typeof(ValidatedForm) },
        { "validation-text", typeof(ValidatedTextForm) },
        { "validation-locked", typeof(LockedFieldsForm) },
        { "validation-unless", typeof(LockedByPermissionForm) },
        { "validation-read-only-view", typeof(ReadOnlyValidatedView) },
        { "stereotypes", typeof(Stereotypes) },
        { "multiline-field", typeof(MultilineFieldForm) },
        { "lookup", typeof(LookupForm) },
        { "tree-select", typeof(TreeSelectForm) },
        { "notice", typeof(NoticePage) },
        { "bulleted-list", typeof(BulletedListPage) },
        { "app-context", typeof(ContextApp) },
        { "app-header-actions", typeof(HeaderActionsApp) },
        { "toc", typeof(TocPage) },
        { "grid-field", typeof(GridField) },
        { "status-list", typeof(StatusListPage) },
        { "action-panel-inline", typeof(LinkCloudPage) },
        { "compact", typeof(CompactPage) },
        { "page-suppliers", typeof(PageSuppliersPage) },
        { "page-title", typeof(PageTitlePage) },
        { "field-suppliers", typeof(FieldSuppliersForm) },
        { "access-annotations", typeof(AccessAnnotations) },
        { "crud", typeof(ProductsCrud) },
        { "listing-filters", typeof(FilteredBooks) },
        { "listing-navigable", typeof(Wire.NavigableBooks) },
        { "listing-navigable-header", typeof(Wire.NavigableBooksWithHeader) },
        { "listing-own-actions", typeof(Wire.OwnActionBooks) },
        { "wizard-completed", typeof(Wire.CompletedSignUpWizard) },
        { "crud-grouped", typeof(SalesCrud) },
        { "listing-columns", typeof(MeasurementsListing) },
        { "peer-nav", typeof(PeerNavPage) },
        { "app-no-home-content", typeof(NoHomeApp) },
        { "card-menu", typeof(CardMenuApp) },
        { "app-extras", typeof(ExtrasApp) },
        { "welcome-banner", typeof(WelcomeBannerPage) },
        { "crud-search", typeof(ProductsCrud) },
        { "wizard-rules", typeof(Wire.RulesWizard) },
        { "wizard-rules-next", typeof(Wire.RulesWizard) },
        { "wizard-rules-veto", typeof(Wire.RulesWizard) },
        { "wizard-step-button", typeof(Wire.RulesWizard) },
        { "wizard-toolbar-run", typeof(Wire.RulesWizard) },
        { "wizard", typeof(Wire.SignUpWizard) },
        { "rest-source", typeof(Wire.RestSourceForm) },
        { "action-effects", typeof(Wire.ActionEffectsPage) },
        { "drawer", typeof(Wire.DrawerPage) },
        { "action-panel-overlay", typeof(Wire.ActionPanelOverlayPage) },
        { "rejected-save", typeof(Wire.RejectedSaveForm) },
        { "error-boundary", typeof(Wire.FailingActionPage) },
        { "wizard-step-2", typeof(Wire.SignUpWizard) },
        { "wizard-accordion", typeof(Wire.AccordionSignUpWizard) },
        { "wizard-accumulative", typeof(Wire.AccumulativeSignUpWizard) },
        { "crud-new", typeof(ProductsCrud) },
        { "crud-edit", typeof(ProductsCrud) },
        { "crud-view", typeof(ProductsCrud) },
        { "focus-command", typeof(Wire.FocusTill) },
        { "allow-custom-value", typeof(Wire.Mail) },
        { "fixed-rows-field", typeof(Wire.FixedRows) },
        { "record-page-banner-buttons", typeof(Wire.OverdueStays) },
        { "split-listing", typeof(Wire.SplitBooks) },
        { "conversation", typeof(Wire.ConversationPage) },
        { "code-review", typeof(Wire.CodeReviewPage) },
        { "side-panel", typeof(Wire.SidePanelPage) },
        { "planning-hours", typeof(Wire.PlanningHoursPage) },
        { "chart", typeof(Wire.ChartPage) },
        { "field-errors", typeof(Wire.FieldErrorsPage) },
        { "code", typeof(Wire.CodePage) },
        { "tree-title", typeof(Wire.TreeTitlePage) },
        { "app-context-default", typeof(Wire.ContextDefaultApp) },
        { "kanban-column-limit", typeof(Wire.LimitedBoard) },
        { "generic-components", typeof(Wire.GenericComponentsPage) },
        { "button-groups", typeof(Wire.ButtonGroupsPage) },
        { "action-tree", typeof(Wire.ActionTreePage) },
        { "action-tree-refused", typeof(Wire.ActionTreePage) },
        { "dense-header-bulk-bar", typeof(Wire.DenseHeaderOrder) },
        { "dense-header-bulk-bar-action", typeof(Wire.DenseHeaderOrder) },
        { "dense-header-bulk-bar-refused", typeof(Wire.DenseHeaderOrder) },
        { "bulk-bar-listing", typeof(Wire.BulkBarBooks) },
        { "field-actions", typeof(Wire.FieldActionsForm) },
        { "field-action-run", typeof(Wire.FieldActionsForm) },
        { "multilingual-field", typeof(Wire.MultilingualFieldForm) },
        { "more-components", typeof(Wire.MoreComponentsPage) },
        { "calendar-views", typeof(Wire.CalendarViewsPage) },
        { "dialog-placement", typeof(Wire.DialogPlacementPage) },
        { "action-extras", typeof(Wire.ActionExtrasPage) },
        { "app-branding", typeof(Wire.BrandedApp) },
        { "app-back-link", typeof(Wire.BackLinkApp) },
        { "section-options", typeof(Wire.SectionOptionsForm) },
        { "crud-hidden-in", typeof(Wire.EmployeesCrud) },
        { "crud-hidden-in-edit", typeof(Wire.EmployeesCrud) },
        { "crud-hidden-in-new", typeof(Wire.EmployeesCrud) },
        { "triggers", typeof(Wire.TriggersForm) },
        { "field-help", typeof(Wire.FieldHelpForm) },
        { "field-hints", typeof(Wire.FieldHintsPage) },
        { "page-toolbar", typeof(Wire.PageToolbarForm) },
        { "form-columns", typeof(Wire.FormColumnsForm) },
        { "auto-save", typeof(Wire.AutoSaveForm) },
        { "editable-view", typeof(Wire.ProfileView) },
        { "editable-view-edit", typeof(Wire.ProfileView) },
        { "foldout-detail", typeof(Wire.FoldoutDetailView) },
        { "view-toolbar-button", typeof(Wire.ViewToolbarProductsCrud) },
        { "grid-field-detail", typeof(Wire.GridFieldDetail) },
        { "grid-field-in-place", typeof(Wire.GridFieldInPlace) },
        { "fluent-crudl-options", typeof(Wire.FluentCrudlOptionsPage) },
        { "crud-hidden-constraints-edit", typeof(Wire.SeatsCrud) },
        { "crud-hidden-constraints-new", typeof(Wire.SeatsCrud) },
        { "hero-search-filters", typeof(Wire.HeroBooks) },
        { "page-no-breadcrumbs", typeof(Wire.PageNoBreadcrumbs) },
        { "page-breadcrumbs", typeof(Wire.PageBreadcrumbs) },
        { "page-back-link-chain", typeof(Wire.BackLinkChainTab) },
        // a YAML case: its own specs/ui/ is the handler's specs directory, no class at all
        { "definition-actions", typeof(YamlCase) },
        { "definition-triggers", typeof(YamlCase) },
        { "definition-proxied-listing", typeof(YamlCase) },
        { "definition-proxied-bulk", typeof(YamlCase) },
        { "app-source-proxied", typeof(YamlCase) },
        { "app-source-no-such-role", typeof(YamlCase) },
        { "app-page-width", typeof(YamlCase) },
        { "definition-path-params", typeof(YamlCase) },
        { "definition-path-params-seeded", typeof(YamlCase) },
        { "inline-form", typeof(Wire.InlineForm) },
        { "inline-form-action", typeof(Wire.InlineForm) },
        { "nested-lookup", typeof(Wire.NestedLookupForm) },
        { "bulk-actions", typeof(Wire.BulkProductsCrud) },
        { "bulk-actions-listing", typeof(Wire.BulkBooks) },
        { "audit-history", typeof(Wire.AuditedPrices) },
        { "audit-history-dialog", typeof(Wire.AuditedPrices) },
        { "audit-history-search", typeof(Wire.AuditedPrices) },
        { "bulk-actions-unlabeled", typeof(Wire.UnlabeledBulkBooks) },
        { "wizard-completion-error", typeof(Wire.RefusedSignUpWizard) },
        { "crud-nested-form", typeof(Wire.PurchaseOrdersCrud) },
        { "crud-nested-form-action", typeof(Wire.PurchaseOrder) },
        { "inline-form-rules", typeof(Wire.InlineFormRules) },
        { "page-back-link-chain-nested", typeof(Wire.BackLinkChainDeliveryTab) },
        { "page-back-link-code-shell", typeof(Wire.BackLinkChainTab) },
        { "routed-tabs-master", typeof(Wire.RtCustomerMaster) },
        { "routed-tabs-master-on-tab", typeof(Wire.RtCustomerMaster) },
        { "routed-tabs-hidden-tab", typeof(Wire.RtCustomerMaster) },
        { "routed-tabs-default-child", typeof(Wire.RtSupplierMaster) },
        { "routed-tabs-tab", typeof(Wire.RtOrdersTab) },
        { "routed-tabs-segment-tab", typeof(Wire.RtNotesTab) },
        { "routed-tabs-keys", typeof(Wire.RtVcnPage) },
        { "routed-tabs-key-in-url", typeof(Wire.RtVcnPage) },
        { "routed-tabs-deep-link", typeof(Wire.RtCustomerMaster) },
        { "trail-deep-path", typeof(YamlCase) },
        { "routed-tabs-crud-listing", typeof(Wire.RtAccountOrders) },
        { "routed-tabs-crud-search", typeof(Wire.RtAccountOrders) },
        { "routed-tabs-crud-new", typeof(Wire.RtAccountOrders) },
        { "subresource-page", typeof(Wire.RtVcnDetail) },
        { "subresource-only", typeof(Wire.RtOnlySubnets) },
        { "subresource-inline-trap", typeof(Wire.RtInlineTrap) },
        { "subresource-listing", typeof(Wire.RtSubnets) },
        { "subresource-search", typeof(Wire.RtSubnets) },
        { "nested-tab-keys", typeof(Wire.NtHotel) },
        { "nested-form-action-deep", typeof(Wire.NtHotel) },
        { "lazy-tab", typeof(Wire.W1Hotel) },
        { "bound-dialog", typeof(Wire.W1Hotel) },
        { "record-edit-in-place", typeof(Wire.InPlaceProductsCrud) },
        // the parity cases of 3.0 GA (ParityFixtures.cs, Java's ParityConformanceFixtures)
        { "page-decorations", typeof(Wire.PageDecorationsPage) },
        { "page-decorations-supplied", typeof(Wire.SuppliedDecorationsPage) },
        { "tones", typeof(Wire.Tones) },
        { "key-figures", typeof(Wire.KeyFiguresPage) },
        { "tab-shortcuts", typeof(Wire.TabShortcuts) },
        { "tabs-in-sections", typeof(Wire.TabsInSections) },
        { "listing-column-options", typeof(Wire.ShipmentsListing) },
        { "listing-mapped-values", typeof(Wire.TicketsListing) },
        // the wave-1 back-office cases (BackofficeFixtures.cs, Java's BackofficeConformanceFixtures)
        { "density-app", typeof(YamlCase) },
        { "cell-icons-tones", typeof(Wire.Backoffice.ShipmentsListing) },
        { "group-span", typeof(Wire.Backoffice.OrderItemsListing) },
        { "summary-band", typeof(Wire.Backoffice.PaymentsListing) },
        { "status-field", typeof(Wire.Backoffice.ShipmentStatusForm) },
        { "lookup-column", typeof(Wire.Backoffice.MembersListing) },
        { "lookup-column-search", typeof(Wire.Backoffice.MembersListing) },
        { "bar-cells", typeof(Wire.Backoffice.TraceListing) },
        { "bar-cells-search", typeof(Wire.Backoffice.TraceListing) },
        { "listing-frozen-columns", typeof(Wire.Backoffice.WideOrdersListing) },
        { "grid-layouts", typeof(Wire.Backoffice.SwitchableProductsListing) },
        { "crud-generated-new", typeof(Wire.CasesCrud) },
        { "crud-generated-edit", typeof(Wire.CasesCrud) },
        { "wizard-labels", typeof(Wire.LabelledWizard) },
        { "island-data", typeof(Wire.IslandDataPage) },
        { "app-fabs", typeof(Wire.FabApp) },
        { "fab-style", typeof(Wire.StyledFabPage) },
        { "field-decorations", typeof(Wire.FieldDecorations) },
        { "class-rules", typeof(Wire.ClassRulesForm) },
        { "banner-options", typeof(Wire.BannerOptionsPage) },
        { "yaml-partial", typeof(YamlCase) },
        { "yaml-component-ref", typeof(YamlCase) },
        { "yaml-field-types", typeof(YamlCase) },
        { "yaml-template", typeof(YamlCase) },
        { "yaml-eyes-only", typeof(YamlCase) },
        { "yaml-environment", typeof(YamlCase) },
        { "yaml-layout-attributes", typeof(YamlCase) },
        { "yaml-display-components", typeof(YamlCase) },
        { "yaml-form-field-attributes", typeof(YamlCase) },
        { "yaml-menus-buttons", typeof(YamlCase) },
        { "yaml-slot-layouts", typeof(YamlCase) },
        // wave 2 (date matrices), MatrixConformanceFixtures in Java
        { "matrix-selection", typeof(Wire.InventoryStripPage) },
        { "matrix-selection-action", typeof(Wire.InventoryStripPage) },
        { "matrix-selection-action-parameters", typeof(Wire.InventoryStripPage) },
        { "matrix-editor", typeof(Wire.AllotmentPage) },
        { "matrix-editor-save", typeof(Wire.AllotmentPage) },
        { "matrix-spreadsheet", typeof(Wire.RatesSheetPage) },
        { "matrix-layers", typeof(Wire.StockLayersPage) },
        { "matrix-layers-save", typeof(Wire.StockLayersPage) },
        { "matrix-layers-window", typeof(Wire.StockLayersPage) },
    };

    /// <summary>Stands for "no fixture type": the case is a <c>specs/ui/</c> directory of its own.</summary>
    public sealed class YamlCase;

    /// <summary>The cases of a feature this port does not have yet. Reported as skipped, each by name.</summary>
    public static readonly TheoryData<string> Pending = new()
    {
        { "deferred-card" },
        { "deferred-column" },
        { "deferred-column-batch" },
        { "deferred-column-stale" },
        { "deferred-hidden" },
        { "deferred-yaml-page" },
    };

    [Theory(Skip = "Pending: parts and columns that load after the page: not ported yet"), MemberData(nameof(Pending))]
    public void Pending_case(string @case) => Assert.Fail(@case);

    /// <summary>Row buttons (ColumnAction) in a list's rows.</summary>
    public static readonly TheoryData<string> PendingRowButtons = new() { { "form-grid-row-action" } };

    [Theory(Skip = "Pending: row buttons (ColumnAction) in a list's rows: not ported yet"), MemberData(nameof(PendingRowButtons))]
    public void Pending_row_buttons_case(string @case) => Assert.Fail(@case);

    [Fact]
    public void Every_case_of_the_corpus_is_wired()
    {
        // a case directory missing here would be a spec this port silently never checks
        var wired = Cases.Select(row => (string)row[0]).ToHashSet();
        var corpus = Directory.GetDirectories(Corpus).Select(Path.GetFileName).ToHashSet();
        var pending = ((IEnumerable<object[]>)Pending).Concat(PendingRowButtons).Select(row => (string)row[0]).ToHashSet();
        Assert.Empty(pending.Intersect(wired)); // ported: take it out of Pending
        Assert.Equal(corpus.OrderBy(c => c), wired.Union(pending).OrderBy(c => c));
        // and the allow-lists name only real cases, each with its paths
        Assert.Subset(wired, KnownDivergences.Keys.ToHashSet());
        Assert.Equal(KnownDivergences.Keys.OrderBy(k => k), AllowedPaths.Keys.OrderBy(k => k));
    }

    [Theory, MemberData(nameof(Cases))]
    public void The_corpus_exists_for_every_case(string @case, Type view)
    {
        Assert.NotNull(view);
        Assert.True(
            File.Exists(Path.Combine(Corpus, @case, "expected.json")),
            $"no golden for '{@case}' — generate it from the Java reference (conformance/README.md)");
    }

    [Theory, MemberData(nameof(Cases))]
    public void Dotnet_renders_a_page_for_every_case(string @case, Type view)
    {
        // The floor: whatever the shape differences, the port must answer each case with a page.
        var actual = Actual(view, view == typeof(YamlCase) ? @case : null);
        // the cases pinning the proxy's answer carry data on appData, no page
        if (@case is "definition-proxied-bulk" or "app-source-proxied" or "app-source-no-such-role")
        {
            Assert.NotNull(actual["appData"]);
            return;
        }
        var fragments = actual["fragments"] as JsonArray;
        Assert.True(fragments is { Count: > 0 }, $"'{@case}' produced no fragments");
    }

    /// <summary>The ONLY cases allowed to differ from the corpus, each with the reason. Anything not
    /// listed here that diverges FAILS the build — and a listed case that starts to match fails too,
    /// so the list can only shrink. A reason must name something wrong in the Java golden itself (a
    /// harness leak), never a .NET gap: a .NET gap is fixed, not allow-listed. Each entry is scoped
    /// to the wire paths the reason explains: a difference ANYWHERE else in a listed case still
    /// fails.</summary>
    private static readonly IReadOnlyDictionary<string, string[]> AllowedPaths = new Dictionary<string, string[]>();

    private static readonly IReadOnlyDictionary<string, string> KnownDivergences = new Dictionary<string, string>();

    [Theory, MemberData(nameof(Cases))]
    public void Dotnet_matches_the_corpus(string @case, Type view)
    {
        var mine = Actual(view, @case);
        var theirs = Expected(@case);
        var diffs = new List<string>();
        Diff("$", theirs, mine, diffs);

        if (KnownDivergences.TryGetValue(@case, out var reason))
        {
            Assert.True(diffs.Count > 0,
                $"'{@case}' now MATCHES the corpus — remove it from KnownDivergences ({reason})");
            // only the paths the reason explains may differ
            var allowed = AllowedPaths[@case];
            diffs = diffs.Where(d => !allowed.Any(a => d.StartsWith(a, StringComparison.Ordinal))).ToList();
        }
        Assert.True(diffs.Count == 0,
            $"'{@case}' diverges from conformance/cases/{@case}/expected.json:\n  "
            + string.Join("\n  ", diffs.Take(40)));
    }

    /// <summary>A path-wise diff of two normalised trees (expected vs actual), so a failure says
    /// WHERE the wire differs instead of dumping two documents.</summary>
    internal static void Diff(string path, JsonNode? expected, JsonNode? actual, List<string> diffs)
    {
        switch (expected, actual)
        {
            case (JsonObject e, JsonObject a):
                foreach (var key in e.Select(p => p.Key).Union(a.Select(p => p.Key)).OrderBy(k => k, StringComparer.Ordinal))
                {
                    if (!a.ContainsKey(key)) diffs.Add($"{path}.{key}: missing (expected {Short(e[key])})");
                    else if (!e.ContainsKey(key)) diffs.Add($"{path}.{key}: unexpected {Short(a[key])}");
                    else Diff($"{path}.{key}", e[key], a[key], diffs);
                }
                break;
            case (JsonArray e, JsonArray a):
                if (e.Count != a.Count) diffs.Add($"{path}: {a.Count} items, expected {e.Count}");
                for (var i = 0; i < Math.Min(e.Count, a.Count); i++) Diff($"{path}[{i}]", e[i], a[i], diffs);
                break;
            default:
                if (expected?.ToJsonString() != actual?.ToJsonString())
                    diffs.Add($"{path}: {Short(actual)}, expected {Short(expected)}");
                break;
        }
    }

    private static string Short(JsonNode? node)
    {
        var s = node?.ToJsonString() ?? "null";
        return s.Length > 160 ? s[..160] + "…" : s;
    }
}
