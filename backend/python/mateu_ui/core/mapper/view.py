"""A plain reflected view -> its ServerSideComponent (Java's ReflectionPageMapper / ReflectionUiIncrementMapper)."""

from __future__ import annotations

from contextvars import ContextVar

from mateu_ui.uidl.suppliers import (
    BannerSupplier,
    ButtonsSupplier,
    DisabledSupplier,
    HeaderBadgesSupplier,
    OverlineSupplier,
    PageTitleSupplier,
    PageWidthSupplier,
    SubtitleSupplier,
    TitleSupplier,
    TitlePlaceholderSupplier,
    TitleSupplier,
    ToolbarSupplier,
    VisibilitySupplier,
)

from mateu_ui.dtos import (
    Action,
    Button,
    ClientSideComponent,
    PageMetadata,
    ServerSideComponent,
    Trigger,
)
from mateu_ui.uidl import (
    components as fluent,
    ComponentTreeSupplier,
    OnRowSelected,
    RecordSwitcherSupplier,
)
from mateu_ui.uidl.patterns import hero_tone_wire

from .. import row_buttons
from ..action_guard import resolve_action
from ..islands import is_inline_request, is_level_request
from ..layout_delta import active_for as active_layout_delta
from ..layout_delta import apply as apply_layout_delta
from ..validation import client_validations
from ..naming import (
    camel_case,
    humanize,
)
from ..page_type_inference import page_type_of
from ..reflection import (
    class_flag,
    methods_with,
    view_fields,
)
from ..registry import type_name
from ..titles import record_title, titled_by_data
from ._base import MixinBase
from .composed_page_header import composed_page_header
from .. import crud_navigation
from .decorations import triggered_action_ids
from .layout import section_affordance_ids
from ._common import (
    _id,
    COMPACT_STYLE,
    crud_element_type,
    for_current_audience,
    listing_types,
    with_action_options,
)



#: The route of the view being mapped (see ``map_view``).
HOST_ROUTE: ContextVar[str | None] = ContextVar("mateu_host_route", default=None)

