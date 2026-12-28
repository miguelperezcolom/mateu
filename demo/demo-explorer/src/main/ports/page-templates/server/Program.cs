// Include the five view models in this ASP.NET Core project.
using System.Reflection;
using Mateu.AspNetCore;

Environment.SetEnvironmentVariable("MATEU_SPECS_DIR", "target/template-servers/dotnet");
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMateu(Assembly.GetExecutingAssembly());
var app = builder.Build();
app.MapMateu();
app.Run("http://127.0.0.1:8594");
