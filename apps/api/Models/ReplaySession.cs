namespace Egglytics.Api.Models;

public sealed class ReplaySession
{
    public Guid Id { get; set; }
    public Guid ProjectId { get; set; }

    public string? UserId { get; set; }
    public string? Url { get; set; }
    public string? UserAgent { get; set; }
    public int? ViewportWidth { get; set; }
    public int? ViewportHeight { get; set; }
    public string? MetadataJson { get; set; }

    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? EndedAt { get; set; }

    public Project? Project { get; set; }
    public List<ReplaySessionChunk> Chunks { get; set; } = new();
}

