// GENERATED from backend/shared/uidl/wire-schema.json by `cargo run -p wire-gen`: do not edit.

use super::{wire_enum, wire_object, wire_union};
use serde_json::Value;
use std::collections::BTreeMap;

/// The version of the wire these types describe.
pub const WIRE_VERSION: &str = "3.0";

wire_object! { AccordionLayoutDto "AccordionLayout" {
    panels "panels": Vec<AccordionPanelDto>,
    variant "variant": Box<AccordionLayoutVariantDto>,
} }

wire_enum! { AccordionLayoutVariantDto {
    Filled = "filled",
    Small = "small",
    Reverse = "reverse",
} }

wire_object! { AccordionPanelDto "AccordionPanel" {
    active "active": bool,
    disabled "disabled": bool,
    id "id": String,
    label "label": String,
} }

wire_object! { ActionDto {
    background "background": bool,
    bubble "bubble": bool,
    busy_label "busyLabel": String,
    commands "commands": Vec<UICommandDto>,
    confirmation_required "confirmationRequired": bool,
    confirmation_texts "confirmationTexts": Box<ConfirmationTextsDto>,
    custom_event "customEvent": Box<CustomEventDto>,
    fields_to_validate "fieldsToValidate": String,
    href "href": String,
    id "id": String,
    idempotent "idempotent": bool,
    js "js": String,
    modal_style "modalStyle": String,
    modal_title "modalTitle": String,
    offline "offline": String,
    rest_action "restAction": Box<RestActionDto>,
    rows_selected_required "rowsSelectedRequired": bool,
    shortcut "shortcut": String,
    sse "sse": bool,
    timeout_millis "timeoutMillis": i64,
    validation_required "validationRequired": bool,
} }

wire_object! { ActionOriginDto {
    control_id "controlId": String,
    field_id "fieldId": String,
    kind "kind": String,
} }

wire_object! { ActionPanelCategoryDto {
    actions "actions": Vec<ActionPanelItemDto>,
    title "title": String,
} }

wire_object! { ActionPanelDto "ActionPanel" {
    categories "categories": Vec<ActionPanelCategoryDto>,
    columns "columns": i64,
    hide_unpopulated_toggle "hideUnpopulatedToggle": bool,
    inline "inline": bool,
    label "label": String,
    max_per_category "maxPerCategory": i64,
    overlay "overlay": bool,
    shortcut "shortcut": String,
} }

wire_object! { ActionPanelItemDto {
    action_id "actionId": String,
    count "count": i64,
    disabled "disabled": bool,
    label "label": String,
    parameters "parameters": BTreeMap<String, Value>,
    populated "populated": bool,
} }

wire_object! { AddOnDto {
    added "added": bool,
    description "description": String,
    icon "icon": String,
    id "id": String,
    included_label "includedLabel": String,
    price "price": f64,
    title "title": String,
    unit "unit": String,
} }

wire_object! { AddOnPickerDto "AddOnPicker" {
    action_id "actionId": String,
    currency "currency": String,
    items "items": Vec<AddOnDto>,
    total_label "totalLabel": String,
} }

wire_object! { AnchorDto "Anchor" {
    target "target": String,
    text "text": String,
    url "url": String,
} }

wire_object! { AppContextSelectorDto {
    default_value "defaultValue": Value,
    field_name "fieldName": String,
    label "label": String,
    options "options": Vec<OptionDto>,
    options_source "optionsSource": Box<RestDataSourceDto>,
} }

wire_object! { AppDescriptorDto {
    description "description": String,
    disabled "disabled": bool,
    icon "icon": String,
    name "name": String,
    url "url": String,
} }

wire_object! { AppDto "App" {
    accent_color "accentColor": String,
    access_keys "accessKeys": bool,
    action_catalogue "actionCatalogue": Vec<ActionDto>,
    actions "actions": Vec<ActionDto>,
    agent_push "agentPush": bool,
    app_data_source "appDataSource": Box<RestDataSourceDto>,
    apps "apps": Vec<AppDescriptorDto>,
    ask_icon "askIcon": String,
    ask_label "askLabel": String,
    back_label "backLabel": String,
    back_route "backRoute": String,
    chromeless "chromeless": bool,
    command_center_enabled "commandCenterEnabled": bool,
    components "components": Vec<ComponentEntryDto>,
    context_actions "contextActions": Vec<AppHeaderActionDto>,
    context_selectors "contextSelectors": Vec<AppContextSelectorDto>,
    conversations_url "conversationsUrl": String,
    css_classes "cssClasses": String,
    default_color_scheme "defaultColorScheme": String,
    density "density": String,
    density_toggle "densityToggle": bool,
    drawer_closed "drawerClosed": bool,
    fabs "fabs": Vec<FabDto>,
    favicon "favicon": String,
    follow_label "followLabel": String,
    following_label "followingLabel": String,
    global_search_enabled "globalSearchEnabled": bool,
    global_search_source "globalSearchSource": Box<RestDataSourceDto>,
    header_values "headerValues": Vec<HeaderValueDto>,
    home "home": Box<ComponentDto>,
    home_base_url "homeBaseUrl": String,
    home_consumed_route "homeConsumedRoute": String,
    home_route "homeRoute": String,
    home_server_side_type "homeServerSideType": String,
    home_uri_prefix "homeUriPrefix": String,
    icon "icon": String,
    idle_session "idleSession": Box<IdleSessionDto>,
    layout "layout": Box<AppLayoutDto>,
    live_updates "liveUpdates": bool,
    locale "locale": String,
    login_url "loginUrl": String,
    logo "logo": String,
    logout_url "logoutUrl": String,
    mcp_url "mcpUrl": String,
    menu "menu": Vec<MenuOptionDto>,
    mobile_qr "mobileQr": bool,
    mock_sources "mockSources": bool,
    no_breadcrumbs "noBreadcrumbs": bool,
    notifications_enabled "notificationsEnabled": bool,
    notifications_read_source "notificationsReadSource": Box<RestDataSourceDto>,
    notifications_source "notificationsSource": Box<RestDataSourceDto>,
    offline "offline": bool,
    os_notifications "osNotifications": bool,
    page_width "pageWidth": String,
    presence "presence": bool,
    push_notifications "pushNotifications": bool,
    required_capabilities "requiredCapabilities": Vec<String>,
    rest_sources "restSources": Vec<RestSourceEntryDto>,
    root_route "rootRoute": String,
    route "route": String,
    saved_views_on_server "savedViewsOnServer": bool,
    server_side_type "serverSideType": String,
    shortcuts "shortcuts": Vec<AppShortcutDto>,
    sse_url "sseUrl": String,
    style "style": String,
    subtitle "subtitle": String,
    theme_toggle "themeToggle": bool,
    title "title": String,
    total_menu_options "totalMenuOptions": i64,
    upload_url "uploadUrl": String,
    user "user": Box<UserProfileDto>,
    variant "variant": Box<AppVariantDto>,
    web_mcp "webMcp": bool,
    welcome_message "welcomeMessage": String,
} }

wire_object! { AppHeaderActionDto {
    action_id "actionId": String,
    children "children": Vec<AppHeaderActionDto>,
    confirm "confirm": String,
    disabled "disabled": bool,
    disabled_reason "disabledReason": String,
    enabled_when "enabledWhen": String,
    icon "icon": String,
    label "label": String,
    route "route": String,
    section "section": String,
    separator_before "separatorBefore": bool,
    visible_when "visibleWhen": String,
} }

wire_enum! { AppLayoutDto {
    SingleSlot = "SINGLE_SLOT",
    Split = "SPLIT",
} }

wire_object! { AppShortcutDto {
    action_id "actionId": String,
    code "code": String,
    key "key": String,
    label "label": String,
    route "route": String,
} }

wire_enum! { AppVariantDto {
    HamburgerMenu = "HAMBURGER_MENU",
    HamburgerSections = "HAMBURGER_SECTIONS",
    MenuOnLeft = "MENU_ON_LEFT",
    MenuOnTop = "MENU_ON_TOP",
    Tabs = "TABS",
    Tiles = "TILES",
    Rail = "RAIL",
    Auto = "AUTO",
    Mediator = "MEDIATOR",
} }

wire_object! { AutoSaveTriggerDto "AutoSave" {
    action_id "actionId": String,
    debounce_millis "debounceMillis": i64,
} }

wire_object! { AvatarDto "Avatar" {
    abbreviation "abbreviation": String,
    image "image": String,
    name "name": String,
} }

wire_object! { AvatarGroupDto "AvatarGroup" {
    avatars "avatars": Vec<AvatarDto>,
    max_items_visible "maxItemsVisible": i64,
} }

wire_object! { BadgeDto "Badge" {
    color "color": String,
    icon_on_left "iconOnLeft": String,
    icon_on_right "iconOnRight": String,
    pill "pill": bool,
    primary "primary": bool,
    small "small": bool,
    text "text": String,
} }

wire_object! { BannerDto {
    description "description": String,
    has_close_button "hasCloseButton": bool,
    has_icon "hasIcon": bool,
    theme "theme": Box<BannerThemeDto>,
    timeout_seconds "timeoutSeconds": i64,
    title "title": String,
} }

wire_enum! { BannerThemeDto {
    None = "NONE",
    Info = "INFO",
    Success = "SUCCESS",
    Warning = "WARNING",
    Danger = "DANGER",
    Contrast = "CONTRAST",
    Secondary = "SECONDARY",
    Light = "LIGHT",
} }

