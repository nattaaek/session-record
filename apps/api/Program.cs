using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Egglytics.Api.Auth;
using Egglytics.Api.Contracts;
using Egglytics.Api.Data;
using Egglytics.Api.Models;
using Egglytics.Api.Storage;
using Microsoft.Extensions.Options;

static string? ResolvePostgresConnectionString(IConfiguration configuration)
{
    var cs = configuration.GetConnectionString("Default");
    if (!string.IsNullOrWhiteSpace(cs))
        return cs;

    cs = configuration["EGGLYTICS_DATABASE_URL"];
    if (!string.IsNullOrWhiteSpace(cs))
        return cs;

    cs = configuration["DATABASE_URL"];
    return string.IsNullOrWhiteSpace(cs) ? null : cs;
}

var builder = WebApplication.CreateBuilder(args);

if (builder.Environment.IsDevelopment())
{
    // AWS SDK for .NET v4 reads endpoint discovery and S3Express toggles from env.
    // S3-compatible servers (RustFS/MinIO) do not support these AWS-specific features.
    Environment.SetEnvironmentVariable("AWS_ENABLE_ENDPOINT_DISCOVERY", "false");
    Environment.SetEnvironmentVariable("AWS_S3_DISABLE_EXPRESS_SESSION_AUTH", "true");
    Environment.SetEnvironmentVariable("AWS_S3_DISABLE_MULTIREGION_ACCESS_POINTS", "true");
}

builder.Services.AddSingleton<ApiKeyService>();
builder.Services.Configure<S3Options>(builder.Configuration.GetSection("S3"));

var pgConn = ResolvePostgresConnectionString(builder.Configuration);
if (builder.Environment.IsProduction() && string.IsNullOrWhiteSpace(pgConn))
{
    throw new InvalidOperationException(
        """
        Production has no PostgreSQL connection string in configuration.
        Set one of these on the workload:
          - ConnectionStrings__Default="<full Npgsql connection string>"
          - EGGLYTICS_DATABASE_URL="<same string>"
          - DATABASE_URL="<same string>"
        Use double underscore in env names (ConnectionStrings__Default), not a colon.
        appsettings.Development.json is not loaded when ASPNETCORE_ENVIRONMENT=Production.
        """);
}

builder.Services.AddDbContext<EgglyticsDbContext>(opt =>
{
    opt.UseNpgsql(pgConn);
});

builder.Services.AddSingleton<IReplayChunkStore, S3ReplayChunkStore>();

builder.Services.AddCors(opt =>
{
    opt.AddDefaultPolicy(p =>
    {
        p
            .WithOrigins(
                "http://localhost:5173",
                "http://localhost:5174",
                "http://127.0.0.1:5173",
                "http://127.0.0.1:5174")
            .AllowAnyHeader()
            .AllowAnyMethod();
    });

    opt.AddPolicy("ingest", p =>
    {
        p
            .AllowAnyHeader()
            .AllowAnyMethod()
            .SetIsOriginAllowed(_ => true)
            .AllowCredentials();
    });
});

// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<EgglyticsDbContext>();
    var cfg = scope.ServiceProvider.GetRequiredService<IConfiguration>();
    var skipDbInit =
        cfg.GetValue<bool>("SkipDbInit")
        || string.Equals(Environment.GetEnvironmentVariable("SKIP_DB_INIT"), "true", StringComparison.OrdinalIgnoreCase);
    var ensureCreated = !app.Environment.IsProduction() && !skipDbInit;

    if (ensureCreated)
    {
        await db.Database.EnsureCreatedAsync();
    }
    else
    {
        app.Logger.LogInformation(
            "Skipping EF EnsureCreated (Production or SkipDbInit/SKIP_DB_INIT); schema should come from migrations.");
    }

    var s3 = scope.ServiceProvider.GetRequiredService<IOptions<S3Options>>().Value;
    app.Logger.LogInformation("S3 config: endpoint={Endpoint} bucket={Bucket} region={Region} accessKey={AccessKey}",
        s3.Endpoint, s3.Bucket, s3.Region, s3.AccessKey);

    // For local dev, don't crash the whole API if S3/MinIO isn't running yet.
    // In production, you typically provision buckets separately.
    try
    {
        var store = scope.ServiceProvider.GetRequiredService<IReplayChunkStore>();
        await store.EnsureBucketAsync(CancellationToken.None);
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex, "S3 bucket ensure failed. Start MinIO/S3 or fix S3 config to enable replay storage.");
    }
}

