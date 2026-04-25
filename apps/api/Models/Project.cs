namespace Egglytics.Api.Models;

public sealed class Project
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<ProjectApiKey> ApiKeys { get; set; } = new();
}

