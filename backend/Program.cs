using System.Security.Cryptography;
using System.Text.Json.Serialization;
using GameZone.Data;
using GameZone.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);
var encodedKey = builder.Configuration["Jwt:SigningKey"];
if (string.IsNullOrWhiteSpace(encodedKey))
    encodedKey = LoadLocalSigningKey(builder.Environment.ContentRootPath);
var key = Convert.FromBase64String(encodedKey);
if (key.Length < 32)
    throw new InvalidOperationException("Jwt:SigningKey должен содержать не менее 32 случайных байт в Base64.");

var jwt = new JwtSettings(builder.Configuration["Jwt:Issuer"]!, builder.Configuration["Jwt:Audience"]!, new SymmetricSecurityKey(key));
builder.Services.AddSingleton(jwt);
builder.Services.AddSingleton(TimeProvider.System);

var connection = new SqliteConnectionStringBuilder(builder.Configuration.GetConnectionString("GameZone"));
if (!Path.IsPathRooted(connection.DataSource) && connection.DataSource != ":memory:")
    connection.DataSource = Path.Combine(builder.Environment.ContentRootPath, connection.DataSource);
builder.Services.AddDbContext<ClubDb>(options => options.UseSqlite(connection.ConnectionString));
builder.Services.AddHealthChecks().AddCheck<SqliteHealthCheck>("sqlite");
builder.Services.AddScoped<IdentityService>();
builder.Services.AddScoped<ClubService>();
builder.Services.AddScoped<SupportService>();
builder.Services.AddHttpClient<OllamaService>(client => client.Timeout = TimeSpan.FromSeconds(35));
builder.Services.AddControllers(options => options.Filters.Add(new ProducesAttribute("application/json")))
    .AddJsonOptions(options => options.JsonSerializerOptions.NumberHandling = JsonNumberHandling.Strict)
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = _ =>
            new BadRequestObjectResult(new { error = "Проверьте обязательные поля и формат данных запроса." });
    });
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins("http://localhost:4200", "http://127.0.0.1:4200")
    .WithMethods("GET", "POST", "PUT", "PATCH", "OPTIONS")
    .WithHeaders("Content-Type", "Authorization")));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.MapInboundClaims = false;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = jwt.Issuer,
        ValidateAudience = true, ValidAudience = jwt.Audience,
        ValidateIssuerSigningKey = true, IssuerSigningKey = jwt.Key,
        RequireExpirationTime = true, ValidateLifetime = true, ClockSkew = TimeSpan.Zero,
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256], NameClaimType = "sub", RoleClaimType = "role"
    };
});
builder.Services.AddAuthorization();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo { Title = "GameZone API", Version = "v1" });
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT"
    });
    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        [new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } }] = []
    });
});

var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
    await ClubSeed.InitializeAsync(scope.ServiceProvider.GetRequiredService<ClubDb>(), app.Environment.IsDevelopment());

app.UseCors();
app.UseExceptionHandler(errorApp => errorApp.Run(async context =>
{
    var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
    var (status, message) = exception switch
    {
        ApiError error => (error.Status, error.Message),
        SqliteException { SqliteErrorCode: 5 or 6 } => (409, "База занята. Повторите запрос."),
        _ => (500, "Не удалось выполнить запрос.")
    };
    context.Response.StatusCode = status;
    await context.Response.WriteAsJsonAsync(new { error = message });
}));
app.UseStatusCodePages(async context =>
{
    var response = context.HttpContext.Response;
    var message = response.StatusCode switch
    {
        401 => "Войдите в аккаунт.",
        403 => "Недостаточно прав.",
        404 => "Ресурс не найден.",
        _ => "Запрос не выполнен."
    };
    await response.WriteAsJsonAsync(new { error = message });
});
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health");
await app.RunAsync();

static string LoadLocalSigningKey(string contentRoot)
{
    var path = Path.Combine(contentRoot, ".jwt-key");
    if (File.Exists(path)) return File.ReadAllText(path);

    var key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
    var temporaryPath = path + "." + Guid.NewGuid().ToString("N");
    try
    {
        var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
        if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        using (var writer = new StreamWriter(new FileStream(temporaryPath, options)))
            writer.Write(key);

        try { File.Move(temporaryPath, path); }
        catch (IOException) when (File.Exists(path)) { return File.ReadAllText(path); }
        return key;
    }
    finally { File.Delete(temporaryPath); }
}

sealed class SqliteHealthCheck(ClubDb db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken)
    {
        await db.Computers.AnyAsync(cancellationToken);
        return HealthCheckResult.Healthy();
    }
}
