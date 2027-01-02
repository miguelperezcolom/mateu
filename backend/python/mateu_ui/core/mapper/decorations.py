"""Page decorations: banners, badges, KPIs, peer navigation, timestamp, FABs, events (Java's PageMetadataExtractor)."""

from __future__ import annotations

import datetime
from functools import partial
from typing import Any

from mateu_ui.dtos import (
    Badge,
    Banner,
    BreadcrumbRecord,
    CustomTrigger,
    OnErrorTrigger,
    OnLoadTrigger,
    OnSuccessTrigger,
    OnValueChangeTrigger,
    Fab,
    Kpi,
    Option,
    PeerNav,
    RecordSwitcherRecord,
)
from mateu_ui.uidl import (
    BreadcrumbsSupplier,
    HeaderBadge,
    Label,
    Money,
    TriggerType,
    kpi as KpiMarker,
    PeerNavigationSupplier,
    RecordSwitcherSupplier,
    Timestamp,
    ToneSupplier,
)

from .. import held_values
from ..naming import camel_case, humanize
from ..reflection import (
    methods_with,
    view_fields,
)
from ._base import MixinBase


def tone_of(page, name: str) -> str | None:
    """The tone the page gives to a key figure or a tab (``ToneSupplier``); None for none."""
    tone = page.tone_of(name) if isinstance(page, ToneSupplier) else None
    return tone if tone and tone != "none" else None


def key_figure(title: str, value, money: bool, tone: str | None, text: Any = str) -> Kpi:
    """A key figure on the wire: a date, a time and an amount of money travel as plain text (ISO)
    with their type, so the client writes them in the UI's locale; anything else as its text
    (Java's KeyFigures)."""
    if value is None:
        return Kpi(title=title, text="", tone=tone)
    # datetime is a subclass of date: check it first
    if isinstance(value, datetime.datetime):
        return Kpi(title=title, text=value.isoformat(), tone=tone, data_type="dateTime")
    if isinstance(value, datetime.date):
        return Kpi(title=title, text=value.isoformat(), tone=tone, data_type="date")
    if isinstance(value, datetime.time):
        return Kpi(title=title, text=value.isoformat(), tone=tone, data_type="time")
    return Kpi(title=title, text=text(value) or "", tone=tone, data_type="money" if money else None)