wire_object! { BoardLayoutDto "BoardLayout" {
    rows "rows": Vec<BoardLayoutRowDto>,
} }

wire_object! { BoardLayoutItemDto "BoardLayoutItem" {
    board_cols "boardCols": i64,
    content "content": Vec<ClientSideComponentDto>,
} }

wire_object! { BoardLayoutRowDto "BoardLayoutRow" {
    content "content": Vec<ClientSideComponentDto>,
} }

wire_object! { BpmnDto "Bpmn" {
    xml "xml": String,
} }

wire_object! { BreadcrumbDto {
    link "link": String,
    text "text": String,
} }

wire_object! { BreadcrumbsDto "Breadcrumbs" {
    breadcrumbs "breadcrumbs": Vec<BreadcrumbDto>,
    current_item_text "currentItemText": String,
} }

wire_object! { BulletedListDto "BulletedList" {
    items "items": Vec<String>,
} }

wire_enum! { ButtonColorDto {
    None = "none",
    Success = "success",
    Error = "error",
    Warning = "warning",
    Contrast = "contrast",
    Normal = "normal",
} }

wire_object! { ButtonDto "Button" {
    action_id "actionId": String,
    autofocus "autofocus": bool,
    button_style "buttonStyle": Box<ButtonStyleDto>,
    children "children": Vec<ButtonDto>,
    color "color": Box<ButtonColorDto>,
    confirm "confirm": String,
    disabled "disabled": bool,
    disabled_reason "disabledReason": String,
    enabled_when "enabledWhen": String,
    icon_on_left "iconOnLeft": String,
    icon_on_right "iconOnRight": String,
    image "image": String,
    label "label": String,
    parameters "parameters": Value,
    route "route": String,
    rows_selected_required "rowsSelectedRequired": bool,
    section "section": String,
    separator_before "separatorBefore": bool,
    shortcut "shortcut": String,
    size "size": Box<ButtonSizeDto>,
    split "split": bool,
    variant "variant": Box<ButtonVariantDto>,
    visible_when "visibleWhen": String,
} }

wire_enum! { ButtonSizeDto {
    None = "none",
    Small = "small",
    Normal = "normal",
    Large = "large",
} }

wire_enum! { ButtonStyleDto {
    Primary = "primary",
    Secondary = "secondary",
    Tertiary = "tertiary",
    TertiaryInline = "tertiaryInline",
} }

wire_enum! { ButtonVariantDto {
    Danger = "danger",
    Warning = "warning",
    Error = "error",
} }

wire_object! { CalendarDayDto {
    date "date": String,
    label "label": String,
    tone "tone": String,
} }

wire_object! { CalendarDto "Calendar" {
    day_action_id "dayActionId": String,
    days "days": Vec<CalendarDayDto>,
    events "events": Vec<CalendarEventDto>,
    month "month": String,
    past_days "pastDays": i64,
    rolling_days "rollingDays": i64,
    view "view": String,
    view_action_id "viewActionId": String,
    views "views": Vec<String>,
} }

wire_object! { CalendarEventDto {
    action_id "actionId": String,
    color "color": String,
    date "date": String,
    end_date "endDate": String,
    end_time "endTime": String,
    id "id": String,
    start_time "startTime": String,
    title "title": String,
} }

wire_object! { CalloutCardDto "CalloutCard" {
    action_id "actionId": String,
    cta_label "ctaLabel": String,
    description "description": String,
    icon "icon": String,
    theme "theme": String,
    title "title": String,
} }

wire_object! { CardDto "Card" {
    content "content": Box<ComponentDto>,
    footer "footer": Box<ComponentDto>,
    header "header": Box<ComponentDto>,
    header_prefix "headerPrefix": Box<ComponentDto>,
    header_suffix "headerSuffix": Box<ComponentDto>,
    media "media": Box<ComponentDto>,
    subtitle "subtitle": Box<ComponentDto>,
    title "title": Box<ComponentDto>,
    variants "variants": Vec<CardVariantDto>,
} }

wire_enum! { CardVariantDto {
    Outlined = "outlined",
    Elevated = "elevated",
    Horizontal = "horizontal",
    StretchMedia = "stretchMedia",
    CoverMedia = "coverMedia",
} }

wire_object! { CarouselLayoutDto "CarouselLayout" {
    alt "alt": bool,
    animating "animating": bool,
    auto "auto": bool,
    direction "direction": Box<OrientationDto>,
    disable_keys "disableKeys": bool,
    disable_swipe "disableSwipe": bool,
    disabled "disabled": bool,
    dots "dots": bool,
    duration "duration": i64,
    end "end": bool,
    r#loop "loop": bool,
    nav "nav": bool,
    selected "selected": i64,
    total "total": i64,
} }

wire_object! { ChartAxisScaleDto {
    begin_at_zero "beginAtZero": bool,
} }

wire_object! { ChartDataDto {
    datasets "datasets": Vec<ChartDatasetDto>,
    labels "labels": Vec<String>,
} }

wire_object! { ChartDatasetDto {
    data "data": Vec<f64>,
    label "label": String,
} }

wire_object! { ChartDto "Chart" {
    action_id "actionId": String,
    chart_data "chartData": Box<ChartDataDto>,
    chart_options "chartOptions": Box<ChartOptionsDto>,
    chart_type "chartType": Box<ChartTypeDto>,
} }

wire_object! { ChartOptionsDto {
    maintain_aspect_ratio "maintainAspectRatio": bool,
    scales "scales": Box<ChartScalesDto>,
} }

wire_object! { ChartScalesDto {
    y "y": Box<ChartAxisScaleDto>,
    z "z": Box<ChartAxisScaleDto>,
} }

wire_enum! { ChartTypeDto {
    Bar = "bar",
    Line = "line",
    Scatter = "scatter",
    PolarArea = "polarArea",
    Bubble = "bubble",
    Pie = "pie",
    Doughnut = "doughnut",
    Radar = "radar",
} }

wire_object! { ChatDto "Chat" {
    sse_url "sseUrl": String,
    upload_url "uploadUrl": String,
} }

wire_object! { ChecklistDto "Checklist" {
    items "items": Vec<ChecklistItemDto>,
    title "title": String,
} }

wire_object! { ChecklistItemDto {
    action_id "actionId": String,
    done "done": bool,
    id "id": String,
    label "label": String,
} }

wire_object! { ChipDto {
    color "color": String,
    label "label": String,
} }

wire_object! { ClientSideComponentDto "ClientSide" {
    children "children": Vec<ComponentDto>,
    css_classes "cssClasses": String,
    id "id": String,
    load "load": Box<LoadDto>,
    metadata "metadata": Box<ComponentMetadataDto>,
    sizing "sizing": String,
    slot "slot": String,
    style "style": String,
} }

wire_object! { CodeDto "Code" {
    before "before": String,
    code "code": String,
    file_name "fileName": String,
    first_line "firstLine": i64,
    language "language": String,
    line_action_id "lineActionId": String,
    line_numbers "lineNumbers": bool,
    notes "notes": Vec<CodeNoteDto>,
    side_by_side "sideBySide": bool,
    wrap_lines "wrapLines": bool,
} }

wire_object! { CodeNoteDto {
    content "content": Box<ComponentDto>,
    end_line "endLine": i64,
    line "line": i64,
    side "side": String,
} }

wire_object! { CommentDto {
    author "author": String,
    avatar "avatar": String,
    id "id": String,
    replies "replies": Vec<CommentDto>,
    text "text": String,
    timestamp "timestamp": String,
} }

wire_object! { CommentThreadDto "CommentThread" {
    comments "comments": Vec<CommentDto>,
} }

wire_object! { ComparisonCardDto "ComparisonCard" {
    delta "delta": String,
    left_label "leftLabel": String,
    left_value "leftValue": String,
    lower_is_better "lowerIsBetter": bool,
    right_label "rightLabel": String,
    right_value "rightValue": String,
    title "title": String,
    trend "trend": String,
} }

wire_union! { ComponentDto {
    ClientSide(ClientSideComponentDto),
    ServerSide(ServerSideComponentDto),
} }

wire_object! { ComponentEntryDto {
    component "component": Box<ComponentDto>,
    name "name": String,
} }

