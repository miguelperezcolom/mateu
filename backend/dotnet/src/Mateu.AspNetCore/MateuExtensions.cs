using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Core.Mcp;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Mateu.AspNetCore;

public static partial class MateuExtensions
{
    /// <summary>Mateu's JSON contract: camelCase, case-insensitive, keep nulls, and raw UTF-8 —
    /// no \uXXXX escaping of non-ASCII/HTML characters — to match the Java (Jackson) output
    /// byte for byte.</summary>
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>Registers Mateu with the default options: the views of <paramref name="assemblies"/>
    /// (all loaded assemblies when none), the identity taken from <c>HttpContext.User</c>'s claims.</summary>
    public static IServiceCollection AddMateu(this IServiceCollection services, params Assembly[] assemblies) =>
        services.AddMateu(_ => { }, assemblies);

    /// <summary>Registers Mateu. <paramref name="configure"/> sets the identity mapping, the secrets
    /// provider of proxied REST sources and the error detail policy (<see cref="MateuOptions"/>).</summary>
    public static IServiceCollection AddMateu(
        this IServiceCollection services, Action<MateuOptions> configure, params Assembly[] assemblies)
    {
        var options = new MateuOptions();
        configure(options);
        // an explicit Dev = false wins over MATEU_DEV=true (it used to be read as "not set", so the
        // dev endpoints were mapped and advertised anyway); unset follows the environment
        if (options.Dev is false) DevSpecs.Enable(false);
        else if (options.Dev ?? DevSpecs.Enabled) DevSpecs.Enable(true);
        services.AddSingleton(options);
        services.AddHttpContextAccessor();
        // a task survives its stream for the reattach grace period (process-wide, like the registry)
        if (options.ProgressReattachGraceSeconds is { } graceSeconds)
            ProgressTasks.Grace = TimeSpan.FromSeconds(Math.Max(0, graceSeconds));
        var registry0 = new MateuRegistry(assemblies);
        services.AddSingleton(registry0);
        // Version skew (X-Mateu-Build / X-Mateu-Renderer): a startup filter puts the middleware at
        // the very START of the pipeline, so every Mateu response — 403s, 404s, an error page —
        // carries the build header, and its response-start callback runs after the host's CORS one.
        services.AddSingleton(new VersionSkew(options.BuildId, registry0));
        services.AddTransient<IStartupFilter, VersionSkewStartupFilter>();
        // Real User Monitoring (design/rum.md): the X-Mateu-Rum header (stamped by the version-skew
        // middleware) and POST …/mateu/v3/client-metrics, one per host; off by default.
        services.AddSingleton(sp =>
        {
            var configuration = sp.GetService<Microsoft.Extensions.Configuration.IConfiguration>();
            var rum = options.Rum ?? new RumOptions();
            return new Mateu.Core.Observability.ClientMetrics(Mateu.Core.Observability.RumSettings.Resolve(
                rum.Enabled, rum.SampleRate, rum.TracePropagation, rum.Spans, rum.MaxMeasurementsPerMinute,
                rum.MaxSeries, configuration is null ? null : key => configuration[key]));
        });
        // The browser security headers (SecurityHeaders; Java: mateu.security-headers.*) on every response.
        services.AddTransient<IStartupFilter>(_ => new SecurityHeadersStartupFilter(
            Mateu.Core.SecurityHeaders.Build(Mateu.Core.SecurityHeaders.Config(options.SecurityHeaders))));
        // Live UI push (phase C): ONE in-memory session registry per host, shared by every mount.
        var agentSessions = options.McpPushEffective
            ? new Mateu.Core.AgentPush.AgentSessions(options.PushRatePerMinute, options.PushMaxSessions,
                options.PushMaxSessionsPerOwner)
            {
                MaxAnonymousSessionsPerAddress = options.PushMaxAnonymousSessionsPerAddress,
                AnswerTimeoutMs = options.PushAnswerTimeoutMs,
            }
            : null;
        // ITranslator is optional — register an Mateu.Uidl.ITranslator to enable i18n.
        services.AddSingleton(sp =>
        {
            MateuLogging.UseLoggerFactory(sp.GetService<ILoggerFactory>());
            // The app's pinned UI language (MateuOptions.Locale / MATEU_LOCALE; Java: mateu.locale):
            // resolved once — an invalid value is ignored with one warning.
            var pinnedLocale = PinnedLocale.Resolve(options.Locale, out var localeRejected);
            if (localeRejected is not null)
                sp.GetService<ILoggerFactory>()?.CreateLogger("Mateu").LogWarning("{Message}", localeRejected);
            var accessor = sp.GetRequiredService<IHttpContextAccessor>();
            var secretsProvider = sp.GetService<ISecretsProvider>();
            Func<string, string?>? secrets = options.Secrets
                ?? (secretsProvider is null ? null : secretsProvider.Secret);
            var registry = sp.GetRequiredService<MateuRegistry>();
            // Component adapters registered as services join the ones found by assembly scan.
            foreach (var adapter in sp.GetServices<IComponentAdapter>()) registry.RegisterAdapter(adapter);
            // remote push: the app's sender, else Mateu's Expo sender when switched on, else off
            var pushSender = sp.GetService<IPushSender>()
                ?? (options.ExpoPushEffective
                    ? new Mateu.Core.Push.ExpoPushSender(ExpoHttp, options.ExpoPushUrl,
                        options.ExpoPushAccessToken ?? System.Environment.GetEnvironmentVariable("MATEU_PUSH_EXPO_ACCESS_TOKEN"))
                    : null);
            if (!string.IsNullOrWhiteSpace(options.StepUpSecret)) StepUpTokens.Secret = options.StepUpSecret;
            var handler = new SyncHandler(
                registry,
                sp.GetService<ITranslator>(),
                // Read per call: the handler is a singleton, the identity is the current request's.
                identity: () => accessor.HttpContext is { } ctx ? options.Identity(ctx) : null,
                secrets: secrets,
                http: options.HttpClient,
                restSources: options.Environment is { } environment
                    ? new RestSourceRegistry(registry, environment: environment)
                    : null,
                // The request's locale (the pinned MateuOptions.Locale, else the first Accept-Language
                // tag): the UI language when the app's ITranslator names none, and what ${i18n.…}
                // expressions resolve for.
                locale: () => PinnedLocale.Of(pinnedLocale,
                    accessor.HttpContext?.Request.Headers.AcceptLanguage.ToString()))
            {
                MockSources = options.MockSources,
                // the sidecar's authoring tools call __validate__ over the sync endpoint of an
                // MCP-enabled app; otherwise it answers only MCP tool calls and dev mode
                AuthoringOpen = options.Mcp ?? MateuOptions.McpEnabledByEnvironment(),
                AgentPush = agentSessions,
                Principal = () => accessor.HttpContext is { } ctx ? PrincipalName(ctx) : null,
                ClientAddress = () => accessor.HttpContext?.Connection.RemoteIpAddress?.ToString(),
                // Listing exports: Mateu ships no Excel / PDF engine — every IListingExporter the app
                // registers as a service writes its format (Java: the ListingExporter beans); CSV
                // falls back to the built-in writer.
                Exporters = new Mateu.Core.Export.MateuExporters(sp.GetServices<IListingExporter>()),
                // Uploads: Mateu ships no storage — every IFileStorage the app registers as a service
                // receives the files of [FileUpload] fields (none → the data-URI fallback).
                Uploads = UploadsOf(sp, options, accessor),
                // Multilingual fields: Mateu ships no translation service — an ITextTranslator the
                // app registers translates them; ILanguagesSupplier / Languages name their languages.
                Multilingual = new Mateu.Core.MultilingualSupport(sp.GetServices<ITextTranslator>(),
                    sp.GetServices<ILanguagesSupplier>(), options.Languages),
                // Server-side micro frontend resolution (Resolve.Server, content slots): every
                // collaborator is the app's service when it registers one, Mateu's own otherwise.
                RequestHeader = name => accessor.HttpContext is { } ctx
                                        && ctx.Request.Headers.TryGetValue(name, out var value)
                    ? value.ToString()
                    : null,
                RequestQuery = () => accessor.HttpContext is { } ctx
                    ? ctx.Request.Query.ToDictionary(q => q.Key, q => q.Value.FirstOrDefault() ?? "")
                    : new Dictionary<string, string>(),
                RequestTraceIdentifier = () => accessor.HttpContext?.TraceIdentifier,
                RequestSelfBaseUrl = () => accessor.HttpContext is { } ctx ? LocalOrigin(ctx) : null,
                SelfBaseUrl = options.SelfBaseUrl,
                MicroFrontendResolver = MicroFrontendResolverOf(sp, options),
                ContentSlotsDescriptorEnabled = options.ContentSlotsDescriptorEnabled,
                // the inbox messages of the answers: the app's IInboxStore, else Mateu's in-memory one
                InboxStore = sp.GetService<IInboxStore>() ?? DefaultInboxStore,
                PushSender = pushSender,
                PushTokenStore = sp.GetService<IPushTokenStore>(),
                PresenceStore = sp.GetService<IPresenceStore>() ?? Presence.DefaultStore,
                // saved listing views: the app's ISavedViewStore, else Mateu's in-memory one
                SavedViewStore = sp.GetService<ISavedViewStore>() ?? SavedViewsDefault(),
                SavedViewsServerStorage = !string.Equals(options.SavedViewsStorage, "browser", StringComparison.OrdinalIgnoreCase),
                // step-up ([StepUp]): the app's providers, then Mateu's TOTP over its ITotpSecrets
                StepUpProviders = StepUpProvidersOf(sp),
                // the header's user menu: only for a caller the access checks know by name; the
                // app's IUserProfileSupplier services first, else HttpContext.User's claims
                SignedInUser = () => accessor.HttpContext is { } ctx
                    ? UserProfiles.Dto(ctx.User, options.Identity(ctx)?.Name,
                        ctx.RequestServices?.GetServices<IUserProfileSupplier>() ?? sp.GetServices<IUserProfileSupplier>())
                    : null,
            };
            // PushNotifications.Send reaches this handler's sender (process lifetime)
            if (pushSender is not null) PushNotifications.Subscribe(handler.DeliverPush);
            return handler;
        });
        return services;
    }

