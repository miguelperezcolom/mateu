// Declarative archetypes: a class declaring component fields, composed by Mateu.
//
//   class Ops extends Dashboard { revenue = new MetricCard({...}); @panel("Notes") notes = new Text({...}) }
import { Component, DashboardPanel, HeroSection, ResponsiveGrid, Scoreboard, VerticalLayout } from "./components.js";
import { humanize } from "../core/naming.js";
import { viewFields } from "../core/reflection.js";
import { classMarker } from "./meta.js";

interface PanelMarker {
  title?: string;
  subtitle?: string;
  colSpan?: number;
  rowSpan?: number;
  icon?: string;
  open?: boolean;
}

function componentFields(instance: object): [string, Record<string, unknown>, Component][] {
  const out: [string, Record<string, unknown>, Component][] = [];
  for (const f of viewFields(instance.constructor)) {
    const value = (instance as Record<string, unknown>)[f.name];
    if (value instanceof Component) out.push([f.name, f.markers, value]);
  }
  return out;
}

function panelTitle(name: string, markers: Record<string, unknown>, panel: PanelMarker): string {
  return panel.title || (markers["label"] as string) || humanize(name);
}

/** A dashboard landing page: MetricCard fields form a KPI band, @panel fields titled tiles. */
export abstract class Dashboard {
  static readonly mateuPageType = "dashboard";

  style(): string | null {
    return null;
  }
  columns(): number {
    return 0;
  }
  reorderable(): boolean {
    return false;
  }

  component(): Component {
    const items: Component[] = [];
    let pending: Component[] = [];
    const flush = () => {
      if (pending.length) items.push(new Scoreboard({ metrics: pending }));
      pending = [];
    };
    for (const [name, markers, value] of componentFields(this)) {
      if (value.wireType === "MetricCard") {
        pending.push(value);
        continue;
      }
      flush();
      const panel = markers["panel"] as PanelMarker | undefined;
      if (panel) {
        items.push(
          new DashboardPanel({ id: name, title: panelTitle(name, markers, panel), subtitle: panel.subtitle || undefined, colSpan: panel.colSpan ?? 1, rowSpan: panel.rowSpan ?? 1, content: value }),
        );
      } else items.push(value);
    }
    flush();
    const columns = this.columns();
    return new ResponsiveGrid({
      columns: columns > 0 ? Array.from({ length: columns }, () => "minmax(0, 1fr)") : undefined,
      content: items,
      reorderable: this.reorderable() || undefined,
      style: "align-items: stretch;",
    });
  }
}

/** A welcome landing page: Button fields are the hero's CTAs, @panel fields highlight tiles. */
export abstract class Welcome {
  static readonly mateuPageType = "landing";

  style(): string | null {
    return null;
  }
  heroTitle(): string | undefined {
    return classMarker<string>(this.constructor, "title");
  }
  heroSubtitle(): string | undefined {
    return undefined;
  }
  heroImage(): string | undefined {
    return undefined;
  }

  component(): Component {
    const ctas: Component[] = [];
    const tiles: Component[] = [];
    for (const [name, markers, value] of componentFields(this)) {
      const panel = markers["panel"] as PanelMarker | undefined;
      if (value.wireType === "Button") ctas.push(value);
      else if (panel) tiles.push(new DashboardPanel({ id: name, title: panelTitle(name, markers, panel), subtitle: panel.subtitle || undefined, colSpan: panel.colSpan ?? 1, rowSpan: panel.rowSpan ?? 1, content: value }));
      else tiles.push(value);
    }
    const hero = new HeroSection({ title: this.heroTitle(), subtitle: this.heroSubtitle(), image: this.heroImage(), centered: true, children: ctas });
    return new VerticalLayout({ children: tiles.length ? [hero, new ResponsiveGrid({ content: tiles, style: "align-items: stretch;" })] : [hero] });
  }
}
