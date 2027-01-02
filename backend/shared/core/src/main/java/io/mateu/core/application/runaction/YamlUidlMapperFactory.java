package io.mateu.core.application.runaction;

import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.jsontype.NamedType;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.uidl.data.*;
import io.mateu.uidl.fluent.AppShell;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Form;
import io.mateu.uidl.fluent.Listing;
import io.mateu.uidl.fluent.MenuBar;
import io.mateu.uidl.fluent.Trigger;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.Actionable;
import java.util.List;

final class YamlUidlMapperFactory {

  @JsonTypeInfo(
      use = JsonTypeInfo.Id.NAME,
      property = "type",
      include = JsonTypeInfo.As.PROPERTY,
      visible = false)
  abstract static class PolymorphicMixin {}

  /**
   * A YAML {@code HorizontalLayout} with no {@code spacing:} key is SPACED — as the .NET and Python
   * YAML builders always had it. The fluent record defaults the flag to false (a primitive, so the
   * wire cannot tell "absent" from "false"), and an image laid beside a form came out glued to it
   * in the Vaadin renderer (Redwood gaps its blocks on its own). The browser expander applies the
   * same default for a specs-only bundle; {@code spacing: false} still turns it off. A {@code
   * VerticalLayout} keeps the record default, like in the ports; the Java fluent default is
   * unchanged.
   *
   * <p>Likewise a YAML {@code FoldoutPanel} with neither {@code open:} nor {@code autoOpen:} gets
   * {@code autoOpen: true}: the author did not decide, so the renderer opens it while it fits (a
   * primitive {@code open} would otherwise read as false and fold it with room to spare). The
   * browser expander applies the same default; the Java fluent default is unchanged.
   */
  static com.fasterxml.jackson.databind.Module spacedRowsByDefault() {
    var module = new com.fasterxml.jackson.databind.module.SimpleModule("mateu-yaml-spacing");
    module.setDeserializerModifier(
        new com.fasterxml.jackson.databind.deser.BeanDeserializerModifier() {
          @Override
          public com.fasterxml.jackson.databind.JsonDeserializer<?> modifyDeserializer(
              com.fasterxml.jackson.databind.DeserializationConfig config,
              com.fasterxml.jackson.databind.BeanDescription description,
              com.fasterxml.jackson.databind.JsonDeserializer<?> deserializer) {
            if (description.getBeanClass() == io.mateu.uidl.data.HorizontalLayout.class) {
              return new SpacingDefault(deserializer, "spacing");
            }
            if (description.getBeanClass() == io.mateu.uidl.data.FoldoutPanel.class) {
              return new SpacingDefault(deserializer, "autoOpen", "open");
            }
            if (description.getBeanClass() == io.mateu.uidl.data.Button.class) {
              return new InertButton(deserializer);
            }
            return deserializer;
          }
        });
    return module;
  }

  /**
   * Reads the record's keys, adds {@code <key>: true} when none of the given keys is present, then
   * builds the record.
   */
  static final class SpacingDefault
      extends com.fasterxml.jackson.databind.deser.std.DelegatingDeserializer {

    private final String key;
    private final String[] unlessPresent;

    SpacingDefault(
        com.fasterxml.jackson.databind.JsonDeserializer<?> delegate,
        String key,
        String... unlessPresent) {
      super(delegate);
      this.key = key;
      this.unlessPresent = unlessPresent;
    }

    @Override
    protected com.fasterxml.jackson.databind.JsonDeserializer<?> newDelegatingInstance(
        com.fasterxml.jackson.databind.JsonDeserializer<?> newDelegatee) {
      return new SpacingDefault(newDelegatee, key, unlessPresent);
    }

    @Override
    public Object deserialize(
        com.fasterxml.jackson.core.JsonParser parser,
        com.fasterxml.jackson.databind.DeserializationContext context)
        throws java.io.IOException {
      com.fasterxml.jackson.databind.JsonNode tree = context.readTree(parser);
      if (tree instanceof com.fasterxml.jackson.databind.node.ObjectNode object
          && !object.has(key)
          && java.util.Arrays.stream(unlessPresent).noneMatch(object::has)) {
        object.put(key, true);
      }
      var replay = tree.traverse(parser.getCodec());
      replay.nextToken();
      return _delegatee.deserialize(replay, context);
    }
  }