    /// <summary>The app's IStepUpProvider services, then — when it registers an ITotpSecrets and no
    /// totp provider of its own — Mateu's TOTP provider.</summary>
    private static IReadOnlyList<IStepUpProvider> StepUpProvidersOf(IServiceProvider sp)
    {
        var providers = sp.GetServices<IStepUpProvider>().ToList();
        if (providers.All(p => p.Method != TotpStepUpProvider.MethodName) && sp.GetService<ITotpSecrets>() is { } secrets)
            providers.Add(new TotpStepUpProvider(secrets));
        return providers;
    }

    /// <summary>The client Mateu's Expo sender posts with.</summary>
    private static readonly HttpClient ExpoHttp = new() { Timeout = TimeSpan.FromSeconds(30) };

    /// <summary>Mateu's in-memory inbox store, one per process (shared by every mount).</summary>
    private static readonly InMemoryInboxStore DefaultInboxStore = new();

    private static int savedViewsWarned;

    /// <summary>Mateu's in-memory saved views store, warning once that it is lost on restart.</summary>
    private static ISavedViewStore SavedViewsDefault()
    {
        if (Interlocked.Exchange(ref savedViewsWarned, 1) == 0)
            Console.Error.WriteLine("warn: Mateu: saved listing views are kept in memory and are lost on restart —"
                + " register an ISavedViewStore service to keep them, or set MateuOptions.SavedViewsStorage = \"browser\"");
        return SavedViews.DefaultStore;
    }

    /// <summary>The client the server-side micro frontend resolution calls remotes with (each call
    /// has its own deadline; this is only the outer bound).</summary>
    private static readonly HttpClient MicroFrontendHttp = new() { Timeout = TimeSpan.FromSeconds(30) };

    /// <summary>The remotes the settings declare (<c>mateu.remotes=a,b</c> + <c>mateu.remotes.&lt;id&gt;.*</c>
    /// in the app's configuration, else their environment twins <c>MATEU_REMOTES</c>,
    /// <c>MATEU_REMOTES_&lt;ID&gt;_BASE_URL</c>…), then <see cref="MateuOptions.Remotes"/>, which wins
    /// on the same id (Java: DefaultRemoteRegistry over MateuSettings).</summary>
    internal static IEnumerable<RemoteDescriptor> ConfiguredRemotes(IServiceProvider sp, MateuOptions options)
    {
        var configuration = sp.GetService<Microsoft.Extensions.Configuration.IConfiguration>();
        string? Setting(string key)
        {
            var value = configuration?[key] ?? configuration?[key.Replace('.', ':')]
                        ?? Environment.GetEnvironmentVariable(Mateu.Core.MicroFrontends.DefaultRemoteRegistry.EnvNameOf(key));
            return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        }
        return Mateu.Core.MicroFrontends.DefaultRemoteRegistry.FromSettings(Setting).Concat(options.Remotes);
    }

    private static Mateu.Core.MicroFrontends.MicroFrontendServerResolver MicroFrontendResolverOf(
        IServiceProvider sp, MateuOptions options) => new(
        sp.GetService<IRemoteRegistry>()
            ?? new Mateu.Core.MicroFrontends.DefaultRemoteRegistry(sp.GetServices<IRemoteCatalogSupplier>(),
                ConfiguredRemotes(sp, options)),
        MicroFrontendHttp,
        sp.GetService<IFragmentCacheStore>() ?? new Mateu.Core.MicroFrontends.InMemoryFragmentCacheStore(),
        new Mateu.Core.MicroFrontends.RemoteIdentityStrategies(sp.GetServices<IRemoteIdentityStrategy>()),
        sp.GetService<ICorrelationIdProvider>() ?? new Mateu.Core.MicroFrontends.DefaultCorrelationIdProvider(),
        sp.GetServices<IMicroFrontendResolutionListener>().ToList(),
        Mateu.Core.MicroFrontends.MicroFrontendSettings.Of(options.DefaultTimeoutMs, options.MaxBudgetMs,
            options.ContentRemoteId, options.ContentRoute, options.SelfBaseUrl));

    /// <summary>The origin of the local socket the request arrived on — never a request header.</summary>
    private static string? LocalOrigin(HttpContext ctx) =>
        LocalOrigin(ctx.Connection.LocalIpAddress, ctx.Connection.LocalPort, ctx.Request.IsHttps);

