namespace Egglytics.Api.Models;

public sealed class ReplaySessionChunk
{
    public Guid Id { get; set; }
    public Guid SessionId { get; set; }

    public long Seq { get; set; }
    public DateTimeOffset ReceivedAt { get; set; } = DateTimeOffset.UtcNow;

    public required string ObjectKey { get; set; }
    public required string ContentEncoding { get; set; } // e.g. "gzip"
    public required string ContentType { get; set; } // e.g. "application/json"
    public long? ByteLength { get; set; }

    public ReplaySession? Session { get; set; }
}

