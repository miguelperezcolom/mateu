// MATEU_SPECS_DIR=conformance/matrix/specs/ui MATEU_UI=<renderer jar> dotnet run --project conformance/matrix/servers/dotnet
using System.Reflection;
using Mateu.AspNetCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMateu(Assembly.GetExecutingAssembly());
var app = builder.Build();
app.MapMateu();
// the port: ASPNETCORE_HTTP_PORTS (run.sh sets it)
app.Run();