wire_union! { ComponentMetadataDto {
    AccordionLayout(AccordionLayoutDto),
    AccordionPanel(AccordionPanelDto),
    ActionPanel(ActionPanelDto),
    AddOnPicker(AddOnPickerDto),
    Anchor(AnchorDto),
    App(AppDto),
    Avatar(AvatarDto),
    AvatarGroup(AvatarGroupDto),
    Badge(BadgeDto),
    BoardLayout(BoardLayoutDto),
    BoardLayoutItem(BoardLayoutItemDto),
    BoardLayoutRow(BoardLayoutRowDto),
    Bpmn(BpmnDto),
    Breadcrumbs(BreadcrumbsDto),
    BulletedList(BulletedListDto),
    Button(ButtonDto),
    Calendar(CalendarDto),
    CalloutCard(CalloutCardDto),
    Card(CardDto),
    CarouselLayout(CarouselLayoutDto),
    Chart(ChartDto),
    Chat(ChatDto),
    Checklist(ChecklistDto),
    Code(CodeDto),
    CommentThread(CommentThreadDto),
    ComparisonCard(ComparisonCardDto),
    ConfirmDialog(ConfirmDialogDto),
    Container(ContainerDto),
    ContentLayout(ContentLayoutDto),
    ContextMenu(ContextMenuDto),
    CookieConsent(CookieConsentDto),
    Crud(CrudlDto),
    CustomComponent(CustomComponentDto),
    CustomField(CustomFieldDto),
    DashboardLayout(DashboardLayoutDto),
    DashboardPanel(DashboardPanelDto),
    Details(DetailsDto),
    Dialog(DialogDto),
    Directory(DirectoryDto),
    Div(DivDto),
    Drawer(DrawerDto),
    DropZone(DropZoneDto),
    Element(ElementDto),
    EmptyState(EmptyStateDto),
    EntityHeader(EntityHeaderDto),
    Faq(FaqDto),
    FeatureGrid(FeatureGridDto),
    FileList(FileListDto),
    FoldoutLayout(FoldoutLayoutDto),
    Form(FormDto),
    FormEditor(FormEditorDto),
    FormField(FormFieldDto),
    FormItem(FormItemDto),
    FormLayout(FormLayoutDto),
    FormRow(FormRowDto),
    FormSection(FormSectionDto),
    FormSubSection(FormSubSectionDto),
    FullWidth(FullWidthDto),
    Funnel(FunnelDto),
    Gantt(GanttDto),
    Grid(GridDto),
    GridColumn(GridColumnDto),
    GridGroupColumn(GridGroupColumnDto),
    Heatmap(HeatmapDto),
    HeroSection(HeroSectionDto),
    HorizontalLayout(HorizontalLayoutDto),
    Icon(IconDto),
    Image(ImageDto),
    Kanban(KanbanDto),
    Ledger(LedgerDto),
    Map(MapDto),
    Markdown(MarkdownDto),
    MasterDetailLayout(MasterDetailLayoutDto),
    MatrixGrid(MatrixGridDto),
    MenuBar(MenuBarDto),
    MessageInput(MessageInputDto),
    MessageList(MessageListDto),
    Meter(MeterDto),
    MetricCard(MetricCardDto),
    MicroFrontend(MicroFrontendDto),
    NotFound(NotFoundDto),
    Notice(NoticeDto),
    Notification(NotificationDto),
    OfferCard(OfferCardDto),
    OrgChart(OrgChartDto),
    Page(PageDto),
    PaymentPicker(PaymentPickerDto),
    PlanningBoard(PlanningBoardDto),
    Popover(PopoverDto),
    PricingTable(PricingTableDto),
    ProcessMonitor(ProcessMonitorDto),
    ProgressBar(ProgressBarDto),
    ProgressSteps(ProgressStepsDto),
    RecordMerge(RecordMergeDto),
    ResourceGrid(ResourceGridDto),
    ResponsiveGrid(ResponsiveGridDto),
    Scoreboard(ScoreboardDto),
    Scroller(ScrollerDto),
    Separator(SeparatorDto),
    Skeleton(SkeletonDto),
    SplitLayout(SplitLayoutDto),
    Stat(StatDto),
    StatusList(StatusListDto),
    Tab(TabDto),
    TabLayout(TabLayoutDto),
    TaskProgress(TaskProgressDto),
    TaskQueue(TaskQueueDto),
    Testimonials(TestimonialsDto),
    Text(TextDto),
    Timeline(TimelineDto),
    Tooltip(TooltipDto),
    TrendChart(TrendChartDto),
    VerticalLayout(VerticalLayoutDto),
    VirtualList(VirtualListDto),
    Workflow(WorkflowDto),
} }

wire_object! { ConfirmDialogDto "ConfirmDialog" {
    can_cancel "canCancel": bool,
    can_reject "canReject": bool,
    cancel_action_id "cancelActionId": String,
    confirm_action_id "confirmActionId": String,
    confirm_text "confirmText": String,
    header "header": String,
    opened_condition "openedCondition": String,
    reject_action_id "rejectActionId": String,
    reject_text "rejectText": String,
} }

wire_object! { ConfirmationTextsDto {
    confirmation_text "confirmationText": String,
    denial_text "denialText": String,
    message "message": String,
    title "title": String,
} }

wire_object! { ContainerDto "Container" {
    id "id": String,
} }

wire_object! { ContentLayoutDto "ContentLayout" {
    aside_position "asidePosition": String,
    aside_sticky "asideSticky": bool,
    aside_width "asideWidth": String,
} }

wire_object! { ContextMenuDto "ContextMenu" {
    activate_on_left_click "activateOnLeftClick": bool,
    menu "menu": Vec<MenuOptionDto>,
    wrapped "wrapped": Box<ComponentDto>,
} }

wire_object! { CookieConsentDto "CookieConsent" {
    cookie_name "cookieName": String,
    dismiss "dismiss": String,
    learn_more "learnMore": String,
    learn_more_link "learnMoreLink": String,
    message "message": String,
    position "position": Box<CookieConsentPositionDto>,
    theme "theme": String,
} }

wire_enum! { CookieConsentPositionDto {
    Top = "Top",
    Bottom = "Bottom",
    TopLeft = "TopLeft",
    TopRight = "TopRight",
    BottomLeft = "BottomLeft",
    BottomRight = "BottomRight",
} }

wire_object! { CrudlDto "Crud" {
    all_rows_visible "allRowsVisible": bool,
    auto_focus_on_search_text "autoFocusOnSearchText": bool,
    bulk_bar "bulkBar": bool,
    can_edit "canEdit": bool,
    child "child": bool,
    column_borders "columnBorders": bool,
    column_reordering_allowed "columnReorderingAllowed": bool,
    columns "columns": Vec<ComponentDto>,
    compact "compact": bool,
    content_height "contentHeight": String,
    crudl_type "crudlType": Box<CrudlTypeDto>,
    detail_path "detailPath": String,
    drag_type "dragType": String,
    empty_state_message "emptyStateMessage": String,
    filters "filters": Vec<FormFieldDto>,
    filters_layout "filtersLayout": String,
    footer "footer": Vec<ComponentDto>,
    grid_layout "gridLayout": String,
    grid_layouts "gridLayouts": Vec<String>,
    grid_style "gridStyle": String,
    group_actions "groupActions": Vec<ButtonDto>,
    group_by "groupBy": String,
    group_columns "groupColumns": Vec<String>,
    group_display "groupDisplay": String,
    has_action_on_selected_row "hasActionOnSelectedRow": bool,
    header "header": Vec<ComponentDto>,
    infinite_scrolling "infiniteScrolling": bool,
    initial_page "initialPage": i64,
    lazy_column_rendering "lazyColumnRendering": bool,
    lazy_loading "lazyLoading": bool,
    multiple_row_selection_enabled "multipleRowSelectionEnabled": bool,
    no_border "noBorder": bool,
    no_row_border "noRowBorder": bool,
    on_row_selection_changed_action_id "onRowSelectionChangedActionId": String,
    page_size "pageSize": i64,
    pre_search "preSearch": Vec<ComponentDto>,
    row_route "rowRoute": String,
    row_status_field "rowStatusField": String,
    row_stripes "rowStripes": bool,
    row_tone_when "rowToneWhen": Vec<ToneRuleDto>,
    rows_selection_enabled "rowsSelectionEnabled": bool,
    rows_source "rowsSource": Box<RestDataSourceDto>,
    search_on_enter "searchOnEnter": bool,
    searchable "searchable": bool,
    selection_listened "selectionListened": bool,
    show_cards "showCards": bool,
    size "size": i64,
    subtitle "subtitle": String,
    summary_position "summaryPosition": String,
    title "title": String,
    toolbar "toolbar": Vec<ButtonDto>,
    use_button_for_detail "useButtonForDetail": bool,
    vaadin_grid_cell_background "vaadinGridCellBackground": String,
    vaadin_grid_cell_padding "vaadinGridCellPadding": String,
    wrap_cell_content "wrapCellContent": bool,
} }

wire_enum! { CrudlTypeDto {
    Table = "table",
    Card = "card",
} }

wire_object! { CustomComponentDto "CustomComponent" {
    name "name": String,
    props "props": BTreeMap<String, Value>,
} }

wire_object! { CustomEventDto {
    detail "detail": Value,
    event_name "eventName": String,
} }

wire_object! { CustomFieldDto "CustomField" {
    colspan "colspan": i64,
    content "content": Box<ComponentDto>,
    label "label": String,
} }

wire_object! { DashboardLayoutDto "DashboardLayout" {
    columns "columns": i64,
} }

wire_object! { DashboardPanelDto "DashboardPanel" {
    col_span "colSpan": i64,
    row_span "rowSpan": i64,
    subtitle "subtitle": String,
    title "title": String,
} }

wire_object! { DataPageDto {
    content "content": Vec<Value>,
    total_elements "totalElements": i64,
} }

wire_object! { DetailsDto "Details" {
    content "content": Box<ComponentDto>,
    opened "opened": bool,
    summary "summary": Box<ComponentDto>,
} }

wire_object! { DialogDto "Dialog" {
    bound_state_path "boundStatePath": String,
    close_button_on_header "closeButtonOnHeader": bool,
    content "content": Box<ComponentDto>,
    draggable "draggable": bool,
    footer "footer": Box<ComponentDto>,
    header "header": Box<ComponentDto>,
    header_title "headerTitle": String,
    height "height": String,
    id "id": String,
    initial_data "initialData": Value,
    left "left": String,
    modeless "modeless": bool,
    no_padding "noPadding": bool,
    resizable "resizable": bool,
    top "top": String,
    width "width": String,
} }

wire_object! { DirectoryDto "Directory" {
    menu "menu": Vec<MenuOptionDto>,
} }

