package io.mateu.uidl.annotations;

import io.mateu.uidl.fluent.AppLayout;
import io.mateu.uidl.fluent.AppVariant;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Makes a {@code @UI} class an APPLICATION: the shell (header, menu, navigation chrome) around the
 * screens its {@link Menu} fields reach, instead of a single page.
 *
 * <pre>{@code
 * @UI("")
 * @App(themeToggle = true)
 * public class BackOffice {
 *   @Menu Customers customers;
 *   @Menu Orders orders;
 * }
 * }</pre>
 *
 * <p>{@link #value()} picks the navigation chrome; {@link AppVariant#AUTO} (the default) chooses it
 * from the menu's shape (tabs, menu on top, hamburger or tiles). Everything else is opt-in.
 *
 * @see Menu
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
@Documented
public @interface App {
  /**
   * The navigation chrome. {@link AppVariant#AUTO} (the default): a deep menu shows tiles, more
   * than 7 top-level entries a hamburger menu, fewer a menu on top, and no menu entries at all
   * tabs.
   */
  AppVariant value() default AppVariant.AUTO;

  /**
   * The base path this app is served at (coherence-plan #5): {@code @App(route = "/shop")} declares
   * BOTH that the class is an app AND its route — the single annotation a newcomer reaches for,
   * equivalent to {@code @UI("/shop") @App}. Blank (the default) means the route is carried by a
   * separate {@code @UI} on the same class, exactly as before — so nothing that exists today
   * changes. When both are present and non-blank, {@code @App(route)} wins.
   */
  String route() default "";

  /**
   * How the content area is arranged: one slot (the default) or {@link AppLayout#SPLIT} panes.
   * Independent of the navigation chrome ({@link #value()}).
   */
  AppLayout layout() default AppLayout.SINGLE_SLOT;

  /** Shows a light/dark theme toggle in the app header. Ignored by the light-only Redwood shell. */
  boolean themeToggle() default false;

  /**
   * The colour scheme the app opens in until the user flips the theme toggle: {@link
   * io.mateu.uidl.fluent.ColorScheme#system} (the default) follows the device, {@code light} /
   * {@code dark} force one. The user's own choice (kept by the browser / device) always wins. The
   * served page applies it before its first paint, so there is no flash of the other scheme.
   * Ignored by renderers that are light only (Redwood, SLDS).
   */
  @Experimental("default colour scheme (since 3.0.21)")
  io.mateu.uidl.fluent.ColorScheme defaultColorScheme() default
      io.mateu.uidl.fluent.ColorScheme.system;

  /**
   * Show the always-present "command center" FAB (the Ask-Oracle pattern): a floating button that
   * opens a full-screen palette unifying navigation (the whole menu), global entity search (when
   * the app implements {@link io.mateu.uidl.interfaces.GlobalSearchSupplier}), recent screens and
   * the AI assistant. Opt-in; also toggled by ⌘K/Ctrl+K.
   */
  boolean commandCenter() default false;

  /**
   * Render the app without its navigation chrome (header, menu/tabs) — content fills the viewport
   * and the only way to move around is the command-center FAB. Implies {@link #commandCenter()}.
   */
  boolean chromeless() default false;

  /**
   * Keyboard ACCESS KEYS (back-office suites' "hold the key to see the keys"): holding Alt shows a
   * key next to every visible button and tab — the declared shortcut when there is one, otherwise a
   * letter of its label assigned automatically — and Alt+that letter activates it. Opt-in.
   */
  @Experimental("access keys (since 3.0)")
  boolean accessKeys() default false;

  /**
   * "Open on mobile": an app header action that shows the QR code a phone scans to add this UI to
   * the Mateu mobile app — {@code https://mateu.io/add?u=<base URL>&r=<current route>}, a universal
   * link that opens the app when it is installed. On a phone the dialog offers the link itself
   * instead. The QR carries no secret, only where the UI lives; credentials are entered at login.
   * Pair it with {@link MobileApp} for the name, icon and identity provider the app shows. Opt-in.
   */
  @Experimental("mobile app (since 3.0)")
  boolean mobileQr() default false;

  /**
   * The label of the shell's own "ask" FAB — the always-present button that opens the destination
   * search (the Ask-Oracle pattern). It is the button's accessible name, its tooltip and the title
   * of the palette it opens. Blank (the default) keeps the renderer's own brand: on Redwood, "Ask
   * Oracle". Set it to put the app's brand there instead, e.g. {@code askLabel = "Ask RIU"}.
   */
  String askLabel() default "";

  /**
   * The icon of the shell's own "ask" FAB, for an app that does not want the renderer's brand on
   * it. Blank (the default) keeps the renderer's glyph: on Redwood, the Oracle "O" that Fusion's
   * Ask Oracle carries. Otherwise one of:
   *
   * <ul>
   *   <li>an initial — one or two characters, e.g. {@code "R"} — drawn as a letter on the FAB;
   *   <li>an image — a path relative to the app (like {@link Logo}, e.g. {@code "/images/riu.svg"})
   *       or an absolute/data url;
   *   <li>an icon — a Redwood icon-font class ({@code "oj-ux-ico-…"}) or a Mateu icon name ({@code
   *       "vaadin:…"}).
   * </ul>
   */
  String askIcon() default "";

  /**
   * The app's brand accent — a CSS colour, e.g. {@code "#D2232A"}. It is NOT the theme's primary
   * colour: primary means "you can click this", the accent only says whose app this is. The Vaadin
   * shell uses it for the console name in the section band (light theme only — in dark it stays
   * body text, where a brand red loses contrast), the welcome hero's background and the Section
   * dash, the short rule under every section title — which is where a custom Redwood theme puts its
   * accent colour. It draws no colour strip: Redwood removes its strip as soon as an app brings its
   * own brand. Blank (the default): no accent (the dash takes the primary colour). Exposed to the
   * page as the {@code --mateu-accent} custom property, which an app's own CSS can also set.
   */
  String accentColor() default "";

  /**
   * Extra capability tokens this app REQUIRES from whatever renderer/shell hosts it, on top of the
   * ones derived automatically from the app's metadata. A host embedding the app checks it provides
   * all of them and reports what is missing instead of rendering a broken screen — compatibility by
   * capability, not by version. Use the {@link io.mateu.uidl.Capabilities} vocabulary (or a token a
   * custom renderer understands) for anything the automatic derivation cannot see.
   */
  String[] requires() default {};

  /**
   * The way back up from this app (decision D3): {@link BackLink#BREADCRUMBS} (the default) keeps
   * the automatic trail; {@link BackLink#PARENT} draws a single "← Parent" link — labelled with the
   * title of the nearest route above this one ({@code /customers} for a record master at {@code
   * /customers/7}) — and drops the trail on the pages inside it.
   */
  BackLink backLink() default BackLink.BREADCRUMBS;

  /**
   * LIVE UPDATES: every browser running the app keeps one event stream open (shared by its tabs)
   * through which the server pushes header-value changes to every session — {@code
   * LiveHeaderValues.publish("businessDate", "13 Oct")} after the nightly close. Opt-in: without it
   * a header value only changes through {@code UICommand.updateHeaderValue} in the browser that ran
   * the action.
   */
  @Experimental("live header values (since 3.0, E2 patterns)")
  boolean liveUpdates() default false;

  /**
   * RECORD PRESENCE: on a record page (a CRUD record, an {@code EditableView}, a YAML record page)
   * each user sees who else has the same record open — and who is EDITING it (their page holds
   * unsaved changes), with a warning — so two people do not overwrite each other ({@code @Version}
   * still refuses the second save; this warns before). Only signed-in callers take part: the name
   * shown is the one the host framework authenticated. The changes travel on the app event stream
   * (one per browser, like {@link #liveUpdates()}). In memory per process unless the app registers
   * a {@link io.mateu.uidl.interfaces.PresenceStore}. Opt-in.
   */
  @Experimental("record presence (3.0)")
  boolean presence() default false;

  /**
   * WEBMCP: while the app is open in a browser that implements WebMCP ({@code
   * document.modelContext}), the page offers the browser's AI agent tools to read the screen, fill
   * in its fields, press its actions and navigate the menu — as the user, through the same rules a
   * click goes through (the action arrives with origin {@code agent}; the "An AI agent is operating
   * this screen" notice and Stop are shown). Nothing reaches other origins. Opt-in; the browser API
   * is still an origin trial, so this follows it.
   */
  @Experimental("WebMCP (3.0)")
  boolean webMcp() default false;

  /**
   * OS-LEVEL NOTIFICATIONS: while the app is not in front, a new unread inbox entry and a
   * background task that finished are also shown as notifications of the operating system (the Web
   * Notifications API in a browser, a local notification on a phone, a system notification from the
   * IDE). Opt-in, and the renderer asks the user's permission only when the user asks for it (a
   * "Notify me on this device" control in the bell / task center) — never on load.
   */
  @Experimental("progress and notifications (3.0)")
  boolean osNotifications() default false;

  /**
   * The notification bell without a {@link io.mateu.uidl.interfaces.NotificationsSupplier}: the
   * inbox lists what the {@link io.mateu.uidl.interfaces.InboxStore} keeps for the caller — every
   * {@code Message} sent with persistence {@code inbox} to a signed-in user. An app that implements
   * {@code NotificationsSupplier} has the bell anyway (the store's entries are merged into its
   * list).
   */
  @Experimental("progress and notifications (3.0)")
  boolean inbox() default false;

  /**
   * IDLE-SESSION WARNING: after this many minutes without any activity (keyboard, pointer, scroll —
   * in ANY tab of the app) a modal warns that the session is about to end and counts down {@link
   * #idleWarningSeconds()}; "Stay signed in" runs the app-level {@code _keep-alive} action (hook it
   * with {@link io.mateu.uidl.interfaces.KeepAliveHandler}), "Sign out" — or the countdown reaching
   * zero — goes to {@link #idleSignOutUrl()}. 0 (the default): off.
   */
  @Experimental("idle-session warning (since 3.0, E2 patterns)")
  int idleTimeoutMinutes() default 0;

  /** How long the idle warning counts down before signing out. Default 60 seconds. */
  @Experimental("idle-session warning (since 3.0, E2 patterns)")
  int idleWarningSeconds() default 60;

  /**
   * Where "Sign out" goes — a full page load, typically the app's logout endpoint (Mateu does no
   * authentication). Blank: the app's logout url when it has one, else the app's root.
   */
  @Experimental("idle-session warning (since 3.0, E2 patterns)")
  String idleSignOutUrl() default "";

  /**
   * The page width of every page of this app that declares none ({@code @PageWidth} / {@code
   * PageWidthSupplier}): applied between a page's own declaration and the renderer's inference —
   * declared page &gt; app default &gt; inferred. {@link PageWidthStyle#AUTO} (the default) keeps
   * the inference. {@code FULL_WIDTH} keeps a back office's record pages as wide as its listings
   * (the form drops the 900px reading column). Since 3.0.22.
   */
  @Experimental("app-wide page width (3.0.22)")
  PageWidthStyle pageWidth() default PageWidthStyle.AUTO;

  /**
   * How dense every screen of the app is: {@link Density#COMPACT} condenses forms, listings and the
   * shell's chrome like {@code @Compact} does for one page. {@link Density#DEFAULT} (the default)
   * changes nothing. Since 3.0.23.
   */
  @Experimental("app-wide density (3.0.23)")
  Density density() default Density.DEFAULT;

  /**
   * A "Compact view" switch in the app header (next to the theme toggle) with which each user
   * chooses the density; the choice is kept by the browser / device and wins over {@link
   * #density()}. Off by default: the app's density applies to everybody. Since 3.0.23.
   */
  @Experimental("app-wide density (3.0.23)")
  boolean densityToggle() default false;
}