    /// <summary>The origin of a local socket (pure; unit-tested): an IPv6 host is bracketed, an
    /// IPv4-mapped one is written as IPv4; no address or port, no origin.</summary>
    internal static string? LocalOrigin(System.Net.IPAddress? address, int port, bool https)
    {
        if (address is null || port <= 0) return null;
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        var host = address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6
            ? "[" + address + "]"
            : address.ToString();
        return (https ? "https" : "http") + "://" + host + ":" + port;
    }

    /// <summary>Maps the Mateu endpoints at <paramref name="baseUrl"/> (the mount; "" = the root).
    /// With <paramref name="ui"/> — the <c>static/</c> folder of the <c>io.mateu:mateu-vaadin</c> (or
    /// <c>mateu-vaadin-aura</c>, <c>mateu-redwood</c>, <c>mateu-primer</c>, <c>mateu-ui5</c>, <c>mateu-slds</c>) jar, or the jar itself; default: the <c>MATEU_UI</c> environment variable —
    /// the server also serves that web renderer's page, like a Java app does: the page answers the
    /// mount and every deep link under it, the renderer's assets are served at the origin root, and
    /// nothing under <c>/mateu</c> is ever answered with the page. The app's own endpoints keep
    /// winning: the page only answers what nothing else did. Neither → the sync API only.</summary>
    public static void MapMateu(this WebApplication app, string baseUrl = "", string? ui = null)
    {
        var prefix = string.IsNullOrEmpty(baseUrl) ? "" : "/" + baseUrl.Trim('/');
        // The ways to sign in the app declares in code (the environment wins); an unusable provider
        // is reported once, now
        var signIn = SignInOf(app.Services.GetService<MateuOptions>());
        SignInProviders.WarnOnStartup(signIn,
            MobileManifest.AppTypeOf(app.Services.GetRequiredService<MateuRegistry>(), baseUrl)
                ?.GetCustomAttribute<MobileAppAttribute>(),
            message => app.Logger.LogWarning("{Message}", message));
        // The handler gets the MOUNT path, never an absolute origin (Java's controllers pass their
        // relative baseUrl): the browser resolves it against the page, so the shell keeps working
        // behind a TLS-terminating or Host-rewriting reverse proxy — an origin built from the
        // request the app SAW made the shell load its home from an address the browser can't reach.
        app.MapPost(prefix + "/mateu/v3/sync/{**route}", SyncEndpoint).JsonBodiesOnly();
        MapBff(app, signIn);
        MapClientMetrics(app, prefix);

        async Task SyncEndpoint(HttpContext ctx, SyncHandler handler)
        {
            // Read INSIDE the boundary: a malformed body is an error toast, never a raw 500.
            var rq = new RunActionRqDto();
            // one activity + metrics per request (ActivitySource/Meter "Mateu") and the audit listeners
            using var observation = BeginObservation(ctx);
            var increment = await RunGuarded(ctx, rq, async () =>
            {
                rq = await JsonSerializer.DeserializeAsync<RunActionRqDto>(ctx.Request.Body, Json, ctx.RequestAborted)
                     ?? new RunActionRqDto();
                // a request carrying an Idempotency-Key (the mobile app's offline send queue)
                // runs once per caller, action and key: a repeat gets the first answer back. The key
                // is looked up only at the handler's checkpoint, once the request passed the checks
                // its action would pass: a refused request is never answered from memory.
                // A keyed run is DETACHED: the client leaving stops only the waiting, never the
                // write (the key stays claimed until it ends; a retry joins it).
                var key = ctx.Request.Headers[IdempotencyKeys.Header].FirstOrDefault();
                var keyed = IdempotencyKeys.KeyOf(key) is not null;
                var caller = CallerOf(ctx);
                return await IdempotencyKeys.GuardedAsync(caller, rq.ActionId, key,
                    () => handler.HandleAsync(rq, prefix, keyed ? CancellationToken.None : ctx.RequestAborted),
                    view: rq.ServerSideType, route: rq.Route,
                    fingerprint: keyed ? IdempotencyKeys.FingerprintOf(rq.ComponentState, rq.Parameters) : null,
                    listen: ctx.RequestAborted, share: ShareOf(ctx, caller));
            });
            EndObservation(ctx, observation);
            ctx.Response.ContentType = "application/json";
            await JsonSerializer.SerializeAsync(ctx.Response.Body, increment, Json, ctx.RequestAborted);
        }

        // Streamed actions (Java's v3/sse/**): one text/event-stream "data:" event per increment.
        // The app event stream of [App(LiveUpdates)] (_live-updates) stays open — the snapshot of
        // published header values, then every LiveHeaderValues.Publish, an empty heartbeat every
        // 20 s, and it ENDS after 5 minutes (the browser reconnects at once). Any other action runs
        // through the sync handler and streams its single increment.
        app.MapPost(prefix + "/mateu/v3/sse/{**route}", async (HttpContext ctx, SyncHandler handler) =>
        {
            // read inside the boundary, like the sync endpoint: a malformed body is an error
            // increment the client can render, not a raw 500
            var rq = new RunActionRqDto();
            var parsed = false;
            var unreadable = await RunGuarded(ctx, rq, async () =>
            {
                rq = await JsonSerializer.DeserializeAsync<RunActionRqDto>(ctx.Request.Body, Json, ctx.RequestAborted)
                     ?? new RunActionRqDto();
                parsed = true;
                return UIIncrementDto.Of();
            });
            ctx.Response.ContentType = "text/event-stream";
            SseHeaders(ctx.Response);
            async Task Send(UIIncrementDto increment, CancellationToken token)
            {
                // an embedded micro frontend's stream steps never name the window either
                increment = EmbeddedWindowCommands.Strip(increment, rq);
                await ctx.Response.WriteAsync("data: " + JsonSerializer.Serialize(increment, Json) + "\n\n", token);
                await ctx.Response.Body.FlushAsync(token);
            }
            if (!parsed)
            {
                await Send(unreadable, ctx.RequestAborted);
                return;
            }
            if (rq.ActionId == SyncHandler.AgentChannelAction)
            {
                await StreamAgentChannel(ctx, rq, handler, Send);
                return;
            }
            if (rq.ActionId == ProgressTasks.ResumeAction)
            {
                // a reloaded client follows a task of ITS caller again (nothing for anyone else's)
                try
                {
                    await foreach (var step in handler.ResumeTask(rq, ctx.RequestAborted))
                        await Send(step, ctx.RequestAborted);
                }
                catch (OperationCanceledException) when (ctx.RequestAborted.IsCancellationRequested)
                {
                    // the browser went away again: the task runs on for the grace period
                }
                return;
            }
            if (rq.ActionId != ReflectionMapper.LiveUpdatesActionId)
            {
                // An action that answers a LongTask streams its progress (one increment per step,
                // cancellable with _progress-cancel); closing the stream leaves the task running for
                // the reattach grace period (_progress-resume picks it up), then cancels it. Any
                // other action streams its single increment.
                var slot = SyncHandler.BeginStream();
                // observed until its LAST answer, like the Java core (a LongTask's steps included)
                using var observation = BeginObservation(ctx);
                try
                {
                    var increment = await RunGuarded(ctx, rq, () =>
                        handler.HandleAsync(rq, prefix, ctx.RequestAborted));
                    if (!slot.HasStream)
                    {
                        await Send(increment, ctx.RequestAborted);
                        return;
                    }
                    if (increment.Commands.Count > 0 || increment.Messages.Count > 0 || increment.Fragments.Count > 0)
                        await Send(increment, ctx.RequestAborted);
                    try
                    {
                        await foreach (var step in handler.ContinueStream(slot,
                                           e => ErrorIncrement(ctx, rq, e, out _), ctx.RequestAborted, hot: true))
                            await Send(step, ctx.RequestAborted);
                    }
                    catch (OperationCanceledException) when (ctx.RequestAborted.IsCancellationRequested)
                    {
                        // the browser went away: a task runs on for the grace period
                    }
                }
                finally
                {
                    EndObservation(ctx, observation);
                }
                return;
            }
            // the stream is the handler's to grant, like any action: the view the request names
            // ([EyesOnly] on the app class), the route's access: — a refusal answers its 403 and
            // the stream never opens (Python runs the handler first too)
            var admission = await RunGuarded(ctx, rq, () => handler.HandleAsync(rq, prefix, ctx.RequestAborted));
            if (ctx.Response.StatusCode == StatusCodes.Status403Forbidden)
            {
                await Send(admission, ctx.RequestAborted);
                return;
            }
            using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted);
            lifetime.CancelAfter(LiveUpdatesMaxDuration);
            var queue = System.Threading.Channels.Channel.CreateUnbounded<UIIncrementDto>();
            queue.Writer.TryWrite(SyncHandler.LiveUpdatesSnapshot());
            using var subscription = LiveHeaderValues.Subscribe(change =>
                queue.Writer.TryWrite(UIIncrementDto.Of(commands: [SyncHandler.LiveUpdateCommand(change.Id, change.Value)])));
            // the notification inbox's changes, only those for THIS caller (or for everyone)
            var caller = PrincipalName(ctx);
            using var notifications = LiveNotifications.Subscribe(change =>
            {
                if (SyncHandler.IsFor(change, caller))
                    queue.Writer.TryWrite(UIIncrementDto.Of(commands: [SyncHandler.NotificationsChangedCommand(change)]));
            });
            // record presence: a change of a record THIS caller has open (any tab) — never another's
            var presenceScope = Presence.ScopeOf(prefix, rq.ServerSideType);
            using var presence = string.IsNullOrWhiteSpace(caller)
                                 || !SyncHandler.PresenceEnabledFor(handler.TypeNamed(rq.ServerSideType))
                ? null
                : handler.PresenceStore.OnChange((scope, record) =>
                {
                    if (scope != presenceScope || !Presence.IsOn(handler.PresenceStore, scope, record, caller)) return;
                    queue.Writer.TryWrite(UIIncrementDto.Of(commands:
                        [Presence.Command(Presence.Snapshot(handler.PresenceStore, scope, record, caller))]));
                });
            using var heartbeat = new Timer(_ =>
            {
                // a tab that went silent leaves its records, even if nobody else calls
                Presence.Sweep(handler.PresenceStore);
                queue.Writer.TryWrite(UIIncrementDto.Of());
            }, null, LiveUpdatesHeartbeat, LiveUpdatesHeartbeat);
            try
            {
                await foreach (var increment in queue.Reader.ReadAllAsync(lifetime.Token))
                    await Send(increment, lifetime.Token);
            }
            catch (OperationCanceledException)
            {
                // the browser went away, or the stream reached its maximum life
            }
        }).JsonBodiesOnly();