wire_object! { DivDto "Div" {
    content "content": String,
} }

wire_object! { DrawerDto "Drawer" {
    bound_state_path "boundStatePath": String,
    collapsible "collapsible": bool,
    content "content": Box<ComponentDto>,
    footer "footer": Box<ComponentDto>,
    header "header": Box<ComponentDto>,
    header_title "headerTitle": String,
    id "id": String,
    initial_data "initialData": Value,
    layout "layout": bool,
    maximizable "maximizable": bool,
    modeless "modeless": bool,
    no_padding "noPadding": bool,
    peer_nav "peerNav": Box<PeerNavDto>,
    position "position": Box<DrawerPositionDto>,
    size "size": String,
    subtitle "subtitle": String,
    width "width": String,
} }

wire_enum! { DrawerPositionDto {
    Start = "start",
    End = "end",
    Bottom = "bottom",
} }

wire_object! { DropZoneDto "DropZone" {
    accept "accept": String,
    action_id "actionId": String,
    parameters "parameters": BTreeMap<String, Value>,
    subtitle "subtitle": String,
    title "title": String,
} }

wire_object! { ElementDto "Element" {
    attributes "attributes": BTreeMap<String, String>,
    content "content": String,
    html "html": bool,
    name "name": String,
    on "on": BTreeMap<String, String>,
} }

wire_object! { EmptyStateDto "EmptyState" {
    action_id "actionId": String,
    action_label "actionLabel": String,
    description "description": String,
    icon "icon": String,
    title "title": String,
} }

wire_object! { EntityHeaderDto "EntityHeader" {
    badges "badges": Vec<ChipDto>,
    facts "facts": Vec<FactDto>,
    metric_caption "metricCaption": String,
    metric_label "metricLabel": String,
    metric_value "metricValue": String,
    subtitle "subtitle": String,
    title "title": String,
} }

wire_object! { FabDto {
    action_id "actionId": String,
    button_style "buttonStyle": String,
    icon "icon": String,
    id "id": String,
    label "label": String,
} }

wire_object! { FactDto {
    action_id "actionId": String,
    action_label "actionLabel": String,
    icon "icon": String,
    label "label": String,
    parameters "parameters": BTreeMap<String, Value>,
    value "value": String,
} }

wire_object! { FaqDto "Faq" {
    items "items": Vec<FaqItemDto>,
} }

wire_object! { FaqItemDto {
    answer "answer": String,
    open "open": bool,
    question "question": String,
} }

wire_object! { FeatureDto {
    action_id "actionId": String,
    description "description": String,
    icon "icon": String,
    title "title": String,
} }

wire_object! { FeatureGridDto "FeatureGrid" {
    columns "columns": i64,
    features "features": Vec<FeatureDto>,
} }

wire_object! { FieldActionDto {
    action_id "actionId": String,
    icon "icon": String,
    label "label": String,
} }

wire_object! { FileItemDto {
    action_id "actionId": String,
    name "name": String,
    size "size": String,
    r#type "type": String,
    url "url": String,
} }

wire_object! { FileListDto "FileList" {
    files "files": Vec<FileItemDto>,
} }

wire_object! { FoldoutLayoutDto "FoldoutLayout" {
    badges "badges": Vec<String>,
    header_title "headerTitle": String,
    navigation "navigation": Box<FoldoutNavigationDto>,
    orientation "orientation": String,
    overview_edit_action_id "overviewEditActionId": String,
    panels "panels": Vec<FoldoutPanelInfoDto>,
} }

wire_object! { FoldoutNavigationDto {
    next_action_id "nextActionId": String,
    parent_action_id "parentActionId": String,
    parent_label "parentLabel": String,
    previous_action_id "previousActionId": String,
    title "title": String,
} }

wire_object! { FoldoutPanelInfoDto {
    auto_open "autoOpen": bool,
    icon "icon": String,
    open "open": bool,
    subtitle "subtitle": String,
    title "title": String,
    width "width": String,
} }

wire_object! { FormDto "Form" {
    actions "actions": Vec<ActionDto>,
    avatar "avatar": Box<ComponentDto>,
    badges "badges": Vec<BadgeDto>,
    banners "banners": Vec<BannerDto>,
    buttons "buttons": Vec<ButtonDto>,
    fabs "fabs": Vec<FabDto>,
    footer "footer": Vec<ComponentDto>,
    header "header": Vec<ComponentDto>,
    icon "icon": String,
    kpis "kpis": Vec<KPIDto>,
    no_header "noHeader": bool,
    overline "overline": String,
    peer_nav "peerNav": Box<PeerNavDto>,
    read_only "readOnly": bool,
    status "status": Box<StatusDto>,
    subtitle "subtitle": String,
    switcher "switcher": Box<RecordSwitcherDto>,
    template "template": Box<PageTemplateDto>,
    timestamp "timestamp": String,
    title "title": String,
    title_placeholder "titlePlaceholder": String,
    toolbar "toolbar": Vec<ButtonDto>,
} }

wire_object! { FormEditorDto "FormEditor" {
    value "value": String,
} }

wire_object! { FormFieldDto "FormField" {
    allow_custom_value "allowCustomValue": bool,
    attributes "attributes": Vec<PairDto>,
    autocomplete "autocomplete": String,
    autofocus "autofocus": bool,
    badges "badges": Vec<BadgeDto>,
    bold "bold": bool,
    bulk_actions "bulkActions": Vec<ButtonDto>,
    colspan "colspan": i64,
    columns "columns": Vec<ComponentDto>,
    css_classes "cssClasses": String,
    data_type "dataType": String,
    description "description": String,
    detail_path "detailPath": String,
    field_actions "fieldActions": Vec<FieldActionDto>,
    field_id "fieldId": String,
    folds_to_chip "foldsToChip": bool,
    form_columns "formColumns": i64,
    form_position "formPosition": Box<FormPositionDto>,
    form_style "formStyle": String,
    form_theme "formTheme": String,
    initial_value "initialValue": Value,
    inline_editing "inlineEditing": bool,
    item_id_path "itemIdPath": String,
    label "label": String,
    link "link": Box<NavLinkDto>,
    main_filter "mainFilter": bool,
    min_height_when_detail_visible "minHeightWhenDetailVisible": String,
    multiline "multiline": bool,
    observed "observed": bool,
    on_item_selection_action_id "onItemSelectionActionId": String,
    options "options": Vec<OptionDto>,
    options_columns "optionsColumns": i64,
    options_source "optionsSource": Box<RestDataSourceDto>,
    placeholder "placeholder": String,
    property_cell "propertyCell": bool,
    property_row "propertyRow": bool,
    read_only "readOnly": bool,
    remote_coordinates "remoteCoordinates": Box<RemoteCoordinatesDto>,
    required "required": bool,
    right_aligned "rightAligned": bool,
    row_selection_shortcut "rowSelectionShortcut": String,
    rows_not_creatable "rowsNotCreatable": bool,
    rows_not_deletable "rowsNotDeletable": bool,
    slider_max "sliderMax": i64,
    slider_min "sliderMin": i64,
    step "step": f64,
    step_buttons_visible "stepButtonsVisible": bool,
    stereotype "stereotype": String,
    style "style": String,
    tones "tones": BTreeMap<String, String>,
    tree_leaves_only "treeLeavesOnly": bool,
    use_button_for_detail "useButtonForDetail": bool,
} }

wire_object! { FormItemDto "FormItem" {
} }

wire_object! { FormLayoutDto "FormLayout" {
    auto_responsive "autoResponsive": bool,
    column_spacing "columnSpacing": String,
    column_width "columnWidth": String,
    expand_columns "expandColumns": bool,
    expand_fields "expandFields": bool,
    item_label_spacing "itemLabelSpacing": String,
    item_label_width "itemLabelWidth": String,
    item_row_spacing "itemRowSpacing": String,
    labels_aside "labelsAside": bool,
    max_columns "maxColumns": i64,
    responsive_steps "responsiveSteps": Value,
} }

wire_enum! { FormPositionDto {
    Top = "top",
    Right = "right",
    Bottom = "bottom",
    Left = "left",
    ModalLeft = "modalLeft",
    ModalRight = "modalRight",
    Modal = "modal",
} }

wire_object! { FormRowDto "FormRow" {
} }

wire_object! { FormSectionDto "FormSection" {
    title "title": String,
} }

wire_object! { FormSubSectionDto "FormSubSection" {
    title "title": String,
} }

wire_object! { FragmentCacheDto {
    key "key": String,
    max_age_seconds "maxAgeSeconds": i64,
    not_modified "notModified": bool,
    vary_by "varyBy": String,
} }

wire_object! { FullWidthDto "FullWidth" {
    id "id": String,
} }

wire_object! { FunnelDto "Funnel" {
    stages "stages": Vec<FunnelStageDto>,
} }

wire_object! { FunnelStageDto {
    color "color": String,
    label "label": String,
    value "value": f64,
} }

wire_object! { GanttDto "Gantt" {
    on_task_selection_action_id "onTaskSelectionActionId": String,
    tasks "tasks": Vec<GanttTaskDto>,
} }

wire_object! { GanttTaskDto {
    color "color": String,
    end "end": String,
    id "id": String,
    progress "progress": f64,
    start "start": String,
    title "title": String,
} }

