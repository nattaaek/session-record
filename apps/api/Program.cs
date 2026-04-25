using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<Egglytics.Api.Storage.S3Options>(builder.Configuration.GetSection("S3"));

builder.Services.AddDbContext<Egglytics.Api.Data.EgglyticsDbContext>(opt =>
{
    var cs = builder.Configuration.GetConnectionString("Default");
    opt.UseNpgsql(cs);
});

builder.Services.AddSingleton<Egglytics.Api.Storage.IReplayChunkStore, Egglytics.Api.Storage.S3ReplayChunkStore>();

// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<Egglytics.Api.Data.EgglyticsDbContext>();
    await db.Database.EnsureCreatedAsync();

    var store = scope.ServiceProvider.GetRequiredService<Egglytics.Api.Storage.IReplayChunkStore>();
    await store.EnsureBucketAsync(CancellationToken.None);
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.MapGet("/healthz", () => Results.Ok(new { ok = true }))
    .WithName("Healthz")
    .WithOpenApi();

app.Run();
