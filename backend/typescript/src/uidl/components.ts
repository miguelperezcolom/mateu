// Fluent components: a tree a view composes in code (ComponentTreeSupplier, archetype panels,
// action results). Each component carries its WIRE type and its members under the wire's names,
// so most of them map one to one; the mapper special-cases the few whose wire shape differs.
import { COMPONENT } from "../core/reflection.js";

export interface ComponentProps {
  id?: string;
  style?: string;
  cssClasses?: string;
  slot?: string;
  children?: Component[];
  [member: string]: unknown;
}

export abstract class Component {
  declare readonly [COMPONENT]: true;
  abstract readonly wireType: string;
  declare id?: string;
  declare style?: string;
  declare cssClasses?: string;
  declare slot?: string;
  declare children?: Component[];

  constructor(props: ComponentProps = {}) {
    Object.defineProperty(this, COMPONENT, { value: true, enumerable: false });
    Object.assign(this, props);
  }
}

type Ctor<P> = new (props?: P) => Component & P;

/** Declares a fluent component class for a wire type. */
export function fluent<P extends ComponentProps>(wireType: string): Ctor<P> {
  const cls = class extends Component {
    declare readonly wireType: string;
    constructor(props?: P) {
      super(props);
      Object.defineProperty(this, "wireType", { value: wireType, enumerable: false });
    }
  };
  Object.defineProperty(cls, "name", { value: wireType });
  return cls as unknown as Ctor<P>;
}

export interface TextProps extends ComponentProps {
  text?: string;
  container?: string;
  size?: string;
  noMargins?: boolean;
}
export const Text = fluent<TextProps>("Text");

export interface ButtonProps extends ComponentProps {
  label?: string;
  actionId?: string;
  icon?: string;
  color?: string;
  buttonStyle?: string;
  size?: string;
  disabled?: boolean;
  parameters?: Record<string, unknown>;
  shortcut?: string;
  route?: string;
  split?: boolean;
}
export const Button = fluent<ButtonProps>("Button");

export const VerticalLayout = fluent<ComponentProps & { spacing?: boolean; padding?: boolean; horizontalAlignment?: string; justification?: string }>("VerticalLayout");
export const HorizontalLayout = fluent<ComponentProps & { spacing?: boolean; padding?: boolean; verticalAlignment?: string; justification?: string; wrap?: boolean }>("HorizontalLayout");
export const Div = fluent<ComponentProps>("Div");
export const Card = fluent<ComponentProps & { title?: string; subtitle?: string; content?: Component; header?: Component; footer?: Component; media?: Component; variants?: string[] }>("Card");
export const Badge = fluent<ComponentProps & { text?: string; color?: string; pill?: boolean }>("Badge");
export const Anchor = fluent<ComponentProps & { text?: string; url?: string; target?: string }>("Anchor");
export const Image = fluent<ComponentProps & { src?: string; alt?: string }>("Image");
export const Icon = fluent<ComponentProps & { icon?: string }>("Icon");
export const Separator = fluent<ComponentProps>("Separator");

export const MetricTrend = { up: "up", down: "down", flat: "flat" } as const;
export interface MetricCardProps extends ComponentProps {
  title?: string;
  value?: string;
  unit?: string;
  trend?: string;
  trendLabel?: string;
  description?: string;
  icon?: string;
  actionId?: string;
  timeframe?: string;
}
export const MetricCard = fluent<MetricCardProps>("MetricCard");
export const Scoreboard = fluent<ComponentProps & { cards?: Component[] }>("Scoreboard");
export const HeroSection = fluent<ComponentProps & { title?: string; subtitle?: string; image?: string; centered?: boolean; tone?: string; overline?: string }>("HeroSection");
export const EmptyState = fluent<ComponentProps & { icon?: string; title?: string; description?: string; actionId?: string; actionLabel?: string }>("EmptyState");
export const Notice = fluent<ComponentProps & { text?: string; theme?: string; icon?: string; slim?: boolean; fullWidth?: boolean; actionLabel?: string; actionId?: string; content?: Component[] }>("Notice");
export const BulletedList = fluent<ComponentProps & { items?: string[] }>("BulletedList");
export interface StatusItem {
  id?: string;
  icon?: string;
  title?: string;
  description?: string;
  status?: string;
  statusColor?: string;
  actionLabel?: string;
  actionId?: string;
}
export const StatusList = fluent<ComponentProps & { items?: StatusItem[] }>("StatusList");

export interface FormFieldProps extends ComponentProps {
  fieldId: string;
  label?: string;
  dataType?: string;
  stereotype?: string;
  required?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  description?: string;
  autofocus?: boolean;
  step?: number;
  sliderMin?: number;
  sliderMax?: number;
  options?: { value: unknown; label: string }[];
  colspan?: number;
  initialValue?: unknown;
}
/** A form field placed by hand in a component tree (bound to the view's state by its id). */
export const FormField = fluent<FormFieldProps>("FormField");

export interface DrawerProps extends ComponentProps {
  headerTitle?: string;
  subtitle?: string;
  content?: Component;
  header?: Component;
  footer?: Component;
  position?: "start" | "end" | "bottom";
  width?: string;
  size?: "s" | "m" | "l" | "xl";
  maximizable?: boolean;
  collapsible?: boolean;
  modeless?: boolean;
  noPadding?: boolean;
  initialData?: Record<string, unknown>;
}
/** A panel sliding in from a viewport edge over the page (returned from an action). */
export const Drawer = fluent<DrawerProps>("Drawer");

export interface DialogProps extends ComponentProps {
  headerTitle?: string;
  content?: Component;
  header?: Component;
  footer?: Component;
  width?: string;
  height?: string;
  top?: string;
  left?: string;
  draggable?: boolean;
  resizable?: boolean;
  modeless?: boolean;
  noPadding?: boolean;
  closeButtonOnHeader?: boolean;
}
/** A modal (or modeless) dialog over the page (returned from an action). */
export const Dialog = fluent<DialogProps>("Dialog");

export const Avatar = fluent<ComponentProps & { name?: string; abbreviation?: string; image?: string }>("Avatar");

export const DashboardPanel = fluent<ComponentProps & { title?: string; subtitle?: string; colSpan?: number; rowSpan?: number; content?: Component }>("DashboardPanel");
/** A responsive CSS grid: `columns` are its tracks (e.g. ["1fr", "15rem"]), `content` its items. */
export const ResponsiveGrid = fluent<ComponentProps & { columns?: string[]; content?: Component[]; gap?: string; stackBelow?: string; reorderable?: boolean }>("ResponsiveGrid");
