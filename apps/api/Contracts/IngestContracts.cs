namespace Egglytics.Api.Contracts;

public sealed record StartSessionRequest(
    string? UserId,
    string? Url,
    int? ViewportWidth,
    int? ViewportHeight,
    Dictionary<string, object?>? Metadata);

public sealed record StartSessionResponse(Guid SessionId);

public sealed record IngestEventsResponse(Guid ChunkId, long Seq);