wire_object! { GridColumnDto "GridColumn" {
    action_id "actionId": String,
    aggregate "aggregate": String,
    align "align": String,
    auto_width "autoWidth": bool,
    caption_path "captionPath": String,
    css_classes "cssClasses": String,
    data_type "dataType": String,
    editable "editable": bool,
    editor_options "editorOptions": Vec<OptionDto>,
    editor_type "editorType": String,
    filterable "filterable": bool,
    flex_grow "flexGrow": String,
    frozen "frozen": bool,
    frozen_to_end "frozenToEnd": bool,
    icons "icons": BTreeMap<String, IconSpecDto>,
    id "id": String,
    identifier "identifier": bool,
    label "label": String,
    label_path "labelPath": String,
    leading_path "leadingPath": String,
    line "line": i64,
    load "load": Box<LoadDto>,
    priority "priority": i64,
    resizable "resizable": bool,
    sortable "sortable": bool,
    sorting_property "sortingProperty": String,
    stereotype "stereotype": String,
    style "style": String,
    text "text": String,
    tone_when "toneWhen": Vec<ToneRuleDto>,
    tones "tones": BTreeMap<String, String>,
    tooltip_path "tooltipPath": String,
    value_labels "valueLabels": BTreeMap<String, String>,
    weight "weight": f64,
    width "width": String,
} }

wire_object! { GridDto "Grid" {
    column_borders "columnBorders": bool,
    compact "compact": bool,
    content "content": Vec<ComponentDto>,
    expanded "expanded": bool,
    no_border "noBorder": bool,
    no_row_border "noRowBorder": bool,
    page "page": Box<DataPageDto>,
    row_stripes "rowStripes": bool,
    size "size": i64,
    tree "tree": bool,
    vaadin_grid_cell_background "vaadinGridCellBackground": String,
    vaadin_grid_cell_padding "vaadinGridCellPadding": String,
    wrap_cell_content "wrapCellContent": bool,
} }

wire_object! { GridGroupColumnDto "GridGroupColumn" {
    columns "columns": Vec<ComponentDto>,
    css_classes "cssClasses": String,
    id "id": String,
    label "label": String,
    style "style": String,
} }

wire_enum! { GroupRelationshipDto {
    Alternative = "alternative",
    Sequential = "sequential",
    Simultaneous = "simultaneous",
} }

wire_object! { HeaderValueDto {
    id "id": String,
    label "label": String,
    value "value": String,
} }

wire_object! { HeatCellDto {
    date "date": String,
    label "label": String,
    value "value": f64,
} }

wire_object! { HeatmapDto "Heatmap" {
    cells "cells": Vec<HeatCellDto>,
} }

wire_object! { HeroSectionDto "HeroSection" {
    centered "centered": bool,
    height "height": String,
    image "image": String,
    overline "overline": String,
    subtitle "subtitle": String,
    title "title": String,
    tone "tone": String,
} }

wire_enum! { HorizontalAlignmentDto {
    Stretch = "STRETCH",
    Start = "START",
    Center = "CENTER",
    End = "END",
} }

wire_object! { HorizontalLayoutDto "HorizontalLayout" {
    flex_grows "flexGrows": Vec<i64>,
    full_width "fullWidth": bool,
    justification "justification": Box<JustificationDto>,
    margin "margin": bool,
    padding "padding": bool,
    spacing "spacing": bool,
    spacing_variant "spacingVariant": Box<SpacingVariantDto>,
    style "style": String,
    vertical_alignment "verticalAlignment": Box<VerticalAlignmentDto>,
    wrap "wrap": bool,
} }

wire_object! { IconDto "Icon" {
    icon "icon": String,
} }

wire_object! { IconSpecDto {
    icon "icon": String,
    label "label": String,
    tone "tone": String,
} }

wire_object! { IdleSessionDto {
    keep_alive_action_id "keepAliveActionId": String,
    sign_out_url "signOutUrl": String,
    timeout_seconds "timeoutSeconds": i64,
    warning_seconds "warningSeconds": i64,
} }

wire_object! { ImageDto "Image" {
    alt "alt": String,
    src "src": String,
} }

wire_enum! { JustificationDto {
    Start = "START",
    Center = "CENTER",
    End = "END",
    Between = "BETWEEN",
    Around = "AROUND",
    Evenly = "EVENLY",
} }

wire_object! { KPIDto {
    css_classes "cssClasses": String,
    data_type "dataType": String,
    locale "locale": String,
    style "style": String,
    text "text": String,
    title "title": String,
    tone "tone": String,
} }

wire_object! { KanbanCardDto {
    action_id "actionId": String,
    badge "badge": String,
    color "color": String,
    description "description": String,
    id "id": String,
    title "title": String,
} }

wire_object! { KanbanColumnDto {
    cards "cards": Vec<KanbanCardDto>,
    color "color": String,
    id "id": String,
    limit "limit": i64,
    title "title": String,
} }

wire_object! { KanbanDto "Kanban" {
    card "card": Box<KanbanCardDto>,
    card_colors "cardColors": BTreeMap<String, String>,
    card_route "cardRoute": String,
    column_field "columnField": String,
    columns "columns": Vec<KanbanColumnDto>,
    move_action_id "moveActionId": String,
    order_field "orderField": String,
    rows_source "rowsSource": Box<RestDataSourceDto>,
} }

wire_object! { LedgerDto "Ledger" {
    currency "currency": String,
    lines "lines": Vec<LedgerLineDto>,
    total "total": f64,
    total_label "totalLabel": String,
} }

wire_object! { LedgerLineDto {
    amount "amount": f64,
    concept "concept": String,
    included "included": bool,
    included_label "includedLabel": String,
} }

wire_object! { ListingDescriptorDto {
    filters "filters": Vec<ListingFilterDto>,
    id_field "idField": String,
    ids_param "idsParam": String,
    search_param "searchParam": String,
} }

wire_object! { ListingFilterDto {
    from_param "fromParam": String,
    label "label": String,
    multiple "multiple": bool,
    param "param": String,
    to_param "toParam": String,
    r#type "type": String,
    values "values": Vec<String>,
} }

wire_object! { LoadBatchDto {
    items_path "itemsPath": String,
    key "key": String,
    row_key "rowKey": String,
    source "source": Box<RestDataSourceDto>,
    value_path "valuePath": String,
} }

wire_object! { LoadDto {
    action "action": String,
    batch "batch": Box<LoadBatchDto>,
    into "into": Vec<String>,
    on "on": String,
    placeholder "placeholder": String,
    placeholder_count "placeholderCount": i64,
    reads "reads": Vec<String>,
    reload_after "reloadAfter": Vec<String>,
    result_path "resultPath": String,
    source "source": Box<RestDataSourceDto>,
} }

wire_object! { MapDto "Map" {
    attribution "attribution": String,
    marker_action_id "markerActionId": String,
    markers "markers": Vec<MapMarkerDto>,
    position "position": String,
    tile_url "tileUrl": String,
    zoom "zoom": String,
} }

wire_object! { MapMarkerDto {
    color "color": String,
    description "description": String,
    id "id": String,
    label "label": String,
    latitude "latitude": f64,
    longitude "longitude": f64,
} }

wire_object! { MarkdownDto "Markdown" {
    markdown "markdown": String,
} }

wire_object! { MasterDetailLayoutDto "MasterDetailLayout" {
    orientation "orientation": Box<OrientationDto>,
    variant "variant": Box<SplitLayoutVariantDto>,
} }

wire_object! { MatrixCellDto {
    disabled "disabled": bool,
    icon "icon": String,
    link "link": bool,
    mark "mark": String,
    past "past": bool,
    tone "tone": String,
    tooltip "tooltip": String,
    value "value": String,
    values "values": BTreeMap<String, String>,
} }

wire_object! { MatrixColumnDto {
    editor "editor": Box<MatrixEditorDto>,
    group "group": String,
    id "id": String,
    label "label": String,
    past "past": bool,
    tone "tone": String,
} }

wire_object! { MatrixEditorDto {
    max "max": f64,
    min "min": f64,
    step "step": f64,
    r#type "type": String,
} }

wire_object! { MatrixGridDto "MatrixGrid" {
    add_column_action_id "addColumnActionId": String,
    add_column_label "addColumnLabel": String,
    attribute_columns "attributeColumns": Vec<MatrixColumnDto>,
    cell_action_id "cellActionId": String,
    columns "columns": Vec<MatrixColumnDto>,
    edit_action_id "editActionId": String,
    edit_mode "editMode": String,
    layers "layers": Vec<MatrixLayerDto>,
    legend "legend": Vec<MatrixLegendItemDto>,
    row_filter "rowFilter": bool,
    row_header_label "rowHeaderLabel": String,
    sections "sections": Vec<MatrixSectionDto>,
    selection "selection": String,
    selection_action_id "selectionActionId": String,
    selection_actions "selectionActions": Vec<MatrixSelectionActionDto>,
    tone_rules "toneRules": Vec<MatrixToneRuleDto>,
    window_action_id "windowActionId": String,
    window_label "windowLabel": String,
    window_start "windowStart": String,
} }

wire_object! { MatrixLayerDto {
    editable "editable": bool,
    editor "editor": Box<MatrixEditorDto>,
    hidden "hidden": bool,
    id "id": String,
    label "label": String,
} }

wire_object! { MatrixLegendItemDto {
    kind "kind": String,
    label "label": String,
    tone "tone": String,
} }

