// One small design per entry of contract.json, as a designer would make it with the library: each
// part inside its parent, texts typed in the text layers, config in the properties panel, data where
// the kit can say it. `componentDesigns(contract)` turns them into screens for synthetic.mjs and says
// which typed texts must end up visible on the painted page.
import { planEntry } from '../../plugin/src/plan.ts'

/** c(name, {t: typed text layers, p: properties, v: variants, s: slots}) — name without `Mateu/`. */
const c = (name, o = {}) => ({ name: `Mateu/${name}`, ...o })

// ── small parts, reused inside containers ───────────────────────────────────────────────────────
const text = (value) => c('Display/Text', { v: { size: 'm' }, t: { Text: value } })
const field = (fieldId, label) => c('Field/TextField', { p: { fieldId }, t: { Label: label } })
const button = (label, actionId = 'save') => c('Actions/Button', { p: actionId ? { actionId } : {}, t: { Label: label } })
const column = (columnId, label, p = {}) => c('Crud/GridColumn', { p: { columnId, ...p }, t: { Label: label } })
const metric = (title, value) => c('Display/MetricCard', { t: { Title: title, Value: value, Trend: 'Up 4% this week' } })
const avatar = (name) => c('Display/Avatar', { t: { Name: name } })
const tab = (label, body) => c('Layout/Tab', { t: { Label: label }, s: { content: [text(body)] } })
const accordionPanel = (label, body) => c('Layout/AccordionPanel', { p: { active: true }, t: { Label: label }, s: { content: [text(body)] } })
const formItem = (child) => c('Layout/FormItem', { s: { content: [child] } })
const formRow = (...items) => c('Layout/FormRow', { s: { content: items } })
const boardItem = (body) => c('Layout/BoardLayoutItem', { s: { content: [text(body)] } })
const boardRow = (...items) => c('Layout/BoardLayoutRow', { s: { content: items } })
const panel = (title, body) => c('Layout/DashboardPanel', { t: { Title: title, Subtitle: 'Since Monday' }, s: { content: [text(body)] } })
const foldout = (title, body) => c('Layout/FoldoutPanel', { p: { open: true }, t: { Title: title, Subtitle: 'Details' }, s: { content: [text(body)], summary: [text(`${title} at a glance`)] } })
const step = (id, title, body) => c('Page Templates/GuidedProcessStep', { p: { id }, t: { Title: title, Description: `About the ${title.toLowerCase()} step` }, s: { content: [text(body)] } })

const docked = (id, title, body) => c('Page Templates/DockedPanel', { p: { id, open: true }, t: { Title: title }, s: { content: [text(body)] } })
const header = (kind, o = {}) => c(`Page Templates/${kind}`, {
  ...o,
  t: { Overline: 'Gallery', Title: 'Spring exhibition', Subtitle: 'Opens in April', ...(o.t ?? {}) },
  s: { toolbar: [button('Publish')], content: [text('Twelve works from the permanent collection.')], ...(o.s ?? {}) },
})
const title = (name, value, extra = {}) => c(`Page Templates/${name}`, { t: { Title: value }, ...extra })

