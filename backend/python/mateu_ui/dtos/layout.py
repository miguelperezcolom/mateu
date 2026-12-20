"""Page and layout metadata: page, card, div, vertical/horizontal/form layouts (Java's PageDto / *LayoutDto)."""

from __future__ import annotations

from typing import (
    Any,
    Literal,
    TYPE_CHECKING,
)

from pydantic import Field

from .base import Wire

if TYPE_CHECKING:
    from .basic import BreadcrumbRecord
    from .components import Component
    from .records import (
        Badge,
        Banner,
        Button,
        Fab,
        Kpi,
        PeerNav,
        RecordSwitcherRecord,
    )


class PageMetadata(Wire):
    type: Literal["Page"] = "Page"
    title: str | None = None
    page_title: str | None = None
    subtitle: str | None = None
    toolbar: list["Button"] = Field(default_factory=list)
    buttons: list["Button"] = Field(default_factory=list)
    level: int = 0
    read_only: bool = False
    actions: Any | None = None
    #: Sticky sections index: None = renderer decides (auto), True = force, False = off.
    toc: bool | None = None
    badges: list["Badge"] = Field(default_factory=list)
    kpis: list["Kpi"] = Field(default_factory=list)
    banners: list["Banner"] = Field(default_factory=list)
    fabs: list["Fab"] = Field(default_factory=list)
    #: The coarse page type (the family of Redwood page templates; mirrors PageDto.pageType).
    page_type: str | None = None
    page_width: str | None = None
    #: The browser tab's icon while this page is shown (``@favicon`` on the view class); None =
    #: the app's (mirrors PageDto.favicon).
    favicon: str | None = None
    #: Previous/next peer-object arrows in the page header; None when the page supplies none.
    peer_nav: "PeerNav | None" = None
    #: The page's "last updated" timestamp shown in the header; None when the page declares none.
    timestamp: str | None = None
    #: The small line of text shown ABOVE the title (the Redwood overlineText header element);
    #: None when the page declares none.
    overline: str | None = None
    #: What the header shows while ``title`` is still empty (the Redwood pageTitlePlaceholder
    #: header element). A placeholder, NOT a default: renderers must ignore it once a title exists.
    title_placeholder: str | None = None
    #: True when ``title`` is DATA — a record's own ``__str__`` — rather than a declared string: a
    #: renderer that renders declared titles as HTML renders this one as text (no markup planted by
    #: whoever names a record). None = a declared title (mirrors PageDto.titleIsText).
    title_is_text: bool | None = None
    #: The record/context switcher of the header (the Redwood selectObject/selectContext
    #: element); None when the page supplies none (mirrors PageDto.switcher).
    switcher: "RecordSwitcherRecord | None" = None
    #: The breadcrumb trail the page DECLARES (``@breadcrumbs`` / ``BreadcrumbsSupplier``); None when
    #: it declares none — the shell builds the automatic one (mirrors PageDto.breadcrumbs).
    breadcrumbs: "list[BreadcrumbRecord] | None" = None
    #: True when the page opts out of the automatic breadcrumb trail (``@no_breadcrumbs`` on the page,
    #: an embedded view, or a page under a back-link app of its routes.yaml chain); None = the shell
    #: shows it. A declared trail still shows (mirrors PageDto.noBreadcrumbs).
    no_breadcrumbs: bool | None = None
    #: The page's avatar block (``Avatar()`` field / AvatarSupplier); None when it has none
    #: (mirrors PageDto.avatar).
    avatar: Any | None = None
    #: The page's header blocks (``Header()`` fields / HeaderSupplier; mirrors PageDto.header).
    header: list[Any] | None = None
    #: The page's footer blocks (``Footer()`` fields / FooterSupplier; mirrors PageDto.footer).
    footer: list[Any] | None = None


class TemplateImageRecord(Wire):
    """A page template's image (mirrors io.mateu.dtos.TemplateImageDto)."""

    src: str | None = None
    initials: str | None = None
    alt: str | None = None


class PageTemplateRecord(Wire):
    """The page template a Form fills, as the renderer reads it (mirrors io.mateu.dtos.PageTemplateDto):
    its ``type`` (the template record's name) and the avatar/photo of an item overview."""

    type: str
    avatar: TemplateImageRecord | None = None
    photo: TemplateImageRecord | None = None


class FormMetadata(Wire):
    """A titled form panel with its own toolbar (header) and buttons (footer) — e.g. the row editor
    of a grid field (mirrors io.mateu.dtos.FormDto, wire type "Form")."""

    type: Literal["Form"] = "Form"
    title: str | None = None
    subtitle: str | None = None
    read_only: bool = False
    no_header: bool = False
    toolbar: list["Button"] = Field(default_factory=list)
    buttons: list["Button"] = Field(default_factory=list)
    header: list["Component"] = Field(default_factory=list)
    footer: list["Component"] = Field(default_factory=list)
    #: The page header's avatar component (FormDto.avatar).
    avatar: "Component | None" = None
    # The page-header elements of a fluent/YAML `type: Form` page, with the PageDto field names.
    # Absent ones stay null / empty.
    overline: str | None = None
    title_placeholder: str | None = None
    timestamp: str | None = None
    badges: list["Badge"] = Field(default_factory=list)
    kpis: list["Kpi"] = Field(default_factory=list)
    banners: list["Banner"] = Field(default_factory=list)
    fabs: list["Fab"] = Field(default_factory=list)
    peer_nav: "PeerNav | None" = None
    switcher: "RecordSwitcherRecord | None" = None
    #: The page template the form fills (``template:``), None for a free page (FormDto.template).
    template: PageTemplateRecord | None = None