wire_object! { MatrixRowDto {
    attributes "attributes": BTreeMap<String, String>,
    cells "cells": Vec<MatrixCellDto>,
    children "children": Vec<MatrixRowDto>,
    collapsed "collapsed": bool,
    editable "editable": bool,
    editor "editor": Box<MatrixEditorDto>,
    emphasis "emphasis": bool,
    id "id": String,
    label "label": String,
} }

wire_object! { MatrixSectionDto {
    collapsed "collapsed": bool,
    header "header": String,
    id "id": String,
    rows "rows": Vec<MatrixRowDto>,
    title "title": String,
} }

wire_object! { MatrixSelectionActionDto {
    action_id "actionId": String,
    confirmation "confirmation": Box<ConfirmationTextsDto>,
    group "group": String,
    icon "icon": String,
    label "label": String,
    parameters "parameters": BTreeMap<String, Value>,
} }

wire_object! { MatrixToneRuleDto {
    tone "tone": String,
    when "when": String,
} }

wire_object! { MenuBarDto "MenuBar" {
    options "options": Vec<MenuOptionDto>,
} }

wire_object! { MenuOptionDto {
    action_id "actionId": String,
    base_url "baseUrl": String,
    class_name "className": String,
    component "component": Box<ComponentDto>,
    consumed_route "consumedRoute": String,
    description "description": String,
    disabled "disabled": bool,
    disabled_on_click "disabledOnClick": bool,
    display "display": String,
    explode "explode": bool,
    icon "icon": String,
    image "image": String,
    item_data "itemData": Value,
    label "label": String,
    listing "listing": Box<ListingDescriptorDto>,
    params "params": BTreeMap<String, Value>,
    path "path": String,
    remote "remote": bool,
    route "route": String,
    route_prefix "routePrefix": String,
    rules "rules": Vec<RuleDto>,
    selected "selected": bool,
    separator "separator": bool,
    server_side_type "serverSideType": String,
    shell_label "shellLabel": bool,
    submenus "submenus": Vec<MenuOptionDto>,
    r#type "type": Box<MenuTypeDto>,
    uri_prefix "uriPrefix": String,
    visible "visible": bool,
} }

wire_enum! { MenuTypeDto {
    MenuOption = "MenuOption",
    Submenu = "Submenu",
    Remote = "Remote",
} }

wire_object! { MergeFieldDto {
    chosen "chosen": String,
    differs "differs": bool,
    editable "editable": bool,
    field_id "fieldId": String,
    label "label": String,
    values "values": Vec<Value>,
} }

wire_object! { MergeRecordDto {
    caption "caption": String,
    id "id": String,
    label "label": String,
} }

wire_object! { MessageActionDto {
    action_id "actionId": String,
    label "label": String,
    parameters "parameters": BTreeMap<String, Value>,
    route "route": String,
    style "style": String,
} }

wire_object! { MessageDto {
    actions "actions": Vec<MessageActionDto>,
    duration "duration": i64,
    field_errors "fieldErrors": BTreeMap<String, String>,
    key "key": String,
    persistence "persistence": Box<MessagePersistenceDto>,
    position "position": Box<NotificationPositionDto>,
    text "text": String,
    title "title": String,
    undo_action_id "undoActionId": String,
    undo_label "undoLabel": String,
    undo_parameters "undoParameters": BTreeMap<String, Value>,
    variant "variant": Box<NotificationVariantDto>,
} }

wire_object! { MessageInputDto "MessageInput" {
    action_id "actionId": String,
    attachments "attachments": bool,
    busy "busy": bool,
    placeholder "placeholder": String,
    stop_action_id "stopActionId": String,
    text "text": String,
} }

wire_object! { MessageListDto "MessageList" {
    empty_text "emptyText": String,
    input "input": Box<MessageInputDto>,
    items "items": Vec<MessageListItemDto>,
} }

wire_object! { MessageListItemDto {
    actions "actions": Vec<ComponentDto>,
    content "content": Vec<ComponentDto>,
    id "id": String,
    mine "mine": bool,
    text "text": String,
    time "time": String,
    user_abbr "userAbbr": String,
    user_color_index "userColorIndex": i64,
    user_img "userImg": String,
    user_name "userName": String,
    writing "writing": bool,
} }

wire_enum! { MessagePersistenceDto {
    Toast = "toast",
    Sticky = "sticky",
    Inbox = "inbox",
} }

wire_object! { MeterDto "Meter" {
    caption "caption": String,
    danger_at "dangerAt": f64,
    label "label": String,
    max "max": f64,
    unit "unit": String,
    value "value": f64,
    warn_at "warnAt": f64,
} }

wire_object! { MetricCardDto "MetricCard" {
    action_id "actionId": String,
    description "description": String,
    icon "icon": String,
    lower_is_better "lowerIsBetter": bool,
    timeframe "timeframe": String,
    title "title": String,
    trend "trend": Box<MetricTrendDto>,
    trend_label "trendLabel": String,
    unit "unit": String,
    value "value": String,
} }

wire_enum! { MetricTrendDto {
    Up = "up",
    Down = "down",
    Neutral = "neutral",
} }

wire_object! { MicroFrontendDto "MicroFrontend" {
    action_id "actionId": String,
    app_state "appState": Value,
    base_url "baseUrl": String,
    chrome "chrome": String,
    consumed_route "consumedRoute": String,
    css_classes "cssClasses": String,
    resolved "resolved": Box<UIIncrementDto>,
    route "route": String,
    server_side_type "serverSideType": String,
    style "style": String,
} }

wire_object! { NavLinkDto {
    href "href": String,
    icon "icon": String,
    target "target": String,
    title "title": String,
} }

wire_object! { NotFoundDto "NotFound" {
    back_label "backLabel": String,
    back_route "backRoute": String,
    message "message": String,
    title "title": String,
} }

wire_object! { NoticeDto "Notice" {
    action_id "actionId": String,
    action_label "actionLabel": String,
    full_width "fullWidth": bool,
    icon "icon": String,
    inline_content "inlineContent": bool,
    no_icon "noIcon": bool,
    slim "slim": bool,
    status "status": String,
    text "text": String,
    theme "theme": String,
} }

wire_object! { NotificationDto "Notification" {
    text "text": String,
    title "title": String,
} }

wire_enum! { NotificationPositionDto {
    TopStretch = "topStretch",
    TopStart = "topStart",
    TopCenter = "topCenter",
    TopEnd = "topEnd",
    Middle = "middle",
    BottomStart = "bottomStart",
    BottomCenter = "bottomCenter",
    BottomEnd = "bottomEnd",
    BottomStretch = "bottomStretch",
} }

wire_enum! { NotificationVariantDto {
    Success = "success",
    Warning = "warning",
    Error = "error",
    Primary = "primary",
    Contrast = "contrast",
    Info = "info",
} }

wire_object! { OfferCardDto "OfferCard" {
    action_id "actionId": String,
    action_label "actionLabel": String,
    added "added": bool,
    added_label "addedLabel": String,
    current "current": bool,
    current_label "currentLabel": String,
    features "features": Vec<String>,
    image "image": String,
    price_label "priceLabel": String,
    subtitle "subtitle": String,
    tag "tag": String,
    title "title": String,
} }

wire_object! { OnCustomEventTriggerDto "OnCustomEvent" {
    action_id "actionId": String,
    condition "condition": String,
    event_name "eventName": String,
    from "from": String,
    source "source": Box<SubscriptionSourceDto>,
} }

wire_object! { OnErrorTriggerDto "OnError" {
    action_id "actionId": String,
    called_action_id "calledActionId": String,
    condition "condition": String,
} }

wire_object! { OnLoadTriggerDto "OnLoad" {
    action_id "actionId": String,
    background "background": bool,
    condition "condition": String,
    timeout_millis "timeoutMillis": i64,
    times "times": i64,
} }

wire_object! { OnSuccessTriggerDto "OnSuccess" {
    action_id "actionId": String,
    background "background": bool,
    called_action_id "calledActionId": String,
    condition "condition": String,
    timeout_millis "timeoutMillis": i64,
} }

wire_object! { OnValueChangeTriggerDto "OnValueChange" {
    action_id "actionId": String,
    condition "condition": String,
    property_name "propertyName": String,
} }

wire_object! { OptionDto {
    children "children": Vec<OptionDto>,
    description "description": String,
    icon "icon": String,
    image "image": String,
    image_style "imageStyle": String,
    label "label": String,
    value "value": Value,
} }

wire_object! { OrgChartDto "OrgChart" {
    display "display": String,
    focus "focus": String,
    root "root": Box<OrgNodeDto>,
} }

wire_object! { OrgNodeDto {
    action_id "actionId": String,
    avatar "avatar": String,
    children "children": Vec<OrgNodeDto>,
    color "color": String,
    id "id": String,
    subtitle "subtitle": String,
    title "title": String,
} }

wire_enum! { OrientationDto {
    Horizontal = "horizontal",
    Vertical = "vertical",
} }

wire_object! { PageDto "Page" {
    actions "actions": Vec<ActionDto>,
    avatar "avatar": Box<ComponentDto>,
    badges "badges": Vec<BadgeDto>,
    banners "banners": Vec<BannerDto>,
    breadcrumbs "breadcrumbs": Vec<BreadcrumbDto>,
    buttons "buttons": Vec<ButtonDto>,
    fabs "fabs": Vec<FabDto>,
    favicon "favicon": String,
    footer "footer": Vec<ComponentDto>,
    header "header": Vec<ComponentDto>,
    icon "icon": String,
    id "id": String,
    kpis "kpis": Vec<KPIDto>,
    level "level": i64,
    no_breadcrumbs "noBreadcrumbs": bool,
    overline "overline": String,
    page_title "pageTitle": String,
    page_type "pageType": String,
    page_width "pageWidth": String,
    peer_nav "peerNav": Box<PeerNavDto>,
    read_only "readOnly": bool,
    status "status": Box<StatusDto>,
    subtitle "subtitle": String,
    switcher "switcher": Box<RecordSwitcherDto>,
    timestamp "timestamp": String,
    title "title": String,
    title_is_text "titleIsText": bool,
    title_placeholder "titlePlaceholder": String,
    toc "toc": bool,
    toolbar "toolbar": Vec<ButtonDto>,
} }