export const DESIGNS = [
  c('Field/TextField', { p: { fieldId: 'fullName' }, t: { Label: 'Full name', Value: 'Ada Lovelace' } }),
  c('Field/TextArea', { p: { fieldId: 'notes' }, t: { Label: 'Visit notes' } }),
  c('Field/Number', { p: { fieldId: 'weight' }, t: { Label: 'Weight in kilos' } }),
  c('Field/Integer', { p: { fieldId: 'guests' }, t: { Label: 'Number of guests' } }),
  c('Field/Checkbox', { p: { fieldId: 'newsletter' }, t: { Label: 'Send me the newsletter' } }),
  c('Field/Date', { p: { fieldId: 'visit' }, t: { Label: 'Visit date' } }),
  c('Field/Select', { p: { fieldId: 'country', options: 'Spain, France, Portugal' }, t: { Label: 'Country', Value: 'Pick a country' } }),
  c('Field/RadioGroup', { p: { fieldId: 'ticket', options: 'Adult, Child, Senior' }, t: { Label: 'Ticket type' }, expect: ['Adult', 'Child', 'Senior'] }),
  c('Field/PlainText', { p: { fieldId: 'reference' }, t: { Label: 'Booking reference', Value: 'BK-2041' }, drawnOnly: ['Value'] }),
  c('Field/PropertyRow', { p: { fieldId: 'artist' }, t: { Label: 'Artist', Value: 'Gustav Klimt' }, drawnOnly: ['Value'] }),
  c('Field/Slider', { p: { fieldId: 'volume' }, t: { Label: 'Audio guide volume' } }),
  c('Field/Stars', { p: { fieldId: 'rating' }, t: { Label: 'Your rating' } }),
  c('Field/BadgeChip', { p: { fieldId: 'member' }, t: { Label: 'Member' } }),
  c('Field/Image', { p: { fieldId: 'portrait' }, t: { Label: 'Portrait' } }),
  c('Field/Grid', { p: { fieldId: 'lines' }, t: { Label: 'Order lines' }, s: { columns: [column('product', 'Product'), column('quantity', 'Quantity')] } }),
  c('Field/CustomField', { t: { Label: 'Opening hours' }, s: { content: [text('From ten to six')] } }),
  c('Layout/Section', { t: { Title: 'Contact details' }, s: { content: [field('email', 'Email address')] } }),
  c('Layout/ZonesRow', { s: { content: [text('Left zone'), text('Right zone')] } }),
  c('Layout/Tabs', { s: { tabs: [tab('Overview', 'A short overview'), tab('History', 'Its history')] }, hidden: ['Its history'] }),
  c('Layout/Accordion', { s: { panels: [accordionPanel('Tickets', 'Prices and discounts'), accordionPanel('Access', 'Step-free entrance')] }, hidden: ['Step-free entrance'] }),
  c('Layout/Card', { t: { Title: 'Next tour' }, s: { content: [text('Saturday at noon')] } }),
  c('Layout/Separator', { wrapWith: true }),
  c('Layout/SplitView', { s: { master: [text('List of rooms')], detail: [text('Room nine')] } }),
  c('Layout/VerticalLayout', { s: { content: [text('First line'), text('Second line')] } }),
  c('Layout/HorizontalLayout', { s: { content: [text('Left side'), text('Right side')] } }),
  c('Layout/FormLayout', { s: { content: [field('first', 'First name'), field('last', 'Last name')] } }),
  c('Layout/FormRow', { inside: (me) => c('Layout/FormLayout', { s: { content: [me] } }), s: { content: [formItem(field('city', 'City')), formItem(field('zip', 'Postcode'))] } }),
  c('Layout/FormItem', { inside: (me) => c('Layout/FormLayout', { s: { content: [formRow(me)] } }), s: { content: [field('phone', 'Phone number')] } }),
  c('Layout/FormSection', { t: { Title: 'Billing' }, s: { toolbar: [button('Copy address')], content: [field('vat', 'Tax number')] } }),
  c('Layout/FormSubSection', { t: { Title: 'Delivery' }, s: { content: [field('street', 'Street')] } }),
  c('Layout/Tab', { inside: (me) => c('Layout/Tabs', { s: { tabs: [me] } }), t: { Label: 'Provenance' }, s: { content: [text('Bought in 1952')] } }),
  c('Layout/AccordionPanel', { inside: (me) => c('Layout/Accordion', { s: { panels: [me] } }), p: { active: true }, t: { Label: 'Conservation' }, s: { content: [text('Restored last year')] } }),
  c('Layout/ResponsiveGrid', { s: { content: [text('Cell one'), text('Cell two')] } }),
  c('Layout/Slotted', { p: { slot: 'header' }, s: { content: [text('Slotted words')] } }),
  c('Layout/BoardLayout', { s: { rows: [boardRow(boardItem('Sales board'), boardItem('Visits board'))] } }),
  c('Layout/BoardLayoutRow', { inside: (me) => c('Layout/BoardLayout', { s: { rows: [me] } }), s: { content: [boardItem('Morning shift'), boardItem('Evening shift')] } }),
  c('Layout/BoardLayoutItem', { inside: (me) => c('Layout/BoardLayout', { s: { rows: [boardRow(me)] } }), s: { content: [text('Cloakroom queue')] } }),
  c('Layout/CarouselLayout', { p: { dots: true }, s: { content: [text('First slide'), text('Second slide')] }, hidden: ['Second slide'] }),
  c('Layout/MasterDetailLayout', { s: { master: [text('Artists list')], detail: [text('Artist record')] } }),
  c('Layout/DashboardLayout', { s: { items: [panel('Visitors', 'Four hundred today'), panel('Revenue', 'Above target')] } }),
  c('Layout/DashboardPanel', { inside: (me) => c('Layout/DashboardLayout', { s: { items: [me] } }), t: { Title: 'Memberships', Subtitle: 'This month' }, s: { content: [text('Thirty new members')] } }),
  c('Layout/FoldoutLayout', { t: { Title: 'Exhibit file' }, s: { overview: [text('General notes')], panels: [foldout('Loans', 'Two works on loan')] } }),
  c('Layout/FoldoutPanel', { inside: (me) => c('Layout/FoldoutLayout', { s: { overview: [text('Summary side')], panels: [me] } }), p: { open: true }, t: { Title: 'Insurance', Subtitle: 'Policy data' }, s: { content: [text('Covered until June')], summary: [text('One policy')] }, hidden: ['One policy'] }),
  c('Layout/Container', { s: { content: [text('Inside a container')] } }),
  c('Layout/Div', { s: { children: [text('Inside a div')] } }),
  c('Layout/FullWidth', { s: { content: [text('Across the page')] } }),
  c('Layout/Scroller', { s: { content: [text('Scrolling words')] } }),
  c('Layout/Details', { p: { opened: true }, s: { summary: [text('Read the rules')], content: [text('No flash photography')] } }),
  c('Display/Text', { v: { size: 'm' }, t: { Text: 'Welcome to the gallery' } }),
  c('Display/BulletedList', { t: { Item1: 'Free entry on Sundays', Item2: 'Guided tours', Item3: 'Audio guide' } }),
  c('Display/Notice', { p: { actionId: 'save' }, t: { Text: 'The second floor is closed', Action: 'See the map' }, s: { content: [text('It reopens on Monday')] } }),
  c('Display/StatusList', { t: { Title1: 'Ticket office', Desc1: 'Two windows open', Status1: 'Open' } }),
  c('Display/EntityHeader', { t: { Title: 'The Kiss', Subtitle: 'Gustav Klimt', Badge: 'On display', MetricLabel: 'Visitors', MetricValue: '1,204', MetricCaption: 'this week' } }),
  c('Display/KPI', { t: { Label: 'Tickets sold', Value: '342' } }),
  c('Display/MetricCard', { t: { Title: 'Revenue', Value: '€12,400', Trend: 'Up 8% on last week' } }),
  c('Display/Scoreboard', { s: { metrics: [metric('Visitors', '420'), metric('Members', '37')] } }),
  c('Display/TaskProgress', { p: { actionId: 'save' }, t: { Label: 'Hanging the new room', Action: 'Continue hanging' } }),
  c('Display/Meter', { t: { Label: 'Storage used', Caption: 'Vault B' } }),
  c('Display/ProgressBar', { t: { Text: 'Uploading photographs' } }),
  c('Display/ProgressSteps', { t: { Step1: 'Reserve', Step2: 'Pay', Step3: 'Visit' } }),
  c('Display/Banner', { t: { Title: 'Holiday hours', Description: 'We close at five on Friday' } }),
  c('Display/CalloutCard', { p: { actionId: 'save' }, t: { Title: 'Become a member', Description: 'Unlimited visits all year', Cta: 'Join today' } }),
  c('Display/EmptyState', { p: { actionId: 'save' }, t: { Icon: '🔍', Title: 'No bookings yet', Description: 'Create the first one', Action: 'New booking' } }),
  c('Display/Skeleton', {}),
  c('Display/Timeline', { t: { Title1: 'Painting acquired', Time1: '12 March 1952' } }),
  c('Display/Kanban', { p: { columns: 'To do: Hang posters, Print labels; Done: Book the hall' }, expect: ['To do', 'Hang posters', 'Book the hall'] }),
  c('Display/Gantt', { p: { tasks: 'Install lights | 2027-01-04 | 2027-01-12; Paint walls | 2027-01-11 | 2027-01-20' }, expect: ['Install lights', 'Paint walls'] }),
  c('Display/PlanningBoard', { p: { resources: 'r1 | Room One; r2 | Room Two', blocks: 'r1 | 2027-01-04 | 2027-01-08 | School visit' }, expect: ['Room One', 'Room Two', 'School visit'] }),
  c('Display/MatrixGrid', { t: { RowHeader: 'Room' } }),
  c('Display/ActionPanel', { t: { Label: 'Quick actions' } }),
  c('Display/DropZone', { p: { actionId: 'save' }, t: { Title: 'Drop photographs here', Subtitle: 'JPEG or PNG' }, s: { content: [text('Up to ten files')] } }),
  c('Display/Map', { p: { position: '40.4138,-3.6921', zoom: '14' } }),
  c('Display/Calendar', { p: { events: 'Opening night | 2027-01-15' } }),
  c('Display/Stat', { t: { Label: 'Average visit', Value: '74 min', Delta: '+6 min' } }),
  c('Display/TrendChart', { t: { Title: 'Visitors per day' }, p: { values: 'Mon=12, Tue=18, Wed=9' } }),
  c('Display/Heatmap', { p: { cells: '2027-01-04=3, 2027-01-05=8' } }),
  c('Display/Funnel', { p: { stages: 'Website visits=120, Bookings=40' }, expect: ['Website visits', 'Bookings'] }),
  c('Display/OrgChart', { p: { root: 'Director: Curator, Registrar' }, expect: ['Director', 'Curator', 'Registrar'] }),
  c('Display/FeatureGrid', { p: { features: 'Free entry | On Sundays; Guided tours | Every hour' }, expect: ['Free entry', 'Every hour'] }),
  c('Display/Testimonials', { t: { Quote: 'A wonderful afternoon', Author: 'Grace Hopper' } }),
  c('Display/Faq', { t: { Question: 'Can I take photographs?', Answer: 'Yes, without flash' }, open: ['click', 'Can I take photographs?'] }),
  c('Display/CommentThread', { p: { comments: 'Grace Hopper | The frame is loose' }, expect: ['Grace Hopper', 'The frame is loose'] }),
  c('Display/FileList', { p: { files: 'loan-agreement.pdf | 1.2 MB' }, expect: ['loan-agreement.pdf', '1.2 MB'] }),
  c('Display/Checklist', { t: { Title: 'Opening tasks' } }),
  c('Display/ComparisonCard', { t: { Left: '310 visitors', Right: '420 visitors', Delta: '+35%' } }),
  c('Display/HeroSection', { t: { Title: 'Art for everyone', Subtitle: 'Open all week' }, s: { content: [button('Book a visit')] } }),
  c('Display/Avatar', { t: { Name: 'Ada Lovelace' } }),
  c('Display/AvatarGroup', { s: { avatars: [avatar('Ada Lovelace'), avatar('Alan Turing')] } }),
  c('Display/Badge', { t: { Text: 'New arrival' } }),
  c('Display/Icon', { p: { icon: 'Star' } }),
  c('Display/Image', { p: { src: '/images/artwork.svg', alt: 'A painting' }, expect: ['A painting'] }),
  c('Display/Markdown', { t: { Markdown: 'Read the **house rules**' }, expect: ['house rules'], drawnOnly: ['Markdown'] }),
  c('Display/Chart', { p: { data: 'Visitors: Monday=120, Tuesday=180, Friday=260' }, expect: ['Monday', 'Friday'] }),
  c('Display/Code', { p: { fileName: 'rooms.yaml', lineNumbers: true }, t: { Code: 'capacity: 55' }, expect: ['rooms.yaml', 'capacity'], drawnOnly: ['Code'] }),
  c('Display/Conversation', { p: { items: 'You | Where is the Klimt room | 10:02 | true; Guide | On the second floor | 10:03 | false', actionId: 'save', placeholder: 'Ask the guide' }, expect: ['Where is the Klimt room', 'On the second floor'] }),
  c('Display/Breadcrumbs', { t: { Current: 'Room nine' } }),
  c('Display/Anchor', { p: { url: 'https://example.com/', target: '_blank' }, t: { 'Link text': 'Visit the archive' } }),
  c('Display/Notification', { t: { Title: 'Saved', Text: 'Your booking is stored' } }),
  c('Display/NotFound', { p: { backRoute: 'display-text' }, t: { Title: 'Room not found', Message: 'It may have moved', Back: 'Back to the plan' } }),
  c('Display/OfferCard', { p: { actionId: 'save' }, t: { Tag: 'Popular', Title: 'Family pass', Subtitle: 'Two adults, two children', PriceLabel: '€32', Action: 'Buy pass' } }),
  c('Display/PricingTable', { p: { plans: 'Friend | 30 | year | Free entry, Newsletter' }, expect: ['Friend', 'Newsletter'] }),
  c('Display/Ledger', { p: { currency: 'EUR' }, t: { TotalLabel: 'Total due' } }),
  c('Display/ProcessMonitor', { p: { items: 'Ticket sales | running | 12 | 1 | 0' }, expect: ['Ticket sales'] }),
  c('Display/RecordMerge', { p: { mergeActionId: 'save' }, t: { Title: 'Two visitor records', MergeLabel: 'Merge them' } }),
  c('Display/ResourceGrid', { p: { items: 'Room 101 | Ground floor | Free' }, expect: ['Room 101', 'Ground floor'] }),
  c('Display/TaskQueue', { p: { groups: 'Today: Check loans | Two due' }, expect: ['Check loans', 'Two due'] }), c('Display/Bpmn', {}), c('Display/Workflow', {}), c('Display/FormEditor', {}),
  c('Display/MessageList', { p: { items: 'Grace Hopper | See you at noon' }, expect: ['Grace Hopper', 'See you at noon'] }), c('Display/MessageInput', { p: { actionId: 'save' } }), c('Display/Chat', {}),
  c('Display/AddOnPicker', { p: { actionId: 'save', currency: 'EUR' }, t: { TotalLabel: 'Extras total' } }),
  c('Display/PaymentPicker', { p: { actionId: 'save' }, t: { ContextLabel: 'Amount to pay', ContextValue: '€64', ConfirmLabel: 'Pay now' } }),
  c('Display/CookieConsent', { p: { learnMoreLink: 'https://example.com/cookies' }, t: { Message: 'We use cookies for tickets', Dismiss: 'Got it' } }),
  c('Display/VirtualList', {}),
  c('Display/Grid', { s: { content: [column('name', 'Visitor'), column('city', 'Home city')] } }),
  c('Crud/Listing', { p: { 'rowsSource.ref': 'kit-rows', searchable: true }, t: { Title: 'Artworks' }, s: { columns: [column('title', 'Work title'), column('artist', 'Painter')] }, expect: ['Las Meninas'], rows: true }),
  c('Crud/FilterBar', {}),
  c('Crud/GridColumn', { inside: (me) => c('Crud/Listing', { p: { 'rowsSource.ref': 'kit-rows' }, t: { Title: 'Works' }, s: { columns: [me] } }), p: { columnId: 'artist' }, t: { Label: 'Artist name' }, expect: ['Gustav Klimt'], rows: true }),
  c('Crud/GridGroupColumn', { inside: (me) => c('Crud/Listing', { p: { 'rowsSource.ref': 'kit-rows' }, t: { Title: 'Grouped works' }, s: { columns: [me] } }), t: { Label: 'About the work' }, s: { columns: [column('title', 'Name'), column('artist', 'Maker')] }, expect: ['The Kiss'], rows: true }),
  c('Actions/Button', { p: { actionId: 'save' }, t: { Label: 'Save visit' } }),
  c('Actions/Toolbar', { s: { content: [button('Approve'), button('Reject', 'remove')] } }),
  c('Actions/Fab', { p: { actionId: 'save', label: 'Add work' }, t: { Icon: 'vaadin:plus' }, drawnOnly: ['Icon'], expect: ['Add work'] }),
  c('Actions/ButtonGroup', { t: { Label: 'Export' }, s: { buttons: [button('As PDF'), button('As CSV')] }, open: ['click', 'Export'] }),
  c('Actions/MenuBar', {}),
  c('Actions/ContextMenu', { s: { wrapped: [text('Right-click this work')] } }),
  c('Page/Header', { t: { Title: 'New visitor', Subtitle: 'Front desk' }, s: { toolbar: [button('Register')] } }),
  c('Page/Wizard', { t: { Title: 'Join the club' } }),
  c('Shell/App', { t: { Title: 'Gallery desk', Menu1: 'Visitors', Menu2: 'Artworks', Menu3: 'Reports' }, top: true }),
  c('Shell/AppContextPicker', { t: { Label: 'Venue', Value: 'North wing' } }),
  title('Smart Search', 'Find a work'), title('To-do List', 'Today'), title('Calendar', 'Events'), title('Dashboard', 'Overview'),
  c('Page Templates/Welcome', { t: { Title: 'Hello', Subtitle: 'Good to see you' } }),
  c('Page Templates/Hero Search', { t: { Title: 'Search', Subtitle: 'Anything' } }),
  title('Collection Detail', 'Collections'), title('General Overview', 'Overview'), title('Item Overview', 'Item'), title('Foldout', 'Foldout'),
  title('Gantt Page', 'Plan'), title('Data Management', 'Data'), title('Guided Process Drawer', 'Guide'),
  header('ItemOverviewPage', { p: { 'photo.src': '/images/artwork.svg' }, s: { body: [c('Field/PropertyRow', { p: { fieldId: 'room' }, t: { Label: 'Room' } })], footer: [text('Updated yesterday')] } }),
  header('WelcomePage'),
  c('Page Templates/HeroSearchPage', { t: { Title: 'Search the collection', Subtitle: 'By title or painter' }, s: { content: [field('query', 'What are you looking for')] } }),
  header('DashboardLandingPage', { s: { kpi: [c('Display/KPI', { t: { Label: 'Open rooms', Value: '18' } })] } }),
  header('GeneralOverviewPage', { s: { info: [text('Curator: Grace Hopper')] } }),
  header('CollectionDetailPage', { s: { list: [text('Pick a loan')], noSelection: [text('Nothing selected yet')], content: [text('Loan agreement')] }, hidden: ['Loan agreement'] }),
  header('FoldoutPage', { s: { overview: [text('Key facts')], content: [foldout('Documents', 'Signed contracts')] } }),
  header('MultimediaContentPage'),
  header('MessagePage', { s: { footer: [text('Thank you for waiting')] } }),
  header('AdvancedCreateEditPage', { s: { detail: [text('Preview of the card')] } }),
  header('GuidedProcessPage', { s: { steps: [step('who', 'Visitor', 'Tell us who you are'), step('when', 'Date', 'Choose a day')], content: undefined }, hidden: ['Choose a day'] }),
  header('DataManagementPage', { s: { end: [docked('filters', 'Filters', 'Filters on the side')], bottom: [docked('totals', 'Totals', 'Forty records')] } }),
  c('Page Templates/GuidedProcessStep', { inside: (me) => header('GuidedProcessPage', { s: { steps: [me], content: undefined } }), top: true, p: { id: 'pay' }, t: { Title: 'Payment', Description: 'How to pay' }, s: { content: [text('Card or cash')] } }),
  c('Page Templates/DockedPanel', { inside: (me) => header('DataManagementPage', { s: { end: [me] } }), p: { id: 'help', open: true }, t: { Title: 'Help panel' }, s: { content: [text('Ask at the desk')] } }),
  c('Overlay/Drawer', { t: { Title: 'Visitor record', Subtitle: 'Read only' }, s: { content: [text('Joined in May')] } }),
  c('Overlay/Dialog', { t: { Title: 'Cancel booking' }, s: { content: [text('The seats go back on sale')], footer: [button('Keep it')] } }),
  c('Overlay/ConfirmDialog', { p: { confirmActionId: 'remove', canCancel: true }, t: { Header: 'Remove this work?', Confirm: 'Remove it' }, s: { content: [text('This cannot be undone')] } }),
  c('Overlay/Popover', { s: { wrapped: [text('More information')], content: [text('Opening times vary')] }, open: ['click', 'More information'] }),
  c('Overlay/Tooltip', { t: { Text: 'Shown on hover' }, s: { wrapped: [text('Hover over me')] }, open: ['hover', 'Hover over me'] }),
]