  /**
   * A YAML {@code Button} that declares no action ({@code actionId:}) and no {@code actionable:} (a
   * route) is INERT: it reaches the wire with no action id. The fluent record derives one from the
   * label (the Java convention: {@code new Button("Save")} runs {@code save()}), which a page
   * written as data never meant — renderers dispatched the label's echo and the server answered 403
   * "not allowed" for a button that does nothing (GA Explorer pass, F3). Marked with a blank {@code
   * actionId}, which {@code FluentHandlerButtons.actionIdOf} sends as none.
   */
  static final class InertButton
      extends com.fasterxml.jackson.databind.deser.std.DelegatingDeserializer {

    InertButton(com.fasterxml.jackson.databind.JsonDeserializer<?> delegate) {
      super(delegate);
    }

    @Override
    protected com.fasterxml.jackson.databind.JsonDeserializer<?> newDelegatingInstance(
        com.fasterxml.jackson.databind.JsonDeserializer<?> newDelegatee) {
      return new InertButton(newDelegatee);
    }

    @Override
    public Object deserialize(
        com.fasterxml.jackson.core.JsonParser parser,
        com.fasterxml.jackson.databind.DeserializationContext context)
        throws java.io.IOException {
      com.fasterxml.jackson.databind.JsonNode tree = context.readTree(parser);
      if (tree instanceof com.fasterxml.jackson.databind.node.ObjectNode object
          && !object.hasNonNull("actionId")
          && !object.hasNonNull("actionable")) {
        object.put("actionId", "");
      }
      var replay = tree.traverse(parser.getCodec());
      replay.nextToken();
      return _delegatee.deserialize(replay, context);
    }
  }