        // A document an action parked (Mateu.Core.DocumentStore), served ONCE. No auth beyond the
        // token: a new tab or a download link cannot carry a bearer token, and the 256-bit,
        // short-lived, single-use token was only handed out to a user allowed to run the action.
        app.MapGet(prefix + DocumentDownloads.PathMarker + "{token}", async (HttpContext ctx, string token) =>
        {
            var served = DocumentDownloads.Serve(token);
            ctx.Response.StatusCode = served.Status;
            foreach (var (name, value) in served.Headers) ctx.Response.Headers[name] = value;
            if (served.Body.Length > 0)
            {
                ctx.Response.ContentLength = served.Body.Length;
                await ctx.Response.Body.WriteAsync(served.Body, ctx.RequestAborted);
            }
        });

        // The UI manifest the generic Mateu mobile app reads (name, icon, wire/app version, the
        // OIDC issuer the host trusts). Public and cacheable: it carries no secret, and the app
        // needs it before anyone has logged in. EXPERIMENTAL (mobile app).
        app.MapGet(prefix + MobileManifest.Path, async (HttpContext ctx, MateuRegistry registry) =>
        {
            foreach (var (name, value) in MobileManifest.Headers) ctx.Response.Headers[name] = value;
            // a YAML mount (no app class) is presented by its `type: AppShell` definition
            var shell = ctx.RequestServices.GetService<SyncHandler>()?.MountShell(baseUrl);
            await ctx.Response.WriteAsync(MobileManifest.ForMount(registry, baseUrl, shell, signIn), ctx.RequestAborted);
        });

        // The installable web app (Mateu.Core.Pwa): its manifest, service worker, registration script
        // and icons. Public — the browser fetches them before anyone logs in, and none carries a secret.
        app.MapGet(prefix + Pwa.Dir + "{file}", async (HttpContext ctx, MateuRegistry registry, string file) =>
        {
            // the manifest's scope and the worker's allowed scope are the PUBLIC ones (PublicBase)
            var publicBase = PublicBase.Of(ctx.Request.PathBase.Value,
                ctx.RequestServices.GetService<MateuOptions>()?.PublicBasePath);
            var asset = Pwa.Asset(file, publicBase + prefix,
                () => MobileManifest.Derive(MobileManifest.AppTypeOf(registry, baseUrl),
                    ctx.RequestServices.GetService<SyncHandler>()?.MountShell(baseUrl)),
                ctx.RequestServices.GetService<MateuOptions>()?.Pwa);
            if (asset is null)
            {
                ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            foreach (var (name, value) in asset.Headers) ctx.Response.Headers[name] = value;
            ctx.Response.ContentLength = asset.Body.Length;
            if (!HttpMethods.IsHead(ctx.Request.Method)) await ctx.Response.Body.WriteAsync(asset.Body, ctx.RequestAborted);
        });

        // Live reload (development mode only): the event stream and the re-render trigger. Absent
        // otherwise — a production app does not even route them.
        if (DevSpecs.Enabled) MapDevEndpoints(app);

        // Native MCP endpoint — the app is also an MCP (the agent-operability plane). A JSON-RPC 2.0
        // message in, the projected wire out; reuses the SyncHandler so RBAC applies as on sync, and
        // the SAME error boundary (a failing tool call never shows its raw exception). OFF unless
        // MateuOptions.Mcp / MATEU_MCP_ENABLED turns it on, as on Java.
        var options = app.Services.GetService<MateuOptions>();
        if (options?.Mcp ?? MateuOptions.McpEnabledByEnvironment()) MapMcpEndpoint(app, prefix);

        // Uploads (IFileStorage): at the ROOT, whatever the mount, and once per application.
        MapUploadEndpoints(app);

        if (UiPage.ConfiguredRenderer(ui) is { } renderer) ServeUi(app, prefix, baseUrl, renderer);
        else ServeApiHint(app, prefix);
    }