class ViewMapperMixin(MixinBase):
    def _offered(self, instance, f) -> bool:
        """Whether the page offers the method ``f`` of the view: not one the caller may not run."""
        # an @eyes_only action the caller may not run is refused on invocation and not
        # advertised either
        return (
            for_current_audience(getattr(f, "__mateu_audience__", None))
            and self.authorized(getattr(f, "__mateu_eyes_only__", None))
            # hidden by the view for this request (Java's PageButtonsBuilder.isVisible)
            and not (
                isinstance(instance, VisibilitySupplier)
                and instance.is_hidden(getattr(f, "__name__", ""))
            )
        )

    def page_bars(self, cls, instance) -> tuple[list, list, list, list]:
        """The page's header toolbar and button row (``@toolbar`` / ``@button``, or their suppliers),
        the actions they advertise and the toolbar's own buttons."""
        def offered(f) -> bool:
            return self._offered(instance, f)

        def disabled_by_supplier(b: Button, n: str) -> Button:
            # disabled by the view for this request (Java's PageButtonsBuilder.isDisabled)
            if isinstance(instance, DisabledSupplier) and instance.is_disabled(n):
                return b.model_copy(update={"disabled": True})
            return b

        # @toolbar methods: the header toolbar (Java's @Toolbar); advertised before the buttons
        toolbar_methods = [(n, f) for n, f in methods_with(cls, "__mateu_toolbar__") if offered(f)]
        # @toolbar(order=N) fixes the sequence (stable: equal orders keep declaration order)
        toolbar_methods.sort(key=lambda m: getattr(getattr(m[1], "__mateu_toolbar_look__", None), "order", 0))
        toolbar_buttons = [disabled_by_supplier(self.map_toolbar_button(n, f), n) for n, f in toolbar_methods]
        toolbar = grouped_toolbar(toolbar_methods, toolbar_buttons)
        page_button_methods = [
            (n, f)
            for n, f in methods_with(cls, "__mateu_button__")
            if offered(f) and not hasattr(f, "__mateu_toolbar__")
        ]
        # a bulk-bar button (@button(for_grid)) is drawn above its grid, not in the button row —
        # still advertised (Java's PageButtonsBuilder.getButtons skips it, FieldActionCollector
        # advertises it, not validated)
        bulk_bar_methods = [(n, f) for n, f in page_button_methods if getattr(f, "__mateu_for_grid__", None)]
        page_button_methods = [(n, f) for n, f in page_button_methods if not getattr(f, "__mateu_for_grid__", None)]
        # @button(order=N) fixes the sequence (stable), @button(group=...) collapses into a menu
        page_button_methods.sort(key=lambda m: getattr(getattr(m[1], "__mateu_button_look__", None), "order", 0))
        buttons = [disabled_by_supplier(self.map_button(n, f), n) for n, f in page_button_methods]
        button_methods = toolbar_methods + page_button_methods
        # A @rest_action button carries the client-side REST descriptor on its action.
        actions = [
            with_action_options(
                Action(id=b.action_id, rest_action=self._rest_action(f), shortcut=b.shortcut),
                cls,
                b.action_id,
            )
            for (n, f), b in zip(button_methods, toolbar_buttons + buttons)
        ] + [
            with_action_options(
                Action(id=camel_case(n), rest_action=self._rest_action(f), validation_required=False,
                       shortcut=getattr(f, "__mateu_shortcut__", None)),
                cls,
                camel_case(n),
            )
            for n, f in bulk_bar_methods
        ]
        buttons = grouped_toolbar(page_button_methods, buttons, "__mateu_button_look__")
        # a ToolbarSupplier / ButtonsSupplier wins over the @toolbar / @button methods; the ids its
        # buttons name are advertised when the view has a method for them (Java's
        # TreeActionHarvester over the page's toolbar and buttons)
        supplied_toolbar = (
            [self._form_button(b) for b in (instance.toolbar() or [])]
            if isinstance(instance, ToolbarSupplier) else None
        )
        supplied_buttons = (
            [self._form_button(b) for b in (instance.buttons() or [])]
            if isinstance(instance, ButtonsSupplier) else None
        )
        if supplied_toolbar is not None or supplied_buttons is not None:
            if supplied_toolbar is not None:
                toolbar_buttons = toolbar = supplied_toolbar
            if supplied_buttons is not None:
                buttons = supplied_buttons
            actions = []
            for b in toolbar_buttons + buttons:
                aid = b.action_id
                if (
                    aid
                    and all(a.id != aid for a in actions)
                    and resolve_action(cls, aid, lambda: {aid}) is not None
                ):
                    actions.append(
                        with_action_options(Action(id=aid, validation_required=False), cls, aid)
                    )
        return toolbar, buttons, actions, toolbar_buttons

    # ── Plain view ─────────────────────────────────────────────────────────────
    def map_view(self, cls, instance, route: str, layout_override=None) -> ServerSideComponent:
        # the route the view answers on: an island it embeds (fluent.EmbeddedView) with no route
        # of its own answers on it too (Java's EmbeddedView branch passes the consumed route on)
        token = HOST_ROUTE.set(route)
        try:
            return self._map_view(cls, instance, route, layout_override)
        finally:
            HOST_ROUTE.reset(token)

    def _map_view(self, cls, instance, route: str, layout_override=None) -> ServerSideComponent:
        element = crud_element_type(cls)
        if element is not None:
            return self.map_crud(cls, element, route, instance)
        if listing_types(cls) is not None:
            return self.map_listing(cls, route, instance)

        # the declared @title, else the record's own name, else the class name (record_title)
        # a TitleSupplier wins over @title (Java's PageMetadataExtractor.getTitle)
        title = self.T(record_title(cls, instance))
        def offered(f) -> bool:
            return self._offered(instance, f)

        toolbar, buttons, actions, toolbar_buttons = self.page_bars(cls, instance)
        fabs = self.fabs(cls)
        # A page FAB dispatches its actionId through the page's component like any button: the
        # client only SENDS an advertised action, so an unadvertised FAB was a dead click (Java's
        # FieldActionCollector advertises @Fab methods the same way, not validated).
        for fab in fabs or []:
            if all(a.id != fab.action_id for a in actions):
                actions.append(
                    with_action_options(
                        Action(id=fab.action_id, validation_required=False), cls, fab.action_id
                    )
                )
        # Field-declared actions, in Java's FieldActionCollector order: list fields' row-editing
        # actions, OnRowSelected() row clicks (the renderer drops a click whose action is not
        # advertised), Lookup() searches, Searchable() code lookups — then the @button methods.
        field_actions = self.field_actions(cls)
        # @action methods come first, as in Java's FieldActionCollector (every @Action method is
        # advertised, not validated, with its @action_options): the client only SENDS an
        # advertised action, so a bare @action was reachable only from a component naming it.
        declared_actions = [
            with_action_options(Action(id=camel_case(n), validation_required=False), cls, camel_case(n))
            for n, f in methods_with(cls, "__mateu_action__")
            if offered(f) and not hasattr(f, "__mateu_button__") and not hasattr(f, "__mateu_toolbar__")
        ]
        field_actions = [a for a in declared_actions if all(a.id != b.id for b in field_actions)] + field_actions
        # the nested data objects' actions (nested-form-action-<field>-<method>) come first, as in
        # Java's ActionMapper (addNestedFormsActions before everything else)
        nested_actions = self.nested_form_actions(cls, instance)
        if nested_actions:
            field_actions = nested_actions + [
                a for a in field_actions if all(a.id != b.id for b in nested_actions)
            ]
        actions = field_actions + [a for a in actions if all(a.id != b.id for b in field_actions)]
        # the row buttons (ColumnAction) of the form's own lists: unadvertised, the browser drops the click
        if row_buttons.declared_by(cls):
            actions.append(Action(id=row_buttons.ADVERTISED, validation_required=False))
        # @auto_save: the debounced save may name any action — Java's ActionMapper advertises the
        # "*" catch-all for an @AutoSave class, after the nested form actions
        if getattr(cls, "__mateu_auto_save__", None) is not None:
            actions = field_actions + [Action(id="*", validation_required=False)] + actions[len(field_actions):]
        # @Section(add_action / edit_action / view_more_action): the section affordance buttons
        # dispatch the named methods — advertised so the client sends them (Java's
        # SectionAffordances buttons are claimed by the page's component).
        for aid in section_affordance_ids(cls):
            if all(a.id != aid for a in actions):
                actions.append(with_action_options(Action(id=aid), cls, aid))
        # The header's record switcher dispatches _switchRecord when the user picks an entry
        # (Java's ActionMapper advertises RecordSwitcherSupplier.ACTION_ID).
        if isinstance(instance, RecordSwitcherSupplier):
            actions.append(
                Action(id=RecordSwitcherSupplier.ACTION_ID, validation_required=False)
            )

        # @rest_data: fetch the screen's initial data client-side on load — a synthetic
        # __restdata__ action carrying the REST descriptor (fired by the OnLoad trigger added
        # below), reusing the @rest_action fetch+merge path.
        rest_data_desc = self._rest_data(cls)
        if rest_data_desc is not None:
            actions.append(
                Action(id="__restdata__", validation_required=False, rest_action=rest_data_desc)
            )

        # A YAML page's layout (bound to this instance as its ModelView) renders as the page
        # content exactly like an archetype's fluent tree — its FormField ids bind to the
        # instance's state (seeded into initialData below), its Button actionIds (collected below)
        # route back to the instance's methods.
        # A ComponentTreeSupplier view (and the archetypes built on it) renders its tree DIRECTLY
        # as the fragment component — no Page wrapper, no page metadata, no SetWindowTitle command
        # (Java parity). A YAML layout_override, by contrast, is a reflected page and keeps the
        # Page wrapper.
        is_tree_supplier = isinstance(instance, ComponentTreeSupplier)
        tree = layout_override if layout_override is not None else self.component_tree(instance)
        if tree is not None:
            children = [self.map_component(tree)]
            # An explicit @size on the view sizes its whole surface (coherence-plan #8): a
            # full-canvas screen that fills the viewport and scrolls internally. Overrides inference.
            sizing = getattr(cls, "__mateu_size__", None)
            if is_tree_supplier and sizing and isinstance(children[0], ClientSideComponent):
                children[0] = children[0].model_copy(update={"sizing": sizing})
            # The tree's action ids are advertised so the web client sends them (it only sends
            # what the component advertises; anything else bubbles out unclaimed and is lost).
            # A YAML layout_override page advertises every id its buttons reference (they route
            # back to the ModelView's methods). A ComponentTreeSupplier advertises the ones it has
            # a handler method for — an id it cannot handle may be meant for an ancestor component
            # and must not be captured here (same rule in Java's TreeActionHarvester and .NET).
            known = {a.id for a in actions}
            from ..action_names import aliases, named

            # written as the method's own name, an id is advertised as the wire has it
            tree_ids = [named(aliases(cls), a) for a in self.collect_action_ids(tree)]
            for a in tree_ids:
                # handled = the method the action guard would let this id run, or an archetype's
                # built-in action the sync handler answers (calendar toolbar, view switcher…) —
                # unadvertised, those toolbars were dead in the web client
                handled = (
                    resolve_action(cls, a, lambda: set(tree_ids)) is not None
                    or a in _builtin_archetype_actions(instance)
                )
                # OWNER FIRST, then the action catalogue: an id the view neither declares nor has a
                # method for runs the catalogue entry of that id (Java's TreeActionHarvester).
                from_catalogue = (
                    not handled and self.action_catalog is not None and self.action_catalog.get(a) is not None
                )
                if a not in known and not from_catalogue and (not is_tree_supplier or handled):
                    known.add(a)
                    # a tree-referenced id is not validated (Java's ActionDto default)
                    actions.append(Action(id=a, validation_required=False))
            if self.action_catalog is not None:
                from ..action_registry import to_dto

                for entry in self.action_catalog.referenced_by(tree_ids, known, self.authorized):
                    known.add(entry.id)
                    actions.append(to_dto(entry))
        else:
            # Compact mode tightens the form: the FormLayout's minimum column width drops to 7em.
            compact_cw = "7em" if class_flag(cls, "__mateu_compact__", False) else None
            parts = _bare_components(self, cls, instance)
            if parts is not None:
                # nothing but components: no form to lay out, each is drawn as it is (Java's FormDetector)
                children = [self.map_component(part) for part in parts]
            else:
                children = self.wrap_aside(
                    cls, instance, self.form_cards(cls, instance, column_width=compact_cw)
                )

        # @welcome_banner: the Redwood "Welcome Banner" element is a plain HeroSection
        # prepended to the page content (mirrors Java's ReflectionPageMapper).
        welcome_banner = getattr(cls, "__mateu_welcome_banner__", None)
        if welcome_banner is not None:
            banner_title, banner_subtitle, banner_image = welcome_banner
            children = [
                self.map_component(
                    fluent.HeroSection(
                        id="welcome-banner",
                        title=self.T(banner_title) if banner_title else title,
                        subtitle=self._opt_t(banner_subtitle or None),
                        image=banner_image or None,
                        centered=True,
                        tone=hero_tone_wire(getattr(cls, "__mateu_welcome_banner_tone__", None)),
                        overline=self._opt_t(
                            getattr(cls, "__mateu_welcome_banner_overline__", "") or None
                        ),
                    )
                )
            ] + children

        # a page authored over a crud's sub-screen gets the crud's navigation (its own ids win)
        navigation = crud_navigation.current.get()
        if navigation is not None and navigation.view_type is cls:
            toolbar, buttons, actions = list(toolbar), list(buttons), list(actions)
            drawn = {b.action_id for b in [*toolbar_buttons, *buttons]}
            for target, injected in ((toolbar, navigation.toolbar), (buttons, navigation.buttons)):
                for label, aid in injected:
                    if aid not in drawn and not crud_navigation.owns(cls, aid):
                        target.append(Button(label=self.T(label), action_id=aid))
                        actions.append(Action(id=aid, validation_required=False))
        else:
            navigation = None

        compact = bool(class_flag(cls, "__mateu_compact__", False))
        page_type = page_type_of(cls)
        # An Inline() embedded island blends into its host: a sub-heading title (level 1) and no
        # header badges/KPIs (Java's EditableView.isInline → PageView.level=1).
        inline = is_inline_request()
        from .. import routed_tabs

        page_meta = PageMetadata(
            level=1 if inline else 0,
            # a routed tab's own page does not repeat the tab's label (Java's PageMapper +
            # RouteChains.dedupeTitle)
            # a lazy tab's level island is a part of its host's page: no title of its own
            title=None if is_level_request() else routed_tabs.dedupe_title(title),
            # pageTitle is the humanized class name (the derived page identity); title is the
            # declared @title. They coincide when the class name humanizes to the @title (Java parity).
            # a PageTitleSupplier wins over @page_title (Java's PageMetadataExtractor.getPageTitle)
            page_title=None if is_level_request() else self.page_title_of(cls, instance),
            subtitle=self._opt_t(
                instance.subtitle() if isinstance(instance, SubtitleSupplier)
                else class_flag(cls, "__mateu_subtitle__", None)
            ),
            # a ToolbarSupplier / ButtonsSupplier wins over the @toolbar / @button methods
            toolbar=toolbar,
            buttons=buttons,
            toc=getattr(cls, "__mateu_toc__", None),
            favicon=(getattr(cls, "__mateu_favicon__", None) or "").strip() or None,
            banners=self.banners(cls, instance),
            badges=[] if inline else self.badges(cls, instance),
            kpis=[] if inline else self.kpis(cls, instance),
            fabs=fabs,
            page_type=page_type,
            page_width=self.page_width_of(cls, instance),
            peer_nav=self.peer_nav(instance),
            switcher=self.record_switcher(instance),
            timestamp=self.timestamp_of(cls, instance),
            # a supplier wins over the annotation, one being dynamic (Java's PageMetadataExtractor)
            overline=self._opt_t(
                instance.overline() if isinstance(instance, OverlineSupplier)
                else class_flag(cls, "__mateu_overline__", None)
            ),
            title_placeholder=self._opt_t(
                instance.title_placeholder() if isinstance(instance, TitlePlaceholderSupplier)
                else class_flag(cls, "__mateu_title_placeholder__", None)
            ),
            title_is_text=True if titled_by_data(cls, instance) else None,
            breadcrumbs=self.declared_breadcrumbs(cls, instance),
            no_breadcrumbs=True if getattr(cls, "__mateu_no_breadcrumbs__", False) else None,
            avatar=self.page_avatar(cls, instance),
            header=self.page_header(cls, instance),
            footer=self.page_footer(cls, instance),
        )
        if is_tree_supplier:
            # The tree is the fragment component: the ServerSide holds the mapped tree children
            # directly and carries the supplier's own container style (Java's
            # ComponentTreeSupplier.style(), default "max-width:900px;margin: auto;").
            server_children = children
            server_style = instance.style()
            # its page bars and declared header pieces wrap the tree in a page that carries them
            # a plain tree draws no heading of its own: a declared title needs the page (the
            # browser writes it itself for a dashboard, a collection and a detail page)
            titled = (
                page_type == "form"
                and not inline
                and not is_level_request()
                and (isinstance(instance, TitleSupplier) or class_flag(cls, "__mateu_title__", None) is not None)
            )
            wrapper = composed_page_header(page_meta, children, titled)
            if wrapper is not None:
                server_children = [ClientSideComponent(metadata=wrapper, children=children)]
        else:
            # @style / @css_classes on the class: the page component's own (Java's class @Style /
            # @CssClasses); compact mode prepends its density overrides
            declared_style = getattr(cls, "__mateu_style__", None)
            page_style = (
                (COMPACT_STYLE + (declared_style or "")) if compact else declared_style
            )
            page = ClientSideComponent(
                metadata=page_meta,
                children=children,
                style=page_style or None,
                css_classes=getattr(cls, "__mateu_css_classes__", None) or None,
            )
            server_children = [page]
            server_style = None
        triggers, emits = self.events_of(cls)
        # The ids the view's own triggers name (@subscribe_to) are advertised too — the server
        # already runs them (action_guard counts a subscription's action as declared), but the
        # web client only SENDS what the component advertises, so the subscription fired, bubbled
        # out unclaimed and was lost (Java's ActionMapper.triggeredActions; same rule).
        # In declaration order (each trigger's action, then the action an on_success / on_error
        # follows), and plain ids: Java advertises them with no flags.
        ordered_ids = list(dict.fromkeys(triggered_action_ids(cls) + [
            aid
            for aid in (getattr(t, "action_id", None) for t in triggers)
            if isinstance(aid, str) and aid
        ]))
        trigger_ids: set[str] = set(ordered_ids)
        known_ids = {a.id for a in actions}
        for aid in ordered_ids:
            if aid not in known_ids and resolve_action(cls, aid, lambda: trigger_ids) is not None:
                actions = list(actions) + [Action(id=aid, validation_required=False)]
        # @rest_data: fire the synthetic __restdata__ action on load (the action is advertised above).
        if rest_data_desc is not None:
            triggers = list(triggers) + [Trigger(type="OnLoad", action_id="__restdata__")]
        from .. import nested_forms

        initial_data: dict = {}
        if tree is not None and self.components is not None:
            # what a business component it draws keeps from the caller is not in its state either
            from ..component_registry import component_refs_in
            from ..yaml_access import hide

            unseen = self.components.hidden_for(component_refs_in(tree), self.authorized)
            for f in view_fields(type(instance)) if unseen else ():
                if f.owner is not None and camel_case(f.name) in unseen:
                    hide(f.owner, {camel_case(f.name)})
        if tree is not None:
            # Tree-supplier views (archetypes): scalar attributes are the view's state — seed
            # them into initialData so they round-trip through componentState (search text,
            # selection, switcher value…).
            declared = {
                name
                for c in type(instance).__mro__
                for name in getattr(c, "__annotations__", {})
                if not name.startswith("_")
            }
            # the caller may not read every one: those are not in the state either
            declared -= {f.name for f in view_fields(type(instance)) if not self._permitted(f)}
            for name in declared:
                value = getattr(instance, name, None)
                if value is None or isinstance(value, (str, int, float, bool)):
                    initial_data[camel_case(name)] = value
                elif isinstance(value, list) and all(
                    isinstance(v, (str, int, float, bool)) or nested_forms.is_nested_form_type(type(v))
                    for v in value
                ):
                    # a list of the application's own data (what a conversation said) is state too,
                    # with what the caller may read of each
                    initial_data[camel_case(name)] = self.readable(value)
        else:
            initial_data = self.form_initial_data(cls, instance)
        from mateu_ui.uidl import CollectionDetail

        if isinstance(instance, CollectionDetail) and "selectedId" in initial_data:
            # the selection rides under Java's key: the renderers mark the open row from
            # state._selectedId (the listing contract)
            initial_data[CollectionDetail.SELECTED_ID_KEY] = initial_data.pop("selectedId")
        if isinstance(instance, CollectionDetail):
            # A CollectionDetail (a reflected form, as Java's): its listing's search and row-open
            # view, and the older selection / filter actions, all answered in place by the sync
            # handler (Java's @Action methods on the archetype; advertised in this fixed order).
            known = {a.id for a in actions}
            actions = list(actions) + [
                Action(id=aid, validation_required=False)
                for aid in CollectionDetail.ACTION_IDS
                if aid not in known
            ]
        refresh = getattr(cls, "__mateu_refresh_action__", None)
        if refresh:
            # any field change re-renders the view in place (debounced) — the AutoSave
            # trigger the shared frontend already honors
            triggers = list(triggers) + [
                {
                    "type": "AutoSave",
                    "actionId": refresh,
                    "debounceMillis": getattr(cls, "__mateu_refresh_debounce__", 400),
                }
            ]
            # ...and the action it fires is the view's own: unadvertised, the client let it
            # bubble (web: lost; native: sent to the APP type → "Action not found"), so typing
            # in a CollectionDetail / GeneralOverview search field never filtered anything
            if all(a.id != refresh for a in actions):
                actions = list(actions) + [Action(id=refresh, validation_required=False)]
        # a field the YAML layout guarding this request hides from the caller: not sent
        from ..yaml_access import without_yaml_hidden

        initial_data = without_yaml_hidden(initial_data)
        # Proxy mode (RestOptions/rest_listing/rest_action/rest_data with proxy=True): advertise the
        # reserved __restfetch__ action so the renderer can route the fetch through the server (which
        # resolves the DECLARED source, injects ${secret.X} and fetches server-side).
        if self._has_proxy_source(cls, instance):
            actions = list(actions) + [Action(id="__restfetch__")]
        # A layoutDelta: page: the human's decisions re-applied over the freshly inferred layout.
        server_children = apply_layout_delta(server_children, active_layout_delta(cls))
        return ServerSideComponent(
            id=_id(),
            server_side_type=type_name(cls),
            route=route,
            children=server_children,
            style=server_style,
            initial_data=initial_data,
            actions=actions,
            triggers=triggers,
            emits_name=emits,
            confirm_on_navigation_if_dirty=bool(class_flag(cls, "__mateu_confirm_dirty__", False)),
            rules=self.map_rules(cls, instance),
            page_width=self.page_width_of(cls, instance),
            page_type=page_type,
            static_view=bool(class_flag(cls, "__mateu_static_view__", False)),
            # declared constraints → client-side validations; a tree supplier composes its own
            # tree, it is not a form (Java's ValidationMapper: page/form/record only)
            validations=(
                [] if is_tree_supplier else client_validations(self, cls, instance)
            ),
        )