  static ObjectMapper create() {
    var mapper = new ObjectMapper(SpecsYaml.factory());
    mapper.registerModule(new JavaTimeModule());
    mapper.registerModule(spacedRowsByDefault());
    // A definition may carry authoring-only keys the model does not model — a `$schema` reference
    // (for editor IntelliSense) or a future field — so unknown properties are ignored rather than
    // rejected. Without this a bare-component page with `$schema:` would fail to deserialize.
    mapper.configure(
        com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

    // A `- null` (or a bare `-`) list item is never meaningful in a definition, and every mapper
    // would have to guard against it — a crafted one used to answer cleanly but log an ERROR with a
    // stack on every anonymous preview. The loader drops them.
    for (var listType :
        List.of(java.util.List.class, java.util.Set.class, java.util.Collection.class)) {
      mapper
          .configOverride(listType)
          .setSetterInfo(
              com.fasterxml.jackson.annotation.JsonSetter.Value.forContentNulls(
                  com.fasterxml.jackson.annotation.Nulls.SKIP));
    }

    mapper.addMixIn(Component.class, PolymorphicMixin.class);
    mapper.addMixIn(Actionable.class, PolymorphicMixin.class);
    // A `toolbar:`/`buttons:` list is typed UserTrigger, and the generated schema has always
    // advertised it (Button | ButtonGroup) — but without the mixin Jackson could not build one, so
    // the whole definition failed to parse and the page fell back to "Not found". The schema and
    // the mapper have to agree on what is authorable.
    mapper.addMixIn(UserTrigger.class, PolymorphicMixin.class);
    mapper.addMixIn(GridContent.class, PolymorphicMixin.class);
    // The flow-effect Trigger family, authored as a `triggers:` list beside `layout:`/`actions:` on
    // a definition-only page (no view model). TriggerMapper already maps every Trigger record a
    // TriggersSupplier yields; SeededYamlPage IS that supplier. Without the mixin + subtypes
    // Jackson
    // could not build one, so a `triggers:` list would fail to parse and take the whole page with
    // it.
    mapper.addMixIn(Trigger.class, PolymorphicMixin.class);
    // The declared-flow Step verbs (coherence-plan #3), authored as a `steps:` list on an
    // `actions:`
    // entry of a definition-only page (no view model). Each lowers to a wire command in
    // CommandMapper;
    // without the mixin + subtypes Jackson could not build a sealed Step, so `steps:` silently
    // failed
    // to parse and the action was dropped.
    mapper.addMixIn(io.mateu.uidl.fluent.Step.class, PolymorphicMixin.class);
    // a page's `template:` — one record per design-system page template, by its `type`
    mapper.addMixIn(io.mateu.uidl.fluent.FormTemplate.class, PolymorphicMixin.class);

    mapper.registerSubtypes(
        new NamedType(AppShell.class, "AppShell"),
        new NamedType(io.mateu.uidl.data.ItemOverviewPage.class, "ItemOverviewPage"),
        new NamedType(io.mateu.uidl.data.WelcomePage.class, "WelcomePage"),
        new NamedType(io.mateu.uidl.data.DashboardLandingPage.class, "DashboardLandingPage"),
        new NamedType(io.mateu.uidl.data.GeneralOverviewPage.class, "GeneralOverviewPage"),
        new NamedType(io.mateu.uidl.data.CollectionDetailPage.class, "CollectionDetailPage"),
        new NamedType(io.mateu.uidl.data.FoldoutPage.class, "FoldoutPage"),
        new NamedType(io.mateu.uidl.data.GuidedProcessPage.class, "GuidedProcessPage"),
        new NamedType(io.mateu.uidl.data.DataManagementPage.class, "DataManagementPage"),
        new NamedType(io.mateu.uidl.data.HeroSearchPage.class, "HeroSearchPage"),
        new NamedType(io.mateu.uidl.data.AdvancedCreateEditPage.class, "AdvancedCreateEditPage"),
        new NamedType(io.mateu.uidl.data.MultimediaContentPage.class, "MultimediaContentPage"),
        new NamedType(io.mateu.uidl.data.MessagePage.class, "MessagePage"),
        // never authored: what LoadedNodes makes of a component with a `load:`
        new NamedType(io.mateu.uidl.data.LoadedPart.class, "LoadedPart"),
        new NamedType(AccordionLayout.class, "AccordionLayout"),
        new NamedType(AccordionPanel.class, "AccordionPanel"),
        new NamedType(Anchor.class, "Anchor"),
        new NamedType(AppData.class, "AppData"),
        new NamedType(AppState.class, "AppState"),
        new NamedType(Avatar.class, "Avatar"),
        new NamedType(AvatarGroup.class, "AvatarGroup"),
        new NamedType(Badge.class, "Badge"),
        new NamedType(BoardLayout.class, "BoardLayout"),
        new NamedType(BoardLayoutItem.class, "BoardLayoutItem"),
        new NamedType(BoardLayoutRow.class, "BoardLayoutRow"),
        new NamedType(Bpmn.class, "Bpmn"),
        new NamedType(Breadcrumbs.class, "Breadcrumbs"),
        new NamedType(Button.class, "Button"),
        new NamedType(Card.class, "Card"),
        new NamedType(CarouselLayout.class, "CarouselLayout"),
        new NamedType(Chart.class, "Chart"),
        new NamedType(Chat.class, "Chat"),
        new NamedType(ConfirmDialog.class, "ConfirmDialog"),
        new NamedType(Container.class, "Container"),
        new NamedType(ContextMenu.class, "ContextMenu"),
        new NamedType(CookieConsent.class, "CookieConsent"),
        new NamedType(CustomComponent.class, "CustomComponent"),
        new NamedType(CustomField.class, "CustomField"),
        new NamedType(Data.class, "Data"),
        new NamedType(Details.class, "Details"),
        new NamedType(Dialog.class, "Dialog"),
        new NamedType(Directory.class, "Directory"),
        new NamedType(Drawer.class, "Drawer"),
        new NamedType(Div.class, "Div"),
        new NamedType(Element.class, "Element"),
        new NamedType(FormEditor.class, "FormEditor"),
        new NamedType(Partial.class, "Partial"),
        new NamedType(FormField.class, "FormField"),
        new NamedType(FormItem.class, "FormItem"),
        new NamedType(FormLayout.class, "FormLayout"),
        new NamedType(FormRow.class, "FormRow"),
        new NamedType(FormSection.class, "FormSection"),
        new NamedType(FormSubSection.class, "FormSubSection"),
        new NamedType(FullWidth.class, "FullWidth"),
        new NamedType(FutureComponent.class, "FutureComponent"),
        new NamedType(Grid.class, "Grid"),
        new NamedType(GridColumn.class, "GridColumn"),
        new NamedType(GridGroupColumn.class, "GridGroupColumn"),
        new NamedType(HorizontalLayout.class, "HorizontalLayout"),
        new NamedType(Icon.class, "Icon"),
        new NamedType(Image.class, "Image"),
        new NamedType(KPI.class, "KPI"),
        new NamedType(Listing.class, "Listing"),
        new NamedType(Map.class, "Map"),
        new NamedType(Markdown.class, "Markdown"),
        new NamedType(io.mateu.uidl.data.Code.class, "Code"),
        new NamedType(MasterDetailLayout.class, "MasterDetailLayout"),
        new NamedType(MessageInput.class, "MessageInput"),
        new NamedType(MessageList.class, "MessageList"),
        new NamedType(MicroFrontend.class, "MicroFrontend"),
        new NamedType(io.mateu.uidl.data.ContentSlot.class, "ContentSlot"),
        new NamedType(Notification.class, "Notification"),
        new NamedType(Popover.class, "Popover"),
        new NamedType(ProgressBar.class, "ProgressBar"),
        new NamedType(Scroller.class, "Scroller"),
        new NamedType(SplitLayout.class, "SplitLayout"),
        new NamedType(State.class, "State"),
        new NamedType(Tab.class, "Tab"),
        new NamedType(TabLayout.class, "TabLayout"),
        new NamedType(Text.class, "Text"),
        new NamedType(Tooltip.class, "Tooltip"),
        new NamedType(VerticalLayout.class, "VerticalLayout"),
        new NamedType(VirtualList.class, "VirtualList"),
        new NamedType(Workflow.class, "Workflow"),
        // The rest of the authoring catalogue. These were authorable per the generated schema but
        // never registered here, so a YAML page using any of them failed to deserialise — the same
        // drift that hid Listing. YamlComponentRegistrationTest now pins this list against the
        // schema.
        new NamedType(AddOnPicker.class, "AddOnPicker"),
        new NamedType(BulletedList.class, "BulletedList"),
        new NamedType(io.mateu.uidl.data.ActionPanel.class, "ActionPanel"),
        new NamedType(io.mateu.uidl.data.RecordMerge.class, "RecordMerge"),
        new NamedType(io.mateu.uidl.data.MatrixGrid.class, "MatrixGrid"),
        new NamedType(io.mateu.uidl.data.DropZone.class, "DropZone"),
        new NamedType(ButtonGroup.class, "ButtonGroup"),
        new NamedType(io.mateu.uidl.data.ActionSection.class, "ActionSection"),
        new NamedType(Calendar.class, "Calendar"),
        new NamedType(CalloutCard.class, "CalloutCard"),
        new NamedType(Checklist.class, "Checklist"),
        new NamedType(CommentThread.class, "CommentThread"),
        new NamedType(ComparisonCard.class, "ComparisonCard"),
        new NamedType(DashboardLayout.class, "DashboardLayout"),
        new NamedType(ResponsiveGrid.class, "ResponsiveGrid"),
        new NamedType(Slotted.class, "Slotted"),
        new NamedType(DashboardPanel.class, "DashboardPanel"),
        new NamedType(EmbeddedView.class, "EmbeddedView"),
        new NamedType(EmptyState.class, "EmptyState"),
        new NamedType(io.mateu.uidl.data.NotFound.class, "NotFound"),
        new NamedType(EntityHeader.class, "EntityHeader"),
        new NamedType(Faq.class, "Faq"),
        new NamedType(FeatureGrid.class, "FeatureGrid"),
        new NamedType(FileList.class, "FileList"),
        new NamedType(FoldoutLayout.class, "FoldoutLayout"),
        new NamedType(FoldoutPanel.class, "FoldoutPanel"),
        new NamedType(Form.class, "Form"),
        new NamedType(Funnel.class, "Funnel"),
        new NamedType(Gantt.class, "Gantt"),
        new NamedType(Heatmap.class, "Heatmap"),
        new NamedType(HeroSection.class, "HeroSection"),
        new NamedType(Kanban.class, "Kanban"),
        new NamedType(Ledger.class, "Ledger"),
        new NamedType(MenuBar.class, "MenuBar"),
        new NamedType(Meter.class, "Meter"),
        new NamedType(MetricCard.class, "MetricCard"),
        new NamedType(Notice.class, "Notice"),
        new NamedType(OfferCard.class, "OfferCard"),
        new NamedType(OrgChart.class, "OrgChart"),
        new NamedType(PaymentPicker.class, "PaymentPicker"),
        new NamedType(PlanningBoard.class, "PlanningBoard"),
        new NamedType(PricingTable.class, "PricingTable"),
        new NamedType(ProcessMonitor.class, "ProcessMonitor"),
        new NamedType(ProgressSteps.class, "ProgressSteps"),
        new NamedType(ComponentRef.class, "ComponentRef"),
        new NamedType(
            io.mateu.core.application.security.FixedComponentRef.class,
            io.mateu.core.application.security.FixedComponentRef.TYPE),
        new NamedType(ResourceGrid.class, "ResourceGrid"),
        new NamedType(Scoreboard.class, "Scoreboard"),
        new NamedType(Separator.class, "Separator"),
        new NamedType(Skeleton.class, "Skeleton"),
        new NamedType(Stat.class, "Stat"),
        new NamedType(StatusList.class, "StatusList"),
        new NamedType(TaskProgress.class, "TaskProgress"),
        new NamedType(TaskQueue.class, "TaskQueue"),
        new NamedType(Testimonials.class, "Testimonials"),
        new NamedType(Timeline.class, "Timeline"),
        new NamedType(TrendChart.class, "TrendChart"),
        new NamedType(ContentLink.class, "ContentLink"),
        new NamedType(FieldLink.class, "FieldLink"),
        new NamedType(Menu.class, "Menu"),
        new NamedType(MenuSeparator.class, "MenuSeparator"),
        new NamedType(MethodLink.class, "MethodLink"),
        new NamedType(RemoteMenu.class, "RemoteMenu"),
        new NamedType(RouteLink.class, "RouteLink"),
        // A menu leaf that RUNS rules (a RunAction naming a shell flow) instead of navigating: the
        // schema always advertised it, but without the subtype a shell authoring one did not parse.
        new NamedType(io.mateu.uidl.data.RuleLink.class, "RuleLink"),
        // The Trigger family (names = simple class names, matching the generated schema).
        new NamedType(io.mateu.uidl.fluent.OnLoadTrigger.class, "OnLoadTrigger"),
        new NamedType(io.mateu.uidl.fluent.OnCustomEventTrigger.class, "OnCustomEventTrigger"),
        new NamedType(io.mateu.uidl.fluent.OnValueChangeTrigger.class, "OnValueChangeTrigger"),
        new NamedType(io.mateu.uidl.fluent.OnSuccessTrigger.class, "OnSuccessTrigger"),
        new NamedType(io.mateu.uidl.fluent.OnErrorTrigger.class, "OnErrorTrigger"),
        new NamedType(io.mateu.uidl.fluent.AutoSaveTrigger.class, "AutoSaveTrigger"),
        // The declared-flow Step verbs (names = simple class names, matching the generated schema).
        new NamedType(io.mateu.uidl.fluent.Step.Navigate.class, "Navigate"),
        new NamedType(io.mateu.uidl.fluent.Step.Emit.class, "Emit"),
        new NamedType(io.mateu.uidl.fluent.Step.CloseOverlay.class, "CloseOverlay"),
        new NamedType(io.mateu.uidl.fluent.Step.RunAction.class, "RunAction"),
        new NamedType(io.mateu.uidl.fluent.Step.MarkClean.class, "MarkClean"),
        new NamedType(io.mateu.uidl.fluent.Step.MarkDirty.class, "MarkDirty"));

    return mapper;
  }
}
