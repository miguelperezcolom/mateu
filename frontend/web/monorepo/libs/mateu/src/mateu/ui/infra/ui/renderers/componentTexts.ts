import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import { interpolate, InterpolationContext } from '@infra/ui/interpolation.ts'
import { ComponentData, ComponentState } from '@infra/ui/renderers/types.ts'

/** The texts of one object: its own, its string lists, and those of the objects it holds. */
interface Texts {
    fields?: string[]
    strings?: string[]
    objects?: Record<string, Texts>
}

const of = (...fields: string[]): Texts => ({ fields })

/**
 * The text props of the components whose renderer draws them as they come. A component that
 * interpolates its own (Text, Button, Image, Avatar, MetricCard, HeroSection…) is NOT listed: a text
 * is interpolated once, or a value that holds a `${…}` would be evaluated. Nor are Code (a `${` is
 * part of the code) and what people write (comments, chat messages).
 */
const TEXTS: Record<string, Texts> = {
    Map: { fields: ['position', 'zoom'], objects: { markers: of('label', 'description') } },
    ActionPanel: { fields: ['label'], objects: {
        categories: { fields: ['title'], objects: { actions: of('label') } },
    } },
    AddOnPicker: { fields: ['totalLabel'], objects: { items: of('title', 'description', 'includedLabel') } },
    Breadcrumbs: { fields: ['text', 'link', 'currentItemText'], objects: { breadcrumbs: of('text', 'link') } },
    BulletedList: { strings: ['items'] },
    CalloutCard: of('title', 'description', 'ctaLabel'),
    Checklist: { fields: ['title'], objects: { items: of('label') } },
    ComparisonCard: of('title', 'leftLabel', 'leftValue', 'rightLabel', 'rightValue', 'delta'),
    CookieConsent: of('message', 'learnMore', 'learnMoreLink', 'dismiss'),
    DashboardPanel: of('title', 'subtitle'),
    EmptyState: of('title', 'description', 'actionLabel'),
    Faq: { objects: { items: of('question', 'answer') } },
    FeatureGrid: { objects: { features: of('title', 'description') } },
    FileList: { objects: { files: of('name', 'size', 'url') } },
    Funnel: { objects: { stages: of('label') } },
    Ledger: { fields: ['totalLabel'], objects: { lines: of('concept', 'includedLabel') } },
    MessageList: of('emptyText'),
    Meter: of('label', 'unit', 'caption'),
    NotFound: of('title', 'message', 'backRoute', 'backLabel'),
    OfferCard: { fields: ['tag', 'title', 'subtitle', 'image', 'priceLabel', 'actionLabel', 'currentLabel',
        'addedLabel'], strings: ['features'] },
    PaymentPicker: { fields: ['contextLabel', 'contextValue', 'confirmLabel'], objects: { methods: of('label') } },
    PricingTable: { objects: { plans: { fields: ['name', 'price', 'period', 'ctaLabel'], strings: ['features'] } } },
    ProgressBar: of('text'),
    ProgressSteps: { fields: ['resultTitle'], objects: { steps: of('title', 'description') } },
    ResourceGrid: { fields: ['recommendedLabel'], objects: { items: of('title', 'subtitle', 'statusLabel', 'note') } },
    StatusList: { objects: { items: { fields: ['title', 'description', 'status', 'actionLabel', 'actionLabel2',
        'actionLabel3'], strings: ['lines'] } } },
    TaskProgress: of('label', 'actionLabel'),
    Testimonials: { objects: { items: of('quote', 'author', 'role', 'avatar') } },
    Timeline: { objects: { items: of('title', 'description', 'timestamp') } },
    Tooltip: of('text'),
    TrendChart: { fields: ['title'], strings: ['labels'] },
}

type Obj = Record<string, unknown>

/** `value` with its texts interpolated, or `value` itself when it holds no template. */
const resolveObject = (value: Obj, texts: Texts, text: (s: string) => string): Obj => {
    let copy: Obj | undefined
    const set = (key: string, resolved: unknown) => {
        if (resolved === value[key]) return
        copy ??= { ...value }
        copy[key] = resolved
    }
    const one = (v: unknown) => typeof v === 'string' && v.includes('${') ? text(v) : v
    const many = (v: unknown, map: (item: unknown) => unknown) => {
        if (!Array.isArray(v)) return one(v)
        const out = v.map(map)
        return out.every((item, i) => item === v[i]) ? v : out
    }
    for (const key of texts.fields ?? []) set(key, one(value[key]))
    for (const key of texts.strings ?? []) set(key, many(value[key], one))
    for (const [key, inner] of Object.entries(texts.objects ?? {})) {
        const item = (v: unknown) => v && typeof v === 'object' ? resolveObject(v as Obj, inner, text) : v
        const held = value[key]
        set(key, Array.isArray(held) ? many(held, item) : item(held))
    }
    return copy ?? value
}

const copies = new WeakMap<ClientSideComponent, { said: string, copy: ClientSideComponent }>()

/**
 * The component with the `${…}` of its metadata's texts resolved. The same object while they
 * resolve the same: an element bound to its metadata keeps its own state by identity.
 */
export const withInterpolatedTexts = (component: ClientSideComponent, state: ComponentState,
    data: ComponentData, appState: ComponentState, appData: ComponentData): ClientSideComponent => {
    const metadata = component.metadata as unknown as Obj | undefined
    const texts = metadata && TEXTS[metadata['type'] as string]
    if (!metadata || !texts) return component
    const extra: InterpolationContext = { appState: appState ?? {}, appData: appData ?? {} }
    const said: string[] = []
    const resolved = resolveObject(metadata, texts, (s) => {
        const out = interpolate(s, state, data, extra)
        said.push(out)
        return out
    })
    if (resolved === metadata) return component
    const key = JSON.stringify(said)
    const last = copies.get(component)
    if (last && last.said === key) return last.copy
    const copy = { ...component, metadata: resolved } as unknown as ClientSideComponent
    copies.set(component, { said: key, copy })
    return copy
}