class CardMetadata(Wire):
    """Mirrors io.mateu.dtos.CardDto: every slot is a COMPONENT (the title too — it was a string
    here, so a Python card could not carry the title Java's carries)."""

    type: Literal["Card"] = "Card"
    content: "Component | None" = None
    media: "Component | None" = None
    header_prefix: "Component | None" = None
    header: "Component | None" = None
    title: "Component | None" = None
    subtitle: "Component | None" = None
    header_suffix: "Component | None" = None
    footer: "Component | None" = None
    variants: list[str] = Field(default_factory=lambda: ["outlined"])


class CustomFieldMetadata(Wire):
    """A form slot holding a COMPONENT instead of an input: a component-holder field of a reflected
    page (a fluent component, a business component reference, an adapted object, an embedded
    island). Mirrors io.mateu.dtos.CustomFieldDto."""

    type: Literal["CustomField"] = "CustomField"
    label: str | None = None
    content: "Component | None" = None
    colspan: int = 1


class DivMetadata(Wire):
    type: Literal["Div"] = "Div"
    content: Any | None = None


class VerticalLayoutMetadata(Wire):
    type: Literal["VerticalLayout"] = "VerticalLayout"
    spacing: bool = False
    #: Cross-axis alignment of the children (START/CENTER/END/STRETCH; mirrors
    #: VerticalLayoutDto.horizontalAlignment). None lets the renderer default.
    horizontal_alignment: str | None = None
    #: Whether the layout takes the full width of its container (VerticalLayoutDto.fullWidth).
    full_width: bool = False
    padding: bool = False
    margin: bool = False
    #: xs | s | m | l | xl (VerticalLayoutDto.spacingVariant).
    spacing_variant: str | None = None
    #: Main-axis placement (START/CENTER/END/BETWEEN/AROUND/EVENLY; VerticalLayoutDto.justification).
    justification: str | None = None
    wrap: bool = False
    #: The flex-grow of each child, in order (also appended to each child's style, as Java does).
    flex_grows: list[int] | None = None


class HorizontalLayoutMetadata(Wire):
    type: Literal["HorizontalLayout"] = "HorizontalLayout"
    spacing: bool = True
    #: Lets the row's items wrap to the next line (responsive zone stacking).
    wrap: bool = False
    #: Main-axis placement of the children (START/CENTER/END/BETWEEN/AROUND/EVENLY; mirrors
    #: HorizontalLayoutDto.justification). None lets the renderer default.
    justification: str | None = None
    #: Whether the layout takes the full width of its container (HorizontalLayoutDto.fullWidth).
    full_width: bool = False
    padding: bool = False
    margin: bool = False
    #: xs | s | m | l | xl (HorizontalLayoutDto.spacingVariant).
    spacing_variant: str | None = None
    #: Cross-axis alignment (START/CENTER/END/STRETCH/BASELINE; HorizontalLayoutDto.verticalAlignment).
    vertical_alignment: str | None = None
    #: The flex-grow of each child, in order (also appended to each child's style, as Java does).
    flex_grows: list[int] | None = None


class FormLayoutMetadata(Wire):
    type: Literal["FormLayout"] = "FormLayout"
    max_columns: int = 2
    auto_responsive: bool = True
    #: Whether fields expand to fill the column width (Java's FormLayoutDto.expandColumns).
    expand_columns: bool = True
    #: The minimum responsive column width (Java's FormLayoutDto.columnWidth); "7em" in compact
    #: mode, None (renderer default) otherwise.
    column_width: str | None = None
    #: Where the field labels sit: True = a label column aside (left of) each field row instead
    #: of labels on top (mirrors FormLayoutDto.labelsAside). An explicit
    #: ``@form_layout(labels_aside=...)`` wins; otherwise inferred from the form's shape.
    labels_aside: bool = False
    #: Fields stretch to the column width (FormLayoutDto.expandFields).
    expand_fields: bool = False
    #: The renderer's responsive steps, as authored (FormLayoutDto.responsiveSteps).
    responsive_steps: Any | None = None
    #: CSS lengths of the aside label column and the gaps (FormLayoutDto.itemLabelWidth,
    #: columnSpacing, itemRowSpacing, itemLabelSpacing).
    item_label_width: str | None = None
    column_spacing: str | None = None
    item_row_spacing: str | None = None
    item_label_spacing: str | None = None


class FormRowMetadata(Wire):
    type: Literal["FormRow"] = "FormRow"


class FormSectionMetadata(Wire):
    type: Literal["FormSection"] = "FormSection"
    title: str