if (app.Environment.IsDevelopment())
{
    app.UseDeveloperExceptionPage();
}
else
{
    app.UseExceptionHandler(errorApp =>
    {
        errorApp.Run(async context =>
        {
            var feature = context.Features.Get<IExceptionHandlerFeature>();
            var ex = feature?.Error;
            var traceId = context.TraceIdentifier;
            var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("HttpUnhandled");
            if (ex is null)
            {
                logger.LogError(
                    "Unhandled exception (no error on IExceptionHandlerFeature) for {Method} {Path} (traceId: {TraceId})",
                    context.Request.Method,
                    context.Request.Path,
                    traceId);
                context.Response.StatusCode = StatusCodes.Status500InternalServerError;
                return;
            }

            var root = ex;
            while (root.InnerException is not null)
            {
                root = root.InnerException;
            }

            logger.LogError(ex,
                "Unhandled {Method} {Path} (traceId: {TraceId}): {ExceptionType}: {Message}. Root: {RootExceptionType}: {RootMessage}",
                context.Request.Method,
                context.Request.Path,
                traceId,
                ex.GetType().FullName,
                ex.Message,
                root.GetType().FullName,
                root.Message);

            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            context.Response.ContentType = "application/json; charset=utf-8";
            await context.Response.WriteAsJsonAsync(new
            {
                error = "Internal server error",
                traceId,
                exceptionType = ex.GetType().FullName,
                message = ex.Message
            });
        });
    });
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors();

app.MapGet("/healthz", () => Results.Ok(new { ok = true }))
    .WithName("Healthz")
    .WithOpenApi();

// Admin-like endpoints (no auth yet; will be secured later)
app.MapGet("/api/projects", async (EgglyticsDbContext db) =>
{
    var rows = await db.Projects
        .OrderByDescending(p => p.CreatedAt)
        .Select(p => new { id = p.Id, name = p.Name, createdAt = p.CreatedAt })
        .ToListAsync();
    return Results.Ok(rows);
})
.WithOpenApi();

app.MapPost("/api/projects", async (EgglyticsDbContext db, ProjectCreateRequest req) =>
{
    var p = new Project { Id = Guid.NewGuid(), Name = req.Name };
    db.Projects.Add(p);
    await db.SaveChangesAsync();
    return Results.Ok(new { projectId = p.Id });
})
.WithOpenApi();

app.MapPost("/api/projects/{projectId:guid}/keys", async (EgglyticsDbContext db, ApiKeyService keys, Guid projectId, CreateApiKeyRequest req) =>
{
    var project = await db.Projects.FindAsync(projectId);
    if (project is null) return Results.NotFound();

    var raw = keys.GenerateRawKey();
    var hash = keys.HashKey(raw);
    var apiKey = new ProjectApiKey
    {
        Id = Guid.NewGuid(),
        ProjectId = projectId,
        Name = req.Name,
        KeyHash = hash
    };
    db.ProjectApiKeys.Add(apiKey);
    await db.SaveChangesAsync();

    return Results.Ok(new { apiKey = raw, apiKeyId = apiKey.Id });
})
.WithOpenApi();

// Ingest endpoints (called by tracked sites)
app.MapPost("/api/ingest/sessions/start", async (HttpRequest http, EgglyticsDbContext db, ApiKeyService keys, StartSessionRequest req) =>
{
    if (!http.Headers.TryGetValue("x-egglytics-key", out var provided) || string.IsNullOrWhiteSpace(provided))
        return Results.Unauthorized();

    var hash = keys.HashKey(provided!);
    var key = await db.ProjectApiKeys
        .Where(k => k.KeyHash == hash && k.RevokedAt == null)
        .FirstOrDefaultAsync();
    if (key is null) return Results.Unauthorized();

    var ua = http.Headers.UserAgent.ToString();

    var session = new ReplaySession
    {
        Id = Guid.NewGuid(),
        ProjectId = key.ProjectId,
        UserId = req.UserId,
        Url = req.Url,
        UserAgent = ua,
        ViewportWidth = req.ViewportWidth,
        ViewportHeight = req.ViewportHeight,
        MetadataJson = req.Metadata is null ? null : JsonSerializer.Serialize(req.Metadata),
        StartedAt = DateTimeOffset.UtcNow
    };

    db.Sessions.Add(session);
    await db.SaveChangesAsync();
    return Results.Ok(new StartSessionResponse(session.Id));
})
.RequireCors("ingest")
.WithOpenApi();

app.MapPost("/api/ingest/sessions/{sessionId:guid}/events", async (
    HttpRequest http,
    EgglyticsDbContext db,
    ApiKeyService keys,
    IReplayChunkStore store,
    Guid sessionId,
    CancellationToken ct) =>
{
    if (!http.Headers.TryGetValue("x-egglytics-key", out var provided) || string.IsNullOrWhiteSpace(provided))
        return Results.Unauthorized();

    var hash = keys.HashKey(provided!);
    var key = await db.ProjectApiKeys
        .Where(k => k.KeyHash == hash && k.RevokedAt == null)
        .FirstOrDefaultAsync(ct);
    if (key is null) return Results.Unauthorized();

    var session = await db.Sessions.Where(s => s.Id == sessionId && s.ProjectId == key.ProjectId).FirstOrDefaultAsync(ct);
    if (session is null) return Results.NotFound();

    if (http.ContentLength is > 10_000_000) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);

    var contentEncoding = http.Headers.ContentEncoding.ToString();
    var chunkId = Guid.NewGuid();

    await using var mem = new MemoryStream();
    if (contentEncoding.Contains("gzip", StringComparison.OrdinalIgnoreCase))
    {
        await http.Body.CopyToAsync(mem, ct);
    }
    else
    {
        // store gzip by default for consistency
        await using var gz = new GZipStream(mem, CompressionLevel.SmallestSize, leaveOpen: true);
        await http.Body.CopyToAsync(gz, ct);
        await gz.FlushAsync(ct);
    }

    mem.Position = 0;

    var currentMax = await db.SessionChunks
        .Where(c => c.SessionId == sessionId)
        .MaxAsync(c => (long?)c.Seq, ct);
    var seq = (currentMax ?? -1) + 1;

    await store.PutChunkAsync(sessionId, chunkId, mem, "application/json", "gzip", ct);
    var objectKey = await store.GetObjectKey(sessionId, chunkId);

    db.SessionChunks.Add(new ReplaySessionChunk
    {
        Id = chunkId,
        SessionId = sessionId,
        Seq = seq,
        ObjectKey = objectKey,
        ContentType = "application/json",
        ContentEncoding = "gzip",
        ByteLength = mem.Length,
        ReceivedAt = DateTimeOffset.UtcNow
    });
    await db.SaveChangesAsync(ct);

    return Results.Ok(new IngestEventsResponse(chunkId, seq));
})
.RequireCors("ingest")
.WithOpenApi();