wire_object! { PageTemplateDto {
    avatar "avatar": Box<TemplateImageDto>,
    photo "photo": Box<TemplateImageDto>,
    r#type "type": String,
} }

wire_object! { PairDto {
    key "key": String,
    value "value": Value,
} }

wire_object! { PaymentMethodDto {
    id "id": String,
    label "label": String,
} }

wire_object! { PaymentPickerDto "PaymentPicker" {
    action_id "actionId": String,
    confirm_label "confirmLabel": String,
    context_label "contextLabel": String,
    context_value "contextValue": String,
    method_action_id "methodActionId": String,
    methods "methods": Vec<PaymentMethodDto>,
    selected "selected": String,
} }

wire_object! { PeerNavDto {
    next_label "nextLabel": String,
    next_route "nextRoute": String,
    prev_label "prevLabel": String,
    prev_route "prevRoute": String,
} }

wire_object! { PlanningBlockDto {
    color "color": String,
    end "end": String,
    icon "icon": String,
    id "id": String,
    label "label": String,
    resource_id "resourceId": String,
    start "start": String,
    status "status": String,
    summary "summary": String,
} }

wire_object! { PlanningBoardDto "PlanningBoard" {
    attribute_columns "attributeColumns": Vec<String>,
    blocks "blocks": Vec<PlanningBlockDto>,
    day_end "dayEnd": String,
    day_start "dayStart": String,
    from "from": String,
    move_action_id "moveActionId": String,
    open_action_id "openActionId": String,
    range_select_action_id "rangeSelectActionId": String,
    resize_action_id "resizeActionId": String,
    resources "resources": Vec<PlanningResourceDto>,
    select_action_id "selectActionId": String,
    slot_minutes "slotMinutes": i64,
    to "to": String,
} }

wire_object! { PlanningResourceDto {
    attributes "attributes": Vec<String>,
    group "group": String,
    icon "icon": String,
    id "id": String,
    label "label": String,
} }

wire_object! { PopoverDto "Popover" {
    content "content": Box<ComponentDto>,
    trigger "trigger": String,
    wrapped "wrapped": Box<ComponentDto>,
} }

wire_object! { PricingPlanDto {
    action_id "actionId": String,
    cta_label "ctaLabel": String,
    featured "featured": bool,
    features "features": Vec<String>,
    id "id": String,
    name "name": String,
    period "period": String,
    price "price": String,
} }

wire_object! { PricingTableDto "PricingTable" {
    plans "plans": Vec<PricingPlanDto>,
} }

wire_object! { ProcessItemDto {
    action_id "actionId": String,
    action_label "actionLabel": String,
    errors "errors": i64,
    id "id": String,
    name "name": String,
    ok "ok": i64,
    status "status": String,
    systems "systems": Vec<String>,
    warnings "warnings": i64,
} }

wire_object! { ProcessMonitorDto "ProcessMonitor" {
    items "items": Vec<ProcessItemDto>,
} }

wire_object! { ProgressBarDto "ProgressBar" {
    indeterminate "indeterminate": bool,
    max "max": i64,
    min "min": i64,
    text "text": String,
    theme "theme": String,
    value "value": f64,
    value_key "valueKey": String,
} }

wire_object! { ProgressStepsDto "ProgressSteps" {
    result_title "resultTitle": String,
    steps "steps": Vec<StepDto>,
    vertical "vertical": bool,
} }

wire_object! { QueueGroupDto {
    items "items": Vec<QueueItemDto>,
    label "label": String,
} }

wire_object! { QueueItemDto {
    action_id "actionId": String,
    action_label "actionLabel": String,
    badges "badges": Vec<ChipDto>,
    caption "caption": String,
    id "id": String,
    selected "selected": bool,
    title "title": String,
} }

wire_object! { RecordMergeDto "RecordMerge" {
    differences_only "differencesOnly": bool,
    fields "fields": Vec<MergeFieldDto>,
    merge_action_id "mergeActionId": String,
    merge_label "mergeLabel": String,
    parameters "parameters": BTreeMap<String, Value>,
    records "records": Vec<MergeRecordDto>,
    title "title": String,
} }

wire_object! { RecordSwitcherDto {
    action_id "actionId": String,
    disabled "disabled": bool,
    label "label": String,
    options "options": Vec<OptionDto>,
    options_source "optionsSource": Box<RestDataSourceDto>,
    route "route": String,
    searchable "searchable": bool,
    r#type "type": String,
    value "value": String,
} }

wire_object! { RemoteCoordinatesDto {
    action "action": String,
    base_url "baseUrl": String,
    consumed_route "consumedRoute": String,
    params "params": BTreeMap<String, Value>,
    route "route": String,
} }

wire_object! { ResourceGridDto "ResourceGrid" {
    action_id "actionId": String,
    columns "columns": i64,
    items "items": Vec<ResourceItemDto>,
    recommended_label "recommendedLabel": String,
} }

wire_object! { ResourceItemDto {
    disabled "disabled": bool,
    id "id": String,
    note "note": String,
    note_color "noteColor": String,
    recommended "recommended": bool,
    selected "selected": bool,
    status_color "statusColor": String,
    status_label "statusLabel": String,
    subtitle "subtitle": String,
    title "title": String,
} }

wire_object! { ResponsiveGridDto "ResponsiveGrid" {
    col_spans "colSpans": Vec<i64>,
    gap "gap": String,
    grid_template_areas "gridTemplateAreas": String,
    grid_template_columns "gridTemplateColumns": String,
    reorderable "reorderable": bool,
    stack_below "stackBelow": String,
    sticky_areas "stickyAreas": Vec<String>,
} }

wire_object! { RestActionDto {
    for_each_selected_row "forEachSelectedRow": bool,
    result_path "resultPath": String,
    source "source": Box<RestDataSourceDto>,
    success_message "successMessage": String,
    success_route "successRoute": String,
} }

wire_object! { RestDataSourceDto {
    body "body": String,
    headers "headers": BTreeMap<String, String>,
    items_path "itemsPath": String,
    label_path "labelPath": String,
    method "method": String,
    proxy "proxy": bool,
    r#ref "ref": String,
    sample "sample": Value,
    url "url": String,
    value_path "valuePath": String,
} }

wire_object! { RestSourceEntryDto {
    description "description": String,
    fields "fields": BTreeMap<String, String>,
    name "name": String,
    provenance "provenance": String,
    sample "sample": Value,
    source "source": Box<RestDataSourceDto>,
    total_path "totalPath": String,
} }

wire_enum! { RuleActionDto {
    SetAppDataValue = "SetAppDataValue",
    SetAppStateValue = "SetAppStateValue",
    SetDataValue = "SetDataValue",
    RunAction = "RunAction",
    RunJS = "RunJS",
    SetAttributeValue = "SetAttributeValue",
    SetStateValue = "SetStateValue",
    SetCssClass = "SetCssClass",
    SetStyle = "SetStyle",
} }

wire_object! { RuleDto {
    action "action": Box<RuleActionDto>,
    action_id "actionId": String,
    expression "expression": String,
    field_attribute "fieldAttribute": Box<RuleFieldAttributeDto>,
    field_name "fieldName": String,
    filter "filter": String,
    result "result": Box<RuleResultDto>,
    value "value": Value,
} }

wire_enum! { RuleFieldAttributeDto {
    Required = "required",
    Disabled = "disabled",
    Hidden = "hidden",
    Pattern = "pattern",
    MinValue = "minValue",
    MaxValue = "maxValue",
    MinLength = "minLength",
    MaxLength = "maxLength",
    Css = "css",
    Style = "style",
    Theme = "theme",
    ErrorMessage = "errorMessage",
    Description = "description",
    None = "none",
} }

wire_enum! { RuleResultDto {
    Continue = "Continue",
    Stop = "Stop",
} }

wire_object! { RunActionRqDto {
    action_id "actionId": String,
    app_state "appState": BTreeMap<String, Value>,
    component_state "componentState": BTreeMap<String, Value>,
    consumed_route "consumedRoute": String,
    embedded_chrome "embeddedChrome": String,
    initiator_component_id "initiatorComponentId": String,
    known_structure_hash "knownStructureHash": String,
    origin "origin": Box<ActionOriginDto>,
    parameters "parameters": BTreeMap<String, Value>,
    route "route": String,
    server_side_component_route "serverSideComponentRoute": String,
    server_side_type "serverSideType": String,
} }

wire_object! { ScoreboardDto "Scoreboard" {
} }

wire_object! { ScrollerDto "Scroller" {
} }

wire_object! { SeparatorDto "Separator" {
    attributes "attributes": BTreeMap<String, String>,
} }

