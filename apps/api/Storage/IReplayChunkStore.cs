namespace Egglytics.Api.Storage;

public interface IReplayChunkStore
{
    Task EnsureBucketAsync(CancellationToken ct);

    Task PutChunkAsync(
        Guid sessionId,
        Guid chunkId,
        Stream body,
        string contentType,
        string contentEncoding,
        CancellationToken ct);

    Task<string> GetObjectKey(Guid sessionId, Guid chunkId);
    Task<Uri> GetPresignedGetUrlAsync(string objectKey, TimeSpan expiresIn);

    Task<Stream> OpenReadAsync(string objectKey, CancellationToken ct);
}

