using Mateu.Core;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace Mateu.AspNetCore;

/// <summary>Puts the security-headers middleware at the start of the pipeline, so every response of
/// the host — the app's own included — carries them.</summary>
internal sealed class SecurityHeadersStartupFilter(IReadOnlyList<KeyValuePair<string, string>> headers) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        if (headers.Count > 0)
            app.Use(async (ctx, nextMiddleware) =>
            {
                ctx.Response.OnStarting(() =>
                {
                    SecurityHeadersMiddleware.Apply(ctx.Response.Headers, headers);
                    return Task.CompletedTask;
                });
                await nextMiddleware();
            });
        next(app);
    };
}

internal static class SecurityHeadersMiddleware
{
    /// <summary>Adds each header the response does not already carry.</summary>
    public static void Apply(IHeaderDictionary response, IReadOnlyList<KeyValuePair<string, string>> headers)
    {
        foreach (var (name, value) in headers)
            if (!response.ContainsKey(name)) response[name] = value;
    }
}