    /// <summary>No renderer: a GET of the mount that explicitly accepts HTML (a browser navigation)
    /// and that nothing else answered gets <see cref="UiPage.ApiHintPage"/> — still a 404, so a JSON
    /// client or a health check sees exactly what it saw before.</summary>
    private static void ServeApiHint(WebApplication app, string prefix)
    {
        app.Use(async (ctx, next) =>
        {
            await next(ctx);
            if (ctx.Response.StatusCode != StatusCodes.Status404NotFound || ctx.Response.HasStarted) return;
            if (!HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method)) return;
            var path = ctx.Request.Path.Value ?? "/";
            if (path != (prefix.Length == 0 ? "/" : prefix) && path != prefix + "/") return;
            if (!ctx.Request.Headers.Accept.ToString().Contains("text/html", StringComparison.Ordinal)) return;
            var body = System.Text.Encoding.UTF8.GetBytes(UiPage.ApiHintPage(prefix));
            ctx.Response.ContentType = "text/html; charset=utf-8";
            ctx.Response.ContentLength = body.Length;
            if (!HttpMethods.IsHead(ctx.Request.Method)) await ctx.Response.Body.WriteAsync(body, ctx.RequestAborted);
        });
    }

    /// <summary>Serves a web renderer's page and assets for whatever the app itself did not answer —
    /// the middleware twin of Java's index controller + <c>SpaRedirectFilter</c>. It runs AFTER the
    /// pipeline and steps in only when a GET/HEAD ended as a 404 nobody wrote (so the app's own
    /// endpoints, and the sync API, always win); a streamed response is never touched. What it answers:
    /// a file of the renderer at the origin root (<c>/assets/…</c>), the renderer's page at the mount
    /// and at any deep link under it that accepts HTML and names no file; nothing under <c>/mateu</c>.</summary>
    private static void ServeUi(WebApplication app, string prefix, string baseUrl, RendererFiles renderer)
    {
        var registry = app.Services.GetRequiredService<MateuRegistry>();
        var appType = registry.AppType;
        var title = appType is null
            ? "Mateu"
            : appType.Find<AppAttribute>()?.Title ?? appType.Find<TitleAttribute>()?.Value ?? appType.Name;
        var debug = app.Environment.IsDevelopment();
        var oracleCdn = UiPage.ResolveOracleCdn(app.Services.GetService<MateuOptions>()?.OracleCdnUrl, out var rejected);
        if (rejected is not null) app.Logger.LogWarning("{Message}", rejected);
        app.Logger.LogInformation("Mateu UI: serving {Renderer} at {Mount}", renderer.Location, prefix.Length == 0 ? "/" : prefix);
        // warn (once per mount, at startup) when the served renderer is not the project's declared one
        // (Java's ProjectRendererCheck, run where IndexPage resolves the renderer)
        var specsDir = Environment.GetEnvironmentVariable("MATEU_SPECS_DIR") ?? Path.Combine("specs", "ui");
        if (ProjectRendererCheck.Mismatch(ProjectRendererCheck.Declared(specsDir), ProjectRendererCheck.Served(renderer)) is { } mismatch)
            app.Logger.LogWarning("{Message}", mismatch);
        if (oracleCdn is not null) app.Logger.LogInformation("Mateu UI: Oracle's CDN content is loaded from {Mirror}", oracleCdn);
        // The PWA's head goes on LAST, as on Java (after the Oracle CDN rewrite and the markers): its
        // worker version hashes the page exactly as served.
        var pwaOption = app.Services.GetService<MateuOptions>()?.Pwa;
        var prefixTrusted = app.Services.GetService<MateuOptions>()?.ForwardedPrefixTrusted
                            ?? UiPage.ForwardedPrefixTrustedByEnvironment();
        var versionSkew = app.Services.GetService<VersionSkew>();
        var signIn = SignInOf(app.Services.GetService<MateuOptions>());
        var mobileApp = MobileManifest.AppTypeOf(registry, baseUrl)?.GetCustomAttribute<MobileAppAttribute>();
        var publicBaseOption = app.Services.GetService<MateuOptions>()?.PublicBasePath;
        // the ways to sign in the web clients offer (<meta name="mateu-auth">), then the PWA's head
        // the app's default colour scheme (<meta name="mateu-color-scheme">), ahead of the theme script
        var colorScheme = ColorSchemes.Of(MobileManifest.AppTypeOf(registry, baseUrl),
            MobileManifest.AppTypeOf(registry, baseUrl) is null ? app.Services.GetService<SyncHandler>()?.MountShell(baseUrl) : null);
        string PwaHead(string html, string publicBase) => Pwa.Served(SignInProviders.Head(ColorSchemes.Head(html, colorScheme), signIn, mobileApp), publicBase + prefix,
            MobileManifest.Derive(MobileManifest.AppTypeOf(registry, baseUrl),
                app.Services.GetService<SyncHandler>()?.MountShell(baseUrl)), versionSkew?.BuildId, pwaOption, publicBase);
        app.Use(async (ctx, next) =>
        {
            await next(ctx);
            if (ctx.Response.StatusCode != StatusCodes.Status404NotFound || ctx.Response.HasStarted) return;
            if (!HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method)) return;
            // under UsePathBase / MateuOptions.PublicBasePath / a trusted X-Forwarded-Prefix
            // (ForwardedPrefixTrusted) the page is written for the PUBLIC path (PublicBase)
            var forwarded = prefixTrusted ? ctx.Request.Headers[UiPage.ForwardedPrefixHeader].FirstOrDefault() : null;
            var publicBase = PublicBase.Of(ctx.Request.PathBase.Value, publicBaseOption ?? forwarded);
            var answer = UiAnswer(ctx.Request.Path.Value ?? "/", ctx.Request.Headers.Accept.ToString(), prefix, renderer, title, debug, oracleCdn,
                html => PwaHead(html, publicBase), publicBase);
            if (answer is null) return;
            var (contentType, body, cacheControl) = answer.Value;
            var path = ctx.Request.Path.Value ?? "/";
            // the renderer's text files gzipped to a browser that accepts it (2.6 MB → 0.65 MB on a
            // Vaadin first load); Java's AssetCompression
            var isAsset = path != "/" && UiPage.IsAsset(path);
            var gzip = false;
            if (isAsset && UiPage.IsCompressible(path))
            {
                ctx.Response.Headers.Vary = "Accept-Encoding";
                gzip = body.Length >= UiPage.GzipMinBytes && UiPage.AcceptsGzip(ctx.Request.Headers.AcceptEncoding.ToString());
            }
            // validators, so a repeat visit (no-cache) costs a 304 and no body — Java's StaticAssetCaching
            if (isAsset && renderer.Stamp(path) is { } stamp)
            {
                var etag = UiPage.WeakEtag(stamp.Size, stamp.ModifiedMs);
                if (gzip) etag = UiPage.GzipEtag(etag);
                if (etag is not null) ctx.Response.Headers.ETag = etag;
                ctx.Response.Headers.LastModified = DateTimeOffset.FromUnixTimeMilliseconds(stamp.ModifiedMs).ToString("R");
                if (UiPage.NotModified(ctx.Request.Headers.IfNoneMatch.ToString(), ctx.Request.Headers.IfModifiedSince.ToString(), etag, stamp.ModifiedMs))
                {
                    ctx.Response.StatusCode = StatusCodes.Status304NotModified;
                    if (cacheControl is not null) ctx.Response.Headers.CacheControl = cacheControl;
                    return;
                }
            }
            if (gzip)
            {
                body = UiPage.Gzipped(path, body);
                ctx.Response.Headers.ContentEncoding = "gzip";
            }
            ctx.Response.StatusCode = StatusCodes.Status200OK;
            ctx.Response.ContentType = contentType;
            ctx.Response.ContentLength = body.Length;
            if (cacheControl is not null) ctx.Response.Headers.CacheControl = cacheControl;
            if (!HttpMethods.IsHead(ctx.Request.Method)) await ctx.Response.Body.WriteAsync(body, ctx.RequestAborted);
        });
    }

    /// <summary>(content type, body, cache control) for what the UI middleware serves at <paramref name="path"/>,
    /// or null when the request is not its to answer.</summary>
    internal static (string ContentType, byte[] Body, string? CacheControl)? UiAnswer(
        string path, string? accept, string prefix, RendererFiles renderer, string title, bool debug,
        string? oracleCdn = null, Func<string, string>? head = null, string? publicBase = null)
    {
        // the PWA's files are its endpoint's alone: never a renderer file, never the page
        if (Pwa.IsEndpoint(path)) return null;
        // the renderer's page for a CDN (no backend fills it): never served by a backend
        if (path == "/" + UiPage.DeployablePage) return null;
        if (path != "/" && UiPage.IsAsset(path))
        {
            // an empty segment (/assets//x.js) is not the file's name: one file, one address
            if (path.Contains("//", StringComparison.Ordinal)) return null;
            var file = renderer.Read(path);
            return file is null ? null : (UiPage.ContentTypeOf(path), file, UiPage.CacheControlFor(path));
        }
        var isMount = path == (prefix.Length == 0 ? "/" : prefix) || path == prefix + "/";
        if (!(isMount || (UiPage.SpaCandidate(path) && UiPage.UnderMount(path, prefix)))) return null;
        if (!UiPage.AcceptsHtml(accept)) return null;
        var html = UiPage.RenderIndex(renderer.IndexTemplate(), prefix, title, debug, oracleCdn, publicBase);
        if (head is not null) html = head(html);
        return ("text/html; charset=utf-8", System.Text.Encoding.UTF8.GetBytes(html), UiPage.RevalidateCacheControl);
    }

    /// <summary>The sign-in providers declared in <see cref="MateuOptions"/> (none when no options).</summary>
    /// <summary>The server half of a bff sign-in provider (<see cref="BffAuth"/>), at the ROOT like
    /// the uploads: <c>/mateu/auth/bff/{op}</c>, GET and POST.</summary>
    private static void MapBff(WebApplication app, SignInDeclared signIn)
    {
        SignInProviders.Declared = signIn;
        // once per app, however many mounts MapMateu maps
        if (((IApplicationBuilder)app).Properties.ContainsKey(BffAuth.Path)) return;
        ((IApplicationBuilder)app).Properties[BffAuth.Path] = true;
        var options = app.Services.GetService<MateuOptions>();
        var trusted = options?.ForwardedPrefixTrusted ?? UiPage.ForwardedPrefixTrustedByEnvironment();
        var endpoint = new BffAuth(store: app.Services.GetService<IBffSessionStore>());
        app.MapMethods(BffAuth.Path + "/{**op}", ["GET", "POST"], async (HttpContext ctx) =>
        {
            var rq = ctx.Request;
            var forwarded = trusted ? rq.Headers[UiPage.ForwardedPrefixHeader].FirstOrDefault() : null;
            var answer = await endpoint.Handle(BffAuth.OpOf(rq.Path.Value), new BffRequest(
                rq.Method,
                name => rq.Query.TryGetValue(name, out var v) ? v.FirstOrDefault() : null,
                name => rq.Headers.TryGetValue(name, out var v) ? v.ToString() : null,
                rq.Scheme,
                PublicBase.Of(rq.PathBase.Value, options?.PublicBasePath ?? forwarded),
                trusted));
            ctx.Response.StatusCode = answer.Status;
            foreach (var (k, v) in answer.Headers) ctx.Response.Headers[k] = v;
            if (answer.Cookies.Count > 0) ctx.Response.Headers.SetCookie = answer.Cookies.ToArray();
            if (answer.Body.Length > 0) await ctx.Response.WriteAsync(answer.Body);
        });
    }

    private static SignInDeclared SignInOf(MateuOptions? options) =>
        options is null ? SignInDeclared.None : new SignInDeclared(options.SignIn, options.LoginOnStart, options.LogoutUrl);

    private static void MapMcpEndpoint(WebApplication app, string prefix)
    {
        app.MapPost(prefix + "/mateu/mcp", async (HttpContext ctx, SyncHandler handler) =>
        {
            JsonNode? message;
            try
            {
                message = await JsonSerializer.DeserializeAsync<JsonNode>(ctx.Request.Body, Json, ctx.RequestAborted);
            }
            catch (JsonException)
            {
                ctx.Response.ContentType = "application/json";
                await ctx.Response.WriteAsync(
                    "{\"jsonrpc\":\"2.0\",\"id\":null,\"error\":{\"code\":-32700,\"message\":\"Parse error\"}}");
                return;
            }
            // the MOUNT path, never an origin built from the request (the Host header is the
            // caller's to choose): what the sync and SSE endpoints pass the handler too
            var mcp = new McpService(handler, Json, prefix, rq => GuardMcp(ctx, rq, () => handler.Handle(rq, prefix)))
            {
                Push = handler.AgentPush,
                Caller = Mateu.Core.AgentPush.AgentCaller.From(PrincipalName(ctx),
                    ctx.Request.Headers[Mateu.Core.AgentPush.AgentCaller.AgentKeyHeader].FirstOrDefault()),
            };
            var response = await McpJsonRpc.HandleAsync(message, mcp);
            if (response is null)
            {
                ctx.Response.StatusCode = 202;
                return;
            }
            ctx.Response.ContentType = "application/json";
            await ctx.Response.WriteAsync(response.ToJsonString(Json));
        }).JsonBodiesOnly();
    }

    /// <summary>The headers every event stream carries (Java's <c>SseHeaders</c>): nginx — and the
    /// proxies that follow its convention — stops buffering the response, and nothing on the way
    /// caches or compresses it, so each event reaches the browser when it is written.</summary>
    internal static readonly IReadOnlyDictionary<string, string> SseHeaderValues = new Dictionary<string, string>
    {
        ["Cache-Control"] = "no-cache, no-transform",
        ["X-Accel-Buffering"] = "no",
    };

    private static void SseHeaders(HttpResponse response)
    {
        foreach (var (name, value) in SseHeaderValues) response.Headers[name] = value;
    }

    /// <summary>The (plain text) body of the 415 a non-JSON POST to a Mateu endpoint gets.</summary>
    internal const string JsonBodiesOnlyMessage = "Mateu endpoints accept only application/json bodies";

    /// <summary>Answers 415 to a body not declared JSON (<c>application/json</c> or
    /// <c>application/*+json</c>): <c>text/plain</c>, the form encodings or no Content-Type are exactly
    /// what a cross-site page can make the browser send WITHOUT a CORS preflight, with the user's
    /// cookies — refusing them is what keeps a cookie-authenticated app safe from cross-site request
    /// forgery on sync, SSE and MCP (Java: <c>JsonBodyGuard</c>; Python: <c>json_bodies_only</c>).</summary>
    /// <summary>Real User Monitoring (design/rum.md): <c>POST {mount}/mateu/v3/client-metrics</c> — a
    /// renderer's batch of Web Vitals, action timings and long tasks. Always routed (so "off" is an
    /// explicit 404, the renderers' "stop reporting" signal), in the same place of the pipeline as
    /// sync: behind the host's authentication, open to anonymous callers (a session can expire). Any
    /// content type: a last-chance <c>sendBeacon</c> sends <c>text/plain</c>. 404 off, 413 above
    /// 16 KiB, 400 not a report, 429 rate-limited, else 204.</summary>
    private static void MapClientMetrics(WebApplication app, string prefix) =>
        app.MapPost(prefix + Mateu.Core.Observability.ClientMetrics.PathSuffix, async (HttpContext ctx) =>
        {
            var metrics = ctx.RequestServices.GetService<Mateu.Core.Observability.ClientMetrics>();
            if (metrics is null || !metrics.Enabled)
            {
                ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            const int max = Mateu.Core.Observability.ClientMetrics.MaxBodyBytes;
            if (ctx.Request.ContentLength > max)
            {
                ctx.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
                return;
            }
            // read at most one byte past the limit: a body without a length cannot make us buffer more
            using var buffer = new MemoryStream();
            var chunk = new byte[4096];
            int read;
            while ((read = await ctx.Request.Body.ReadAsync(chunk, ctx.RequestAborted)) > 0)
            {
                buffer.Write(chunk, 0, read);
                if (buffer.Length > max) break;
            }
            ctx.Response.StatusCode = metrics.Handle(buffer.ToArray(), PrincipalName(ctx),
                ctx.Connection.RemoteIpAddress?.ToString());
        });

    private static RouteHandlerBuilder JsonBodiesOnly(this RouteHandlerBuilder endpoint) =>
        endpoint.AddEndpointFilter(async (context, next) =>
            IsJsonContentType(context.HttpContext.Request.ContentType)
                ? await next(context)
                : Results.Text(JsonBodiesOnlyMessage, "text/plain", System.Text.Encoding.UTF8, StatusCodes.Status415UnsupportedMediaType));

    /// <summary><c>application/json</c> or any <c>application/*+json</c>, parameters ignored.</summary>
    internal static bool IsJsonContentType(string? contentType)
    {
        if (string.IsNullOrWhiteSpace(contentType)) return false;
        var semi = contentType.IndexOf(';');
        var media = (semi >= 0 ? contentType[..semi] : contentType).Trim().ToLowerInvariant();
        return media == "application/json" || (media.StartsWith("application/") && media.EndsWith("+json"));
    }

    /// <summary>The authenticated principal name of <paramref name="ctx"/>, null when anonymous.</summary>
    internal static string? PrincipalName(HttpContext ctx) =>
        ctx.User?.Identities.Any(i => i.IsAuthenticated) == true && !string.IsNullOrWhiteSpace(ctx.User.Identity?.Name)
            ? ctx.User.Identity!.Name
            : null;

    /// <summary>The <c>_agent-channel</c> stream of a UI session (live UI push): the session's status
    /// first, then one increment per message, an empty heartbeat every 20 s, and the END after 5
    /// minutes (the UI reconnects at once); a newer channel of the same session ends it too. A
    /// refused channel streams its single error increment.</summary>
    private static async Task StreamAgentChannel(HttpContext ctx, RunActionRqDto rq, SyncHandler handler,
        Func<UIIncrementDto, CancellationToken, Task> send)
    {
        Mateu.Core.AgentPush.AgentChannel? channel = null;
        var refusal = await RunGuarded(ctx, rq, () =>
        {
            channel = handler.OpenAgentChannel(rq);
            return Task.FromResult(UIIncrementDto.Of());
        });
        if (channel is null)
        {
            await send(refusal, ctx.RequestAborted);
            return;
        }
        using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted);
        lifetime.CancelAfter(LiveUpdatesMaxDuration);
        using var heartbeat = new Timer(_ => channel.Queue.Writer.TryWrite(UIIncrementDto.Of()), null,
            LiveUpdatesHeartbeat, LiveUpdatesHeartbeat);
        try
        {
            await foreach (var increment in channel.Queue.Reader.ReadAllAsync(lifetime.Token))
                await send(increment, lifetime.Token);
        }
        catch (OperationCanceledException)
        {
            // the UI went away, or the stream reached its maximum life
        }
        finally
        {
            handler.AgentPush?.Closed(channel);
        }
    }

    /// <summary>Heartbeat of the live-updates stream (keeps proxies from closing an idle connection).</summary>
    internal static TimeSpan LiveUpdatesHeartbeat = TimeSpan.FromSeconds(20);

    /// <summary>Maximum life of one live-updates stream: an adapter does not always learn that its
    /// browser went away, and a subscription nobody reads must not live forever.</summary>
    internal static TimeSpan LiveUpdatesMaxDuration = TimeSpan.FromMinutes(5);

    /// <summary><c>GET /mateu/dev/events</c> (SSE: hello with the boot id, then every change, a ping
    /// every 15 s) and <c>POST /mateu/dev/reload[?scope=app]</c> (204), at the server root like Java's.</summary>
    internal static void MapDevEndpoints(WebApplication app)
    {
        app.MapGet(DevSpecs.EventsPath, async (HttpContext ctx) =>
        {
            ctx.Response.ContentType = "text/event-stream";
            SseHeaders(ctx.Response);
            var queue = System.Threading.Channels.Channel.CreateUnbounded<string>();
            queue.Writer.TryWrite(DevSpecs.Hello());
            using var subscription = DevSpecs.Subscribe(json => queue.Writer.TryWrite(json));
            using var pings = new Timer(_ => queue.Writer.TryWrite("{\"type\":\"ping\"}"), null, 15000, 15000);
            try
            {
                await foreach (var json in queue.Reader.ReadAllAsync(ctx.RequestAborted))
                {
                    await ctx.Response.WriteAsync("data: " + json + "\n\n", ctx.RequestAborted);
                    await ctx.Response.Body.FlushAsync(ctx.RequestAborted);
                }
            }
            catch (OperationCanceledException)
            {
                // the browser went away
            }
        });
        app.MapPost(DevSpecs.ReloadPath, (HttpContext ctx) =>
        {
            DevSpecs.Reload(ctx.Request.Query["scope"].FirstOrDefault());
            return Results.NoContent();
        });
    }

    /// <summary>The caller an idempotency key is scoped to: the EFFECTIVE identity — the one
    /// <see cref="MateuOptions.Identity"/> resolves, which every access check reads — complete and
    /// canonical (name, roles, groups, scopes, permissions; <see cref="IdempotencyKeys.CallerOf"/>).
    /// Stable across tokens, so signing in again keeps the same scope; any change of grants changes
    /// it, so an answer remembered for the old grants is never replayed.</summary>
    internal static string CallerOf(HttpContext ctx)
    {
        var options = ctx.RequestServices?.GetService<MateuOptions>();
        var identity = options is not null ? options.Identity(ctx) : ClaimsIdentityMapper.FromUser(ctx);
        return IdempotencyKeys.CallerOf(PrincipalName(ctx), identity);
    }

    /// <summary>The share a request counts against (<see cref="IdempotencyKeys.ShareOf"/>): the
    /// caller, and for an anonymous one also its client address.</summary>
    internal static string ShareOf(HttpContext ctx, string caller)
    {
        var options = ctx.RequestServices?.GetService<MateuOptions>();
        var identity = options is not null ? options.Identity(ctx) : ClaimsIdentityMapper.FromUser(ctx);
        return IdempotencyKeys.ShareOf(caller, identity, PrincipalName(ctx), ctx.Connection.RemoteIpAddress?.ToString());
    }

    /// <summary>The error boundary of the sync endpoint. A denied request answers 403 with an error
    /// message; any other exception becomes an error-message increment (HTTP 200, like the Java
    /// core) the renderer shows as a toast, instead of a raw 500 it cannot render — with the
    /// exception's message only for a <see cref="UserFacingException"/> or in Development, and a
    /// correlation id that is also on the log entry.</summary>
    internal static async Task<UIIncrementDto> RunGuarded(
        HttpContext ctx, RunActionRqDto rq, Func<Task<UIIncrementDto>> run)
    {
        try
        {
            return await run();
        }
        catch (OperationCanceledException) when (ctx.RequestAborted.IsCancellationRequested)
        {
            // The client went away: nobody is listening for an answer.
            return UIIncrementDto.Of();
        }
        catch (Exception e)
        {
            var increment = ErrorIncrement(ctx, rq, e, out var forbidden);
            if (forbidden) ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return increment;
        }
    }

    /// <summary>The boundary for an MCP tool call: like <see cref="RunGuarded"/>, except that a refused
    /// request is RETHROWN (after the same warning) — the MCP service turns it into the tool error
    /// "Forbidden", where an ordinary failure still answers its screen with the generic message.</summary>
    internal static UIIncrementDto GuardMcp(HttpContext ctx, RunActionRqDto rq, Func<UIIncrementDto> run)
    {
        try
        {
            return run();
        }
        catch (Exception e) when (MateuErrors.Unwrap(e) is MateuForbiddenException)
        {
            Logger(ctx, "Mateu.Security").LogWarning("Mateu request denied ({Route}, action {ActionId}): {Reason}",
                rq.Route, rq.ActionId, MateuErrors.Unwrap(e).Message);
            Mateu.Core.Observability.RequestObservation.Failed(MateuErrors.Unwrap(e), true, false, null);
            throw;
        }
        catch (Exception e)
        {
            return ErrorIncrement(ctx, rq, e, out _);
        }
    }

    private static UIIncrementDto ErrorIncrement(HttpContext ctx, RunActionRqDto rq, Exception e, out bool forbidden)
    {
        // an action, Save or Search runs through MethodInfo.Invoke: the refusal arrives wrapped
        forbidden = MateuErrors.Unwrap(e) is MateuForbiddenException;
        if (forbidden)
        {
            // A denied action/view ([DisabledUnless]/[EyesOnly] not satisfied at invocation): an
            // error message increment (403 on the sync endpoint), the method never ran.
            Logger(ctx, "Mateu.Security").LogWarning("Mateu request denied ({Route}, action {ActionId}): {Reason}",
                rq.Route, rq.ActionId, MateuErrors.Unwrap(e).Message);
            Mateu.Core.Observability.RequestObservation.Failed(MateuErrors.Unwrap(e), true, false, null);
            return UIIncrementDto.Of(messages: [new MessageDto("error", "middle", "", "Forbidden", 0)]);
        }
        var correlationId = Activity.Current?.TraceId.ToString() ?? ctx.TraceIdentifier;
        var cause = MateuErrors.Unwrap(e);
        Mateu.Core.Observability.RequestObservation.Failed(cause, false, MateuErrors.IsForTheUser(cause), correlationId);
        var log = Logger(ctx, "Mateu.Errors");
        if (MateuErrors.IsForTheUser(cause))
            log.LogInformation("Action {ActionId} on {Route} answered a user-facing error [{CorrelationId}]: {Message}",
                rq.ActionId, rq.Route, correlationId, cause.Message);
        else
            log.LogError(cause, "Unhandled error in action {ActionId} on {Route} [{CorrelationId}]",
                rq.ActionId, rq.Route, correlationId);
        return MateuErrors.Increment(cause, correlationId, Detailed(ctx));
    }

    /// <summary>Begins observing a Mateu request (its activity, metrics and audit event); null when
    /// one is already observed on this flow.</summary>
    private static Mateu.Core.Observability.RequestObservation? BeginObservation(HttpContext ctx)
    {
        var observation = Mateu.Core.Observability.RequestObservation.Begin();
        if (observation is not null)
        {
            try
            {
                var correlation = ctx.RequestServices.GetService<ICorrelationIdProvider>()
                                  ?? new Mateu.Core.MicroFrontends.DefaultCorrelationIdProvider();
                observation.CorrelationId = correlation.CorrelationId(new IncomingRequest(
                    name => ctx.Request.Headers.TryGetValue(name, out var v) ? v.ToString() : null,
                    traceIdentifier: ctx.TraceIdentifier));
            }
            catch (Exception)
            {
                // a correlation provider that fails leaves the request without one, never failed
            }
        }
        return observation;
    }

    /// <summary>Ends the request's observation: the activity, the metrics and every
    /// <see cref="IActionAuditListener"/> service (a failing one logged once per type).</summary>
    private static void EndObservation(HttpContext ctx, Mateu.Core.Observability.RequestObservation? observation)
    {
        if (observation is null) return;
        if (ctx.Response.StatusCode == StatusCodes.Status403Forbidden)
            observation.Outcome = ActionOutcome.Forbidden;
        var listeners = ctx.RequestServices.GetServices<IActionAuditListener>().ToList();
        Identity? identity = null;
        string? principal = null;
        if (listeners.Count > 0)
        {
            principal = PrincipalName(ctx);
            identity = ctx.RequestServices.GetService<MateuOptions>()?.Identity(ctx) ?? ClaimsIdentityMapper.FromUser(ctx);
        }
        observation.End(listeners, principal, identity, (listener, e) =>
            Logger(ctx, "Mateu.Audit").LogWarning(e,
                "IActionAuditListener {Listener} failed (logged once; the request went on)", listener.GetType().FullName));
    }

    private static bool Detailed(HttpContext ctx) =>
        ctx.RequestServices.GetService<MateuOptions>()?.DetailedErrors
        ?? (ErrorBoundary.DetailedByEnvironment() ? true : (bool?)null)
        ?? ctx.RequestServices.GetService<IWebHostEnvironment>()?.IsDevelopment()
        ?? false;

    private static ILogger Logger(HttpContext ctx, string category) =>
        ctx.RequestServices.GetService<ILoggerFactory>()?.CreateLogger(category)
        ?? Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance;
}
