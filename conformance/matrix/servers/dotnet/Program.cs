// MATEU_SPECS_DIR=conformance/matrix/specs/ui MATEU_UI=<renderer jar> dotnet run --project conformance/matrix/servers/dotnet
using System.Reflection;
using Mateu.AspNetCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMateu(Assembly.GetExecutingAssembly());
var app = builder.Build();
app.MapMateu();
app.Run(Environment.GetEnvironmentVariable("GALLERY_URL") ?? "http://0.0.0.0:18833");