/** The same actions, drawn by a designer who never fills `actionId` (the label must still show). */
export const WITHOUT_ACTION = ['Actions/Button', 'Display/Notice', 'Display/EmptyState', 'Display/CalloutCard', 'Display/TaskProgress', 'Display/OfferCard']

export const slugOfDesign = (name) => name.replace(/^Mateu\//, '').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-')

export function componentDesigns(contract) {
  const entries = new Map(contract.components.map((e) => [e.name, e]))
  const toInstance = (d, typed) => {
    const entry = entries.get(d.name)
    if (!entry) throw new Error(`no contract entry ${d.name}`)
    const plan = planEntry(entry)
    const properties = {}
    for (const [layer, value] of Object.entries(d.t ?? {})) {
      const p = plan.properties.find((x) => !x.marker && x.layer === layer)
      // a layer that shares its param with a variant or prop has no property of its own
      if (!p) throw new Error(`${d.name}: no text layer ${layer}`)
      properties[p.name] = value
      if (!d.drawnOnly?.includes(layer)) typed.push(value)
    }
    for (const [k, v] of Object.entries(d.p ?? {})) {
      if (!plan.properties.some((x) => x.name === k) && !(k in (entry.variants ?? {}))) throw new Error(`${d.name}: no property ${k}`)
      properties[k] = v
    }
    typed.push(...(d.expect ?? []))
    const slots = {}
    for (const [k, v] of Object.entries(d.s ?? {})) {
      if (!v) continue
      if (!plan.slots.some((x) => x.name === k)) throw new Error(`${d.name}: no slot ${k}`)
      slots[k] = v.map((x) => toInstance(x, typed))
    }
    return { component: d.name, variants: d.v, properties, slots }
  }

  const design = (d, slug) => {
    const typed = []
    const root = d.inside ? d.inside({ ...d, inside: undefined }) : d
    const instances = [toInstance(root, typed)]
    if (d.wrapWith) instances.push(toInstance(text('After the line'), typed))
    const hidden = new Set([...(d.hidden ?? []), ...(root.hidden ?? [])])
    const entry = entries.get(d.name)
    return { slug, component: d.name, javaOnly: !entry.yaml, top: d.name === 'Mateu/Shell/App', open: d.open, rows: !!d.rows,
      typed: [...new Set(typed)].filter((x) => !hidden.has(x)), screen: { name: slug, description: d.name, instances } }
  }

  const designs = DESIGNS.map((d) => design(d, slugOfDesign(d.name)))
  for (const name of WITHOUT_ACTION) {
    const d = DESIGNS.find((x) => x.name === `Mateu/${name}`)
    const p = { ...d.p }
    delete p.actionId
    designs.push(design({ ...d, p }, `${slugOfDesign(d.name)}--no-action`))
  }
  // parts a designer can also drop straight on a page
  for (const name of ['Page Templates/DockedPanel', 'Page Templates/GuidedProcessStep']) {
    const d = DESIGNS.find((x) => x.name === `Mateu/${name}`)
    designs.push(design({ ...d, inside: undefined }, `${slugOfDesign(d.name)}--alone`))
  }
  const missing = contract.components.map((e) => e.name).filter((n) => !DESIGNS.some((d) => d.name === n))
  return { designs, missing }
}