class DecorationMapperMixin(MixinBase):
    # ── Decorations ────────────────────────────────────────────────────────────
    def page_title_of(self, cls, instance) -> str:
        """The browser-tab title: a PageTitleSupplier, else @page_title, else the humanized class
        name (Java's PageMetadataExtractor.getPageTitle)."""
        from mateu_ui.uidl.suppliers import PageTitleSupplier

        if isinstance(instance, PageTitleSupplier):
            return self.T(instance.page_title())
        declared = getattr(cls, "__mateu_page_title__", None)
        return self.T(declared) if declared else humanize(cls.__name__)

    @staticmethod
    def page_width_of(cls, instance) -> str | None:
        """@page_width on the class wins over a PageWidthSupplier (Java's PageWidthResolver)."""
        from mateu_ui.uidl.suppliers import PageWidthSupplier

        declared = getattr(cls, "__mateu_page_width__", None)
        if declared:
            return declared
        if isinstance(instance, PageWidthSupplier):
            supplied = instance.page_width()
            return None if supplied is None else str(getattr(supplied, "value", supplied))
        return None

    def banners(self, cls, instance) -> list[Banner]:
        from mateu_ui.uidl.suppliers import BannerSupplier

        if isinstance(instance, BannerSupplier):
            # the banners the page supplies in code win over its @banner methods
            return [
                Banner(
                    theme=getattr(b.theme, "value", b.theme), title=b.title,
                    description=b.description, has_icon=False,
                    has_close_button=bool(b.closeable),
                    timeout_seconds=int(b.timeout_seconds or 0),
                )
                for b in (instance.banners() or [])
            ]
        out = []
        for name, fn in self.offered_with(cls, "__mateu_banner__"):
            a = getattr(fn, "__mateu_banner__")
            ret = getattr(instance, name)()
            desc = ret if isinstance(ret, str) else None
            # Java's declarative @Banner does not emit hasIcon (the DTO default is True, but the
            # reference omits it → false to the renderer); match that so the wire is identical.
            out.append(Banner(
                theme=a.theme.value, title=a.title, description=desc, has_icon=False,
                has_close_button=bool(getattr(a, "closeable", False)),
                timeout_seconds=int(getattr(a, "timeout_seconds", 0) or 0),
            ))
        return out

    def badges(self, cls, instance) -> list[Badge]:
        from mateu_ui.uidl.suppliers import HeaderBadgesSupplier

        if isinstance(instance, HeaderBadgesSupplier):
            # the badges the page supplies in code win over HeaderBadge() fields; a blank one is
            # skipped (Java's PageMetadataExtractor.getBadges)
            supplied = list(instance.header_badges() or [])
            for b in supplied:
                if b is not None and not hasattr(b, "text"):
                    hint = " (HeaderBadge() marks a field, it is not a component)" if isinstance(b, HeaderBadge) else ""
                    raise TypeError(
                        f"{type(instance).__name__}.header_badges() must return Badge(text, color) components, "
                        f"got {type(b).__name__}{hint}"
                    )
            return [
                Badge(text=b.text, color=b.color or "normal", pill=bool(b.pill))
                for b in supplied
                if b is not None and b.text and b.text.strip()
            ]
        out = []
        for f in view_fields(cls):
            hb = f.marker(HeaderBadge)
            # a field the caller may not read says nothing in the header either: its badge, KPI
            # and timestamp are its value (Java's PageMetadataExtractor)
            if hb is None or not self._permitted(f):
                continue
            value = getattr(instance, f.name, None)
            if f.type is bool:
                # Java's @BadgeInHeader on a boolean: the label while true, no chip while false
                text = (
                    (hb.label or (f.marker(Label).value if f.has(Label) else humanize(f.name)))
                    if value is True
                    else None
                )
            else:
                text = held_values.said(self, value)
            if not text or not text.strip():
                continue
            out.append(Badge(text=text, color=hb.color))
        return out

    def offered_with(self, cls, attr: str) -> list[tuple[str, Any]]:
        """The methods of a kind the caller may see: what one says is a value like any other, and an
        action they may not run is not advertised either (Java's Authorizer.isVisible)."""
        return [(n, fn) for n, fn in methods_with(cls, attr) if self.authorized(getattr(fn, "__mateu_eyes_only__", None))]

    def kpis(self, cls, instance) -> list[Kpi]:
        out = []
        # Method KPIs (@kpi on a method): the method's return value is the KPI text.
        for name, fn in self.offered_with(cls, "__mateu_kpi__"):
            title = getattr(fn, "__mateu_kpi__")
            value = getattr(instance, name)()
            out.append(key_figure(title, value, False, tone_of(instance, name)))
        # Field KPIs (kpi() as a field marker): the field's value is the KPI text; the field is
        # hoisted out of the form body (see visible()).
        for f in view_fields(cls):
            marker = f.marker(KpiMarker)
            if marker is None or not self._permitted(f):
                continue
            value = getattr(instance, f.name, None)
            out.append(key_figure(marker.title, value, f.has(Money), tone_of(instance, f.name), partial(held_values.said, self)))
        return out

    def declared_breadcrumbs(self, cls, instance) -> "list[BreadcrumbRecord] | None":
        """The breadcrumb trail the page declares: a ``BreadcrumbsSupplier`` wins over its
        ``@breadcrumbs``; None when it declares none (Java's PageSectionExtractor.getBreadcrumbs)."""
        if isinstance(instance, BreadcrumbsSupplier):
            supplied = instance.breadcrumbs()
            if supplied is None:
                return None
            return [BreadcrumbRecord(text=b.text, link=b.link) for b in supplied]
        declared = getattr(cls, "__mateu_breadcrumbs__", None)
        if not declared:
            return None
        return [BreadcrumbRecord(text=b.text, link=b.link) for b in declared]

    def peer_nav(self, instance) -> "PeerNav | None":
        """Previous/next peer-object arrows (the Redwood "next/previous object" header element)
        from a ``PeerNavigationSupplier``; None when the page supplies none."""
        if not isinstance(instance, PeerNavigationSupplier):
            return None
        p = instance.peers()
        if p is None:
            return None
        return PeerNav(
            prev_label=p.prev_label,
            prev_route=p.prev_route,
            next_label=p.next_label,
            next_route=p.next_route,
        )

    def record_switcher(self, instance) -> "RecordSwitcherRecord | None":
        """The header's record/context switcher (the Redwood selectObject/selectContext element)
        from a ``RecordSwitcherSupplier``; None when the page supplies none (mirrors Java's
        PageMapper.mapSwitcher)."""
        if not isinstance(instance, RecordSwitcherSupplier):
            return None
        sw = instance.switcher()
        if sw is None:
            return None
        sw_type = getattr(sw.type, "value", sw.type) or "object"
        return RecordSwitcherRecord(
            options=[self.readable_option(self._switcher_option(o)) for o in sw.options],
            value=None if sw.value is None else str(sw.value),
            type=str(sw_type),
            label=self._opt_t(sw.label),
            searchable=bool(sw.searchable),
            disabled=bool(sw.disabled),
            action_id=RecordSwitcherSupplier.ACTION_ID,
        )

    def _switcher_option(self, o) -> Option:
        """A switcher entry: a ``(value, label)`` pair, an ``Option`` or anything with
        ``value``/``label`` (attributes or dict keys)."""
        if isinstance(o, Option):
            return o
        if isinstance(o, (tuple, list)):
            value = o[0]
            label = o[1] if len(o) > 1 else o[0]
        elif isinstance(o, dict):
            value, label = o.get("value"), o.get("label", o.get("value"))
        else:
            value = getattr(o, "value", o)
            label = getattr(o, "label", value)
        # a number keeps its type, as Java's OptionDto.value (an Object) does
        keep = isinstance(value, (int, float)) and not isinstance(value, bool)
        return Option(value=value if keep else self._option_text(value), label=self._option_text(label))

    def timestamp_of(self, cls, instance) -> str | None:
        """The page's "last updated" timestamp from the first ``Timestamp()`` field (an optional
        label prefix + the value's str()); None when there is no such field or its value is None."""
        for f in view_fields(cls):
            marker = f.marker(Timestamp)
            if marker is None:
                continue
            if not self._permitted(f):
                return None
            value = getattr(instance, f.name, None)
            text = held_values.said(self, value)
            if text is None:
                return None
            return text if not marker.label else f"{marker.label} {text}"
        return None

    # ── The page's own blocks: avatar, header, footer (Java's PageSectionExtractor) ───────────
    def _page_blocks(self, cls, instance, marker) -> list:
        if instance is None:
            return []
        out = []
        for f in view_fields(cls):
            if f.has(marker) and self._permitted(f):
                value = getattr(instance, f.name, None)
                if value is not None:
                    out.append(value)
        return out

    def page_avatar(self, cls, instance):
        """The page's avatar block: an AvatarSupplier wins over an ``Avatar()`` field (the first)."""
        from mateu_ui.uidl import AvatarSupplier
        from mateu_ui.uidl.markers import Avatar as AvatarMarker

        if isinstance(instance, AvatarSupplier):
            value = instance.avatar()
        else:
            blocks = self._page_blocks(cls, instance, AvatarMarker)
            value = blocks[0] if blocks else None
        if value is None:
            return None
        mapped = self._page_block(value)
        # the page sizes its avatar block (Java's PageMapper/FormMapper addStyle)
        return mapped.model_copy(
            update={"style": f"{getattr(mapped, 'style', None) or ''};width: 4rem;height: 4rem;"}
        )

    def page_header(self, cls, instance) -> list | None:
        """The page's header blocks: a HeaderSupplier wins over the ``Header()`` fields."""
        from mateu_ui.uidl import HeaderSupplier
        from mateu_ui.uidl.markers import Header as HeaderMarker

        blocks = (
            list(instance.header() or []) if isinstance(instance, HeaderSupplier)
            else self._page_blocks(cls, instance, HeaderMarker)
        )
        return [self._page_block(b) for b in blocks] or None

    def page_footer(self, cls, instance) -> list | None:
        """The page's footer blocks: a FooterSupplier wins over the ``Footer()`` fields."""
        from mateu_ui.uidl import FooterSupplier
        from mateu_ui.uidl.markers import Footer as FooterMarker

        blocks = (
            list(instance.footer() or []) if isinstance(instance, FooterSupplier)
            else self._page_blocks(cls, instance, FooterMarker)
        )
        return [self._page_block(b) for b in blocks] or None

    def _page_block(self, value):
        return self.map_component(value)

    def fabs(self, cls) -> list[Fab]:
        out = []
        for name, fn in self.offered_with(cls, "__mateu_fab__"):
            a = getattr(fn, "__mateu_fab__")
            # Java's label is the method's name humanised (or its @Label) when none is given
            out.append(Fab(
                icon=a.icon, action_id=camel_case(name), label=a.label or humanize(name),
                order=a.order, button_style=getattr(a, "button_style", "primary") or "primary",
            ))
        out.sort(key=lambda f: f.order)
        return out

    def events_of(self, cls) -> tuple[list[Any], str | None]:
        # @trigger()s first, then @subscribe_to()s — Java's TriggerMapper.createTriggers order
        triggers: list[Any] = [_trigger_wire(t) for t in getattr(cls, "__mateu_triggers__", ())]
        options = getattr(cls, "__mateu_subscription_options__", {})
        for e, a in getattr(cls, "__mateu_subscriptions__", ()):
            source, from_, condition = options.get((e, a), ("DOCUMENT", "", ""))
            triggers.append(
                # the action id is the camelCase of the method name, as for every other action id
                CustomTrigger(
                    event=e, action_id=camel_case(a), source=source,
                    from_=from_ or None, condition=condition or None,
                )
            )
        # @auto_save: after the @trigger()s and @subscribe_to()s, as Java's TriggerMapper adds it
        auto_save = getattr(cls, "__mateu_auto_save__", None)
        if auto_save is not None:
            debounce, action = auto_save
            triggers.append(
                {"type": "AutoSave", "actionId": camel_case(action), "debounceMillis": debounce}
            )
        return triggers, getattr(cls, "__mateu_emits__", None)