// Playback endpoints (called by dashboard)
app.MapGet("/api/projects/{projectId:guid}/sessions", async (EgglyticsDbContext db, Guid projectId) =>
{
    var sessions = await db.Sessions
        .Where(s => s.ProjectId == projectId)
        .OrderByDescending(s => s.StartedAt)
        .Take(200)
        .Select(s => new
        {
            id = s.Id,
            startedAt = s.StartedAt,
            url = s.Url,
            userId = s.UserId,
            viewportWidth = s.ViewportWidth,
            viewportHeight = s.ViewportHeight
        })
        .ToListAsync();

    return Results.Ok(sessions);
})
.WithOpenApi();

app.MapGet("/api/sessions/{sessionId:guid}", async (EgglyticsDbContext db, Guid sessionId) =>
{
    var s = await db.Sessions.Where(x => x.Id == sessionId)
        .Select(x => new
        {
            id = x.Id,
            projectId = x.ProjectId,
            startedAt = x.StartedAt,
            endedAt = x.EndedAt,
            url = x.Url,
            userId = x.UserId,
            userAgent = x.UserAgent,
            viewportWidth = x.ViewportWidth,
            viewportHeight = x.ViewportHeight,
            metadata = x.MetadataJson
        })
        .FirstOrDefaultAsync();

    return s is null ? Results.NotFound() : Results.Ok(s);
})
.WithOpenApi();

app.MapGet("/api/sessions/{sessionId:guid}/events", async (EgglyticsDbContext db, IReplayChunkStore store, Guid sessionId, CancellationToken ct) =>
{
    var chunks = await db.SessionChunks
        .Where(c => c.SessionId == sessionId)
        .OrderBy(c => c.Seq)
        .Select(c => new { c.ObjectKey })
        .ToListAsync(ct);

    var allEvents = new List<JsonElement>(capacity: 10_000);

    foreach (var chunk in chunks)
    {
        await using var s3 = await store.OpenReadAsync(chunk.ObjectKey, ct);
        await using var gz = new GZipStream(s3, CompressionMode.Decompress, leaveOpen: false);
        using var doc = await JsonDocument.ParseAsync(gz, cancellationToken: ct);

        if (!doc.RootElement.TryGetProperty("events", out var eventsEl) || eventsEl.ValueKind != JsonValueKind.Array)
            continue;

        foreach (var ev in eventsEl.EnumerateArray())
            allEvents.Add(ev.Clone());
    }

    var payload = JsonSerializer.Serialize(new { v = 1, events = allEvents });
    return Results.Text(payload, "application/json", Encoding.UTF8);
})
.WithOpenApi();

app.Run();