wire_object! { ServerSideComponentDto "ServerSide" {
    actions "actions": Vec<ActionDto>,
    children "children": Vec<ComponentDto>,
    confirm_on_navigation_if_dirty "confirmOnNavigationIfDirty": bool,
    container_id "containerId": String,
    css_classes "cssClasses": String,
    data "data": Value,
    emits_name "emitsName": String,
    id "id": String,
    initial_data "initialData": Value,
    page_type "pageType": String,
    page_width "pageWidth": String,
    route "route": String,
    rules "rules": Vec<RuleDto>,
    server_side_type "serverSideType": String,
    slot "slot": String,
    static_view "staticView": bool,
    structure_hash "structureHash": String,
    style "style": String,
    triggers "triggers": Vec<TriggerDto>,
    validations "validations": Vec<ValidationDto>,
} }

wire_object! { SkeletonDto "Skeleton" {
    count "count": i64,
    variant "variant": String,
} }

wire_enum! { SpacingVariantDto {
    Xs = "xs",
    S = "s",
    M = "m",
    L = "l",
    Xl = "xl",
} }

wire_object! { SplitLayoutDto "SplitLayout" {
    full_width "fullWidth": bool,
    master_label "masterLabel": String,
    master_width "masterWidth": String,
    orientation "orientation": Box<OrientationDto>,
    variant "variant": Box<SplitLayoutVariantDto>,
} }

wire_enum! { SplitLayoutVariantDto {
    Small = "small",
    Minimal = "minimal",
} }

wire_object! { StatDto "Stat" {
    action_id "actionId": String,
    delta "delta": String,
    label "label": String,
    lower_is_better "lowerIsBetter": bool,
    spark "spark": Vec<f64>,
    trend "trend": String,
    unit "unit": String,
    value "value": String,
} }

wire_object! { StatusDto {
    message "message": String,
    r#type "type": Box<StatusTypeDto>,
} }

wire_object! { StatusItemDto {
    action_icon "actionIcon": String,
    action_icon2 "actionIcon2": String,
    action_icon3 "actionIcon3": String,
    action_id "actionId": String,
    action_id2 "actionId2": String,
    action_id3 "actionId3": String,
    action_label "actionLabel": String,
    action_label2 "actionLabel2": String,
    action_label3 "actionLabel3": String,
    avatar "avatar": String,
    description "description": String,
    icon "icon": String,
    id "id": String,
    lines "lines": Vec<String>,
    status "status": String,
    status_color "statusColor": String,
    title "title": String,
} }

wire_object! { StatusListDto "StatusList" {
    columns "columns": i64,
    compact "compact": bool,
    frameless "frameless": bool,
    item_heading_level "itemHeadingLevel": i64,
    items "items": Vec<StatusItemDto>,
    row_action_id "rowActionId": String,
} }

wire_enum! { StatusTypeDto {
    None = "NONE",
    Info = "INFO",
    Success = "SUCCESS",
    Warning = "WARNING",
    Danger = "DANGER",
} }

wire_object! { StepDto {
    description "description": String,
    id "id": String,
    status "status": String,
    title "title": String,
} }

wire_enum! { SubscriptionSourceDto {
    Document = "DOCUMENT",
    Component = "COMPONENT",
    Own = "SELF",
} }

wire_object! { TabDto "Tab" {
    active "active": bool,
    badge "badge": String,
    id "id": String,
    label "label": String,
    lazy "lazy": bool,
    route_key "routeKey": String,
    shortcut "shortcut": String,
    tone "tone": String,
} }

wire_object! { TabLayoutDto "TabLayout" {
    adaptable "adaptable": bool,
    group_relationship "groupRelationship": Box<GroupRelationshipDto>,
    orientation "orientation": Box<OrientationDto>,
    variant "variant": Box<TabLayoutVariantDto>,
} }

wire_enum! { TabLayoutVariantDto {
    Small = "small",
    Minimal = "minimal",
    Centered = "centered",
    Bordered = "bordered",
    EqualWidth = "equalWidth",
} }

wire_object! { TaskProgressDto "TaskProgress" {
    action_id "actionId": String,
    action_label "actionLabel": String,
    done "done": i64,
    label "label": String,
    total "total": i64,
} }

wire_object! { TaskQueueDto "TaskQueue" {
    action_id "actionId": String,
    groups "groups": Vec<QueueGroupDto>,
} }

wire_object! { TemplateImageDto {
    alt "alt": String,
    initials "initials": String,
    src "src": String,
} }

wire_object! { TestimonialDto {
    author "author": String,
    avatar "avatar": String,
    quote "quote": String,
    rating "rating": i64,
    role "role": String,
} }

wire_object! { TestimonialsDto "Testimonials" {
    items "items": Vec<TestimonialDto>,
} }

wire_enum! { TextContainerDto {
    Div = "div",
    P = "p",
    H1 = "h1",
    H2 = "h2",
    H3 = "h3",
    H4 = "h4",
    H5 = "h5",
    H6 = "h6",
    Span = "span",
} }

wire_object! { TextDto "Text" {
    attributes "attributes": BTreeMap<String, String>,
    container "container": Box<TextContainerDto>,
    no_margins "noMargins": bool,
    size "size": String,
    text "text": String,
    variants "variants": Vec<String>,
} }

wire_object! { TimelineDto "Timeline" {
    items "items": Vec<TimelineItemDto>,
} }

wire_object! { TimelineItemDto {
    action_id "actionId": String,
    color "color": String,
    description "description": String,
    icon "icon": String,
    id "id": String,
    timestamp "timestamp": String,
    title "title": String,
} }

wire_object! { ToneRuleDto {
    expression "expression": String,
    tone "tone": String,
} }

wire_object! { TooltipDto "Tooltip" {
    text "text": String,
    wrapped "wrapped": Box<ComponentDto>,
} }

wire_object! { TrendChartDto "TrendChart" {
    area "area": bool,
    color "color": String,
    labels "labels": Vec<String>,
    title "title": String,
    values "values": Vec<f64>,
} }

wire_union! { TriggerDto {
    AutoSave(AutoSaveTriggerDto),
    OnCustomEvent(OnCustomEventTriggerDto),
    OnError(OnErrorTriggerDto),
    OnLoad(OnLoadTriggerDto),
    OnSuccess(OnSuccessTriggerDto),
    OnValueChange(OnValueChangeTriggerDto),
} }

wire_object! { UICommandDto {
    data "data": Value,
    target_component_id "targetComponentId": String,
    r#type "type": Box<UICommandTypeDto>,
} }

wire_enum! { UICommandTypeDto {
    CloseModal = "CloseModal",
    SetWindowTitle = "SetWindowTitle",
    SetFavicon = "SetFavicon",
    NavigateTo = "NavigateTo",
    RunAction = "RunAction",
    AddContentToHead = "AddContentToHead",
    AddContentToBody = "AddContentToBody",
    PushStateToHistory = "PushStateToHistory",
    DispatchEvent = "DispatchEvent",
    MarkAsDirty = "MarkAsDirty",
    MarkAsClean = "MarkAsClean",
    DownloadFile = "DownloadFile",
    Announce = "Announce",
    Print = "Print",
    UpdateHeaderValue = "UpdateHeaderValue",
    AgentPush = "AgentPush",
    Progress = "Progress",
    NotificationsChanged = "NotificationsChanged",
    PresenceChanged = "PresenceChanged",
    StepUpRequired = "StepUpRequired",
    MatrixEditsAccepted = "MatrixEditsAccepted",
    Focus = "Focus",
    Flow = "Flow",
} }

wire_enum! { UIFragmentActionDto {
    Add = "Add",
    Replace = "Replace",
    ReplaceKeepData = "ReplaceKeepData",
} }

wire_object! { UIFragmentDto {
    action "action": Box<UIFragmentActionDto>,
    component "component": Box<ComponentDto>,
    container_id "containerId": String,
    data "data": Value,
    same_record "sameRecord": bool,
    state "state": Value,
    target_component_id "targetComponentId": String,
} }

wire_object! { UIIncrementDto {
    app_data "appData": Value,
    app_state "appState": Value,
    append_banners "appendBanners": bool,
    banners "banners": Vec<BannerDto>,
    commands "commands": Vec<UICommandDto>,
    fragment_cache "fragmentCache": Box<FragmentCacheDto>,
    fragments "fragments": Vec<UIFragmentDto>,
    messages "messages": Vec<MessageDto>,
    rest_sources "restSources": Vec<RestSourceEntryDto>,
    wire_version "wireVersion": String,
} }

wire_object! { UserProfileDto {
    email "email": String,
    name "name": String,
    picture "picture": String,
} }

wire_object! { ValidationDto {
    condition "condition": String,
    field_id "fieldId": String,
    message "message": String,
} }

wire_enum! { VerticalAlignmentDto {
    Stretch = "STRETCH",
    Start = "START",
    Center = "CENTER",
    End = "END",
    Baseline = "BASELINE",
} }

wire_object! { VerticalLayoutDto "VerticalLayout" {
    flex_grows "flexGrows": Vec<i64>,
    full_width "fullWidth": bool,
    horizontal_alignment "horizontalAlignment": Box<HorizontalAlignmentDto>,
    justification "justification": Box<JustificationDto>,
    margin "margin": bool,
    padding "padding": bool,
    spacing "spacing": bool,
    spacing_variant "spacingVariant": Box<SpacingVariantDto>,
    style "style": String,
    wrap "wrap": bool,
} }

wire_object! { VirtualListDto "VirtualList" {
    page "page": Box<DataPageDto>,
} }

wire_object! { WorkflowDto "Workflow" {
    value "value": String,
} }

