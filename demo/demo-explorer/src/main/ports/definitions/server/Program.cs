// Serve the shared definitions from the demo directory.
using System.Reflection;
using Mateu.AspNetCore;

Environment.SetEnvironmentVariable("MATEU_SPECS_DIR", "src/main/resources/specs/ui");
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMateu(Assembly.GetExecutingAssembly());
var app = builder.Build();
app.MapMateu();
app.Run("http://127.0.0.1:8594");