def _bare_components(mapper, cls, instance) -> list | None:
    """The components of a view that holds nothing else: every field typed as a component, with no marker of
    its own. None when the view has any data, so it is a form."""
    fields = view_fields(cls)
    if not fields:
        return None
    parts = []
    for f in fields:
        if f.markers or not (isinstance(f.type, type) and issubclass(f.type, fluent.Component)):
            return None
        value = getattr(instance, f.name, None) if mapper._permitted(f) else None
        if value is not None:
            parts.append(value)
    return parts


def _builtin_archetype_actions(instance) -> frozenset[str]:
    """The ids an archetype's own tree references and the sync handler answers in place (see
    ``sync_handler.dispatch``), with no method of that name on the view."""
    from mateu_ui.uidl import CalendarPage, ComponentTreeSupplier, DataManagement, GanttPage, TodoList

    ids: set[str] = set()
    if isinstance(instance, CalendarPage):
        ids |= {"openCalendarEvent", "previousCalendarMonth", "nextCalendarMonth", "goCalendarToday",
                "goCalendarToDate", "switchCalendarView", "openCalendarDay", "createCalendarEvent"}
    if isinstance(instance, GanttPage):
        ids.add("selectGanttTask")
    if isinstance(instance, TodoList):
        ids.add("openTodoItem")
    if isinstance(instance, DataManagement):
        ids |= {"switchToGrid", "switchToGantt", "toggleEndPanel", "toggleBottomPanel"}
    if isinstance(instance, ComponentTreeSupplier):
        ids |= {"selectCollectionItem", "filterCollection", "switchRecord"}
    return frozenset(ids)


