using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Amazon.S3.Util;
using Microsoft.Extensions.Options;

namespace Egglytics.Api.Storage;

public sealed class S3ReplayChunkStore : IReplayChunkStore
{
    private readonly S3Options _options;
    private readonly IAmazonS3 _s3;

    public S3ReplayChunkStore(IOptions<S3Options> options)
    {
        _options = options.Value;

        var creds = new BasicAWSCredentials(_options.AccessKey, _options.SecretKey);
        var isHttp = _options.Endpoint.StartsWith("http://", StringComparison.OrdinalIgnoreCase);
        var cfg = new AmazonS3Config
        {
            ServiceURL = _options.Endpoint,
            ForcePathStyle = true,
            UseHttp = isHttp,
        };

        _s3 = new AmazonS3Client(creds, cfg);
    }

    public async Task EnsureBucketAsync(CancellationToken ct)
    {
        if (!await AmazonS3Util.DoesS3BucketExistV2Async(_s3, _options.Bucket))
        {
            await _s3.PutBucketAsync(new PutBucketRequest
            {
                BucketName = _options.Bucket,
            }, ct);
        }
    }

    public Task<string> GetObjectKey(Guid sessionId, Guid chunkId)
        => Task.FromResult($"sessions/{sessionId:D}/{chunkId:D}.json.gz");

    public async Task PutChunkAsync(
        Guid sessionId,
        Guid chunkId,
        Stream body,
        string contentType,
        string contentEncoding,
        CancellationToken ct)
    {
        var key = await GetObjectKey(sessionId, chunkId);

        var req = new PutObjectRequest
        {
            BucketName = _options.Bucket,
            Key = key,
            InputStream = body,
            AutoCloseStream = false,
            ContentType = contentType,
            UseChunkEncoding = false,
            Headers =
            {
                ContentEncoding = contentEncoding,
            },
        };

        await _s3.PutObjectAsync(req, ct);
    }

    public Task<Uri> GetPresignedGetUrlAsync(string objectKey, TimeSpan expiresIn)
    {
        var req = new GetPreSignedUrlRequest
        {
            BucketName = _options.Bucket,
            Key = objectKey,
            Expires = DateTime.UtcNow.Add(expiresIn),
            Verb = HttpVerb.GET,
        };

        var url = _s3.GetPreSignedURL(req);
        return Task.FromResult(new Uri(url));
    }

    public async Task<Stream> OpenReadAsync(string objectKey, CancellationToken ct)
    {
        var res = await _s3.GetObjectAsync(new GetObjectRequest
        {
            BucketName = _options.Bucket,
            Key = objectKey
        }, ct);

        // Caller disposes the returned stream.
        return res.ResponseStream;
    }
}

