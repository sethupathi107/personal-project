package com.example.Code.Architect.entity;

import jakarta.persistence.*;
import java.time.Instant;

/** One provider deployment (Vercel or Render). (platform, deploymentId) is unique, so syncs never duplicate. */
@Entity
@Table(name = "deployment_records",
        uniqueConstraints = @UniqueConstraint(columnNames = {"platform", "deployment_id"}),
        indexes = @Index(columnList = "project_id"))
public class DeploymentRecord {

    public static final String VERCEL = "VERCEL";
    public static final String RENDER = "RENDER";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    private Long triggeredByUserId;

    @Column(nullable = false, length = 10)
    private String platform;

    @Column(name = "deployment_id", nullable = false, length = 100)
    private String deploymentId;

    @Column(length = 500)
    private String url;

    @Column(length = 40)
    private String status;

    private String branch;

    @Column(length = 64)
    private String commitSha;

    @Column(columnDefinition = "TEXT")
    private String commitMessage;

    @Column(columnDefinition = "TEXT")
    private String errorMessage;

    /** Provider creation time when known, else first time we saw it. */
    private Instant createdAt = Instant.now();

    private Instant updatedAt = Instant.now();

    @PreUpdate
    protected void onUpdate() { this.updatedAt = Instant.now(); }

    public Long getId() { return id; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getTriggeredByUserId() { return triggeredByUserId; }
    public void setTriggeredByUserId(Long triggeredByUserId) { this.triggeredByUserId = triggeredByUserId; }
    public String getPlatform() { return platform; }
    public void setPlatform(String platform) { this.platform = platform; }
    public String getDeploymentId() { return deploymentId; }
    public void setDeploymentId(String deploymentId) { this.deploymentId = deploymentId; }
    public String getUrl() { return url; }
    public void setUrl(String url) { this.url = url; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getBranch() { return branch; }
    public void setBranch(String branch) { this.branch = branch; }
    public String getCommitSha() { return commitSha; }
    public void setCommitSha(String commitSha) { this.commitSha = commitSha; }
    public String getCommitMessage() { return commitMessage; }
    public void setCommitMessage(String commitMessage) { this.commitMessage = commitMessage; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
