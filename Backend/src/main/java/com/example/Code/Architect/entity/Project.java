
package com.example.Code.Architect.entity;

import jakarta.persistence.*;
import java.time.Instant;

import com.example.Code.Architect.constants.ProjectStatus;

@Entity
@Table(name = "projects")
public class Project {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long userId;

    private String name;

    @Column(columnDefinition = "TEXT")
    private String description;

    // Overall project lifecycle status
    @Column(length = 30)
    private String status = ProjectStatus.PENDING;

    // GitHub integration status
    @Column(length = 30)
    private String githubStatus = ProjectStatus.GITHUB_NOT_CONNECTED;

    // Vercel integration status
    @Column(length = 30)
    private String vercelStatus = ProjectStatus.VERCEL_NOT_DEPLOYED;

    private String githubUrl;

    private String liveUrl;

    private String vercelDeploymentId;

    // Generation tracking
    private Integer generationProgress = 0;

    private String generationStage = "NOT_STARTED";

    private Integer totalFiles = 0;

    private Integer generatedFiles = 0;

    @Column(columnDefinition = "TEXT")
    private String generationMessage;

    // Failure tracking
    @Column(length = 50)
    private String failedStage;

    @Column(columnDefinition = "TEXT")
    private String failureMessage;

    // Linked Render service (Backend Integration). All nullable.
    private String renderServiceId;
    private String renderServiceName;
    private String renderServiceUrl;
    private String renderOwnerId;

    private Instant createdAt = Instant.now();

    private Instant updatedAt = Instant.now();

    public Project() {
    }

    public Project(Long userId, String name, String description) {
        this.userId = userId;
        this.name = name;
        this.description = description;

        this.status = ProjectStatus.PENDING;
        this.githubStatus = ProjectStatus.GITHUB_NOT_CONNECTED;
        this.vercelStatus = ProjectStatus.VERCEL_NOT_DEPLOYED;
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
        this.updatedAt = Instant.now();
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getUserId() {
        return userId;
    }

    public void setUserId(Long userId) {
        this.userId = userId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    // Normalize overall project status
    public String getStatus() {
        return normalizeProjectStatus(status);
    }

    public void setStatus(String status) {
        this.status = normalizeProjectStatus(status);
    }

    private String normalizeProjectStatus(String value) {

        if (value == null || value.isBlank()) {
            return ProjectStatus.PENDING;
        }

        String normalized = value.trim()
                .toUpperCase()
                .replace('-', '_')
                .replace(' ', '_');

        return switch (normalized) {

            case "CREATED", "GENERATING",
                 "IN_PROGRESS", "PROCESSING",
                 "PUSHING", "DEPLOYING" ->
                    ProjectStatus.PENDING;

            case "READY", "COMPLETED",
                 "COMPLETE", "SUCCESS",
                 "SUCCESSFUL" ->
                    ProjectStatus.GENERATED;

            case "ERROR" ->
                    ProjectStatus.FAILED;

            case "PENDING" ->
                    ProjectStatus.PENDING;

            case "GENERATED" ->
                    ProjectStatus.GENERATED;

            case "PUSHED" ->
                    ProjectStatus.PUSHED;

            case "DEPLOYED" ->
                    ProjectStatus.DEPLOYED;

            case "FAILED" ->
                    ProjectStatus.FAILED;

            default ->
                    ProjectStatus.PENDING;
        };
    }

    public String getGithubStatus() {
        return githubStatus;
    }

    public void setGithubStatus(String githubStatus) {
        this.githubStatus = githubStatus;
    }

    public String getVercelStatus() {
        return vercelStatus;
    }

    public void setVercelStatus(String vercelStatus) {
        this.vercelStatus = vercelStatus;
    }

    public String getGithubUrl() {
        return githubUrl;
    }

    public void setGithubUrl(String githubUrl) {
        this.githubUrl = githubUrl;
    }

    public String getLiveUrl() {
        return liveUrl;
    }

    public void setLiveUrl(String liveUrl) {
        this.liveUrl = liveUrl;
    }

    public String getVercelDeploymentId() {
        return vercelDeploymentId;
    }

    public void setVercelDeploymentId(String vercelDeploymentId) {
        this.vercelDeploymentId = vercelDeploymentId;
    }

    public Integer getGenerationProgress() {
        return generationProgress;
    }

    public void setGenerationProgress(Integer generationProgress) {
        this.generationProgress = generationProgress;
    }

    public String getGenerationStage() {
        return generationStage;
    }

    public void setGenerationStage(String generationStage) {
        this.generationStage = generationStage;
    }

    public Integer getTotalFiles() {
        return totalFiles;
    }

    public void setTotalFiles(Integer totalFiles) {
        this.totalFiles = totalFiles;
    }

    public Integer getGeneratedFiles() {
        return generatedFiles;
    }

    public void setGeneratedFiles(Integer generatedFiles) {
        this.generatedFiles = generatedFiles;
    }

    public String getGenerationMessage() {
        return generationMessage;
    }

    public void setGenerationMessage(String generationMessage) {
        this.generationMessage = generationMessage;
    }

    public String getFailedStage() {
        return failedStage;
    }

    public void setFailedStage(String failedStage) {
        this.failedStage = failedStage;
    }

    public String getFailureMessage() {
        return failureMessage;
    }

    public void setFailureMessage(String failureMessage) {
        this.failureMessage = failureMessage;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public String getRenderServiceId() { return renderServiceId; }
    public void setRenderServiceId(String renderServiceId) { this.renderServiceId = renderServiceId; }
    public String getRenderServiceName() { return renderServiceName; }
    public void setRenderServiceName(String renderServiceName) { this.renderServiceName = renderServiceName; }
    public String getRenderServiceUrl() { return renderServiceUrl; }
    public void setRenderServiceUrl(String renderServiceUrl) { this.renderServiceUrl = renderServiceUrl; }
    public String getRenderOwnerId() { return renderOwnerId; }
    public void setRenderOwnerId(String renderOwnerId) { this.renderOwnerId = renderOwnerId; }
}
