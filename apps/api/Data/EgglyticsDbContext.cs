using Egglytics.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Egglytics.Api.Data;

public sealed class EgglyticsDbContext : DbContext
{
    public EgglyticsDbContext(DbContextOptions<EgglyticsDbContext> options) : base(options) { }

    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectApiKey> ProjectApiKeys => Set<ProjectApiKey>();
    public DbSet<ReplaySession> Sessions => Set<ReplaySession>();
    public DbSet<ReplaySessionChunk> SessionChunks => Set<ReplaySessionChunk>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Project>(b =>
        {
            b.ToTable("projects");
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(200).IsRequired();
            b.Property(x => x.CreatedAt).IsRequired();
        });

        modelBuilder.Entity<ProjectApiKey>(b =>
        {
            b.ToTable("project_api_keys");
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(200).IsRequired();
            b.Property(x => x.KeyHash).HasMaxLength(200).IsRequired();
            b.Property(x => x.CreatedAt).IsRequired();
            b.HasIndex(x => x.KeyHash).IsUnique();
            b.HasOne(x => x.Project)
                .WithMany(x => x.ApiKeys)
                .HasForeignKey(x => x.ProjectId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ReplaySession>(b =>
        {
            b.ToTable("sessions");
            b.HasKey(x => x.Id);
            b.Property(x => x.StartedAt).IsRequired();
            b.Property(x => x.Url).HasMaxLength(2000);
            b.Property(x => x.UserAgent).HasMaxLength(2000);
            b.Property(x => x.UserId).HasMaxLength(200);
            b.Property(x => x.MetadataJson).HasColumnType("jsonb");
            b.HasIndex(x => new { x.ProjectId, x.StartedAt });
            b.HasOne(x => x.Project)
                .WithMany()
                .HasForeignKey(x => x.ProjectId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ReplaySessionChunk>(b =>
        {
            b.ToTable("session_chunks");
            b.HasKey(x => x.Id);
            b.Property(x => x.ObjectKey).HasMaxLength(1024).IsRequired();
            b.Property(x => x.ContentEncoding).HasMaxLength(50).IsRequired();
            b.Property(x => x.ContentType).HasMaxLength(100).IsRequired();
            b.Property(x => x.ReceivedAt).IsRequired();
            b.HasIndex(x => new { x.SessionId, x.Seq }).IsUnique();
            b.HasOne(x => x.Session)
                .WithMany(x => x.Chunks)
                .HasForeignKey(x => x.SessionId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}