def grouped_toolbar(methods, buttons, look_attr: str = "__mateu_toolbar_look__"):
    """The @toolbar buttons (already in order) grouped as Java's PageButtonsBuilder does: methods
    sharing a non-blank ``group`` collapse into ONE entry at the first one's place — a dropdown
    labelled with the group name, or, when a member is ``group_primary``, a SPLIT button (that
    member with the others as children). A ``/`` in the group nests: ``"Documents/Print"`` is the
    submenu Print inside the Documents menu (the same rule applied per level)."""
    entries = []
    for (name, fn), button in zip(methods, buttons):
        look = getattr(fn, look_attr, None)
        group = getattr(look, "group", None) or ""
        path = [part.strip() for part in group.split("/") if part.strip()]
        entries.append((name, look, button, path))
    return _grouped(entries, 0)


def _grouped(entries, depth: int):
    """One level of grouped toolbar entries (Java's PageButtonsBuilder): at the top a member of the
    group itself marked ``group_primary`` makes it a SPLIT button; a group whose members are all
    one level deep keeps the shape it had before hierarchical actions (its members' separators
    dropped), one with submenus keeps every item's separator, each submenu taking its first
    member's."""
    from ..naming import humanize_constant

    order: list[str] = []
    groups: dict[str, list] = {}
    for entry in entries:
        name, _look, _button, path = entry
        key = path[depth] if len(path) > depth else "\u0000" + name
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(entry)
    out = []
    for key in order:
        members = groups[key]
        if key.startswith("\u0000"):
            look, button = members[0][1], members[0][2]
            out.append(button if depth == 0 else button.model_copy(
                update={"separator_before": bool(getattr(look, "separator_before", False))}))
            continue
        _, first_look, first, _ = members[0]
        separator = bool(getattr(first_look, "separator_before", False))
        primary = next(
            (e for e in members if depth == 0 and len(e[3]) == 1 and getattr(e[1], "group_primary", False)), None
        )
        rest = [e for e in members if e is not primary]
        if all(len(e[3]) == depth + 1 for e in rest):
            children = [e[2].model_copy(update={"separator_before": False}) for e in rest] if depth == 0 \
                else [e[2].model_copy(update={"separator_before": bool(getattr(e[1], "separator_before", False))})
                      for e in rest]
        else:
            children = _grouped(rest, depth + 1)
        if primary is not None:
            out.append(primary[2].model_copy(update={"children": children, "split": True, "separator_before": separator}))
        else:
            out.append(type(first)(label=humanize_constant(key), action_id="", children=children, separator_before=separator))
    return out