def triggered_action_ids(cls) -> list[str]:
    """The action ids a view's own triggers name: each @trigger's action, the action an
    on_success / on_error trigger follows, and each @subscribe_to's action (Java's
    ActionMapper.triggeredActions)."""
    ids: list[str] = []
    for t in getattr(cls, "__mateu_triggers__", ()):
        ids.append(camel_case(t.action))
        if t.type in (TriggerType.on_success, TriggerType.on_error) and t.called_action:
            ids.append(camel_case(t.called_action))
    ids.extend(camel_case(a) for _e, a in getattr(cls, "__mateu_subscriptions__", ()) if a)
    auto_save = getattr(cls, "__mateu_auto_save__", None)
    if auto_save is not None and auto_save[1]:
        ids.append(camel_case(auto_save[1]))
    return [i for i in dict.fromkeys(ids) if i]


def _trigger_wire(t) -> Any:
    """A @trigger declaration as its wire DTO (mirrors Java's TriggerMapper.mapToTrigger: a raw
    on_custom_event trigger listens on the component itself, SELF)."""
    action_id = camel_case(t.action)
    called = camel_case(t.called_action) if t.called_action else t.called_action
    if t.type is TriggerType.on_success:
        return OnSuccessTrigger(
            action_id=action_id, called_action_id=called, condition=t.condition,
            timeout_millis=t.timeout_millis, background=t.background,
        )
    if t.type is TriggerType.on_error:
        return OnErrorTrigger(action_id=action_id, called_action_id=called, condition=t.condition)
    if t.type is TriggerType.on_value_change:
        return OnValueChangeTrigger(action_id=action_id, property_name=t.property_name, condition=t.condition)
    if t.type is TriggerType.on_custom_event:
        return CustomTrigger(
            event=t.event_name, action_id=action_id, source="SELF", condition=t.condition or None
        )
    return OnLoadTrigger(
        action_id=action_id, timeout_millis=t.timeout_millis, times=t.times,
        condition=t.condition, background=t.background,
    )
