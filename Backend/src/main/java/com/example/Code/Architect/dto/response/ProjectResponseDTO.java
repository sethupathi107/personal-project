package com.example.Code.Architect.dto.response;

import com.example.Code.Architect.entity.Project;
import com.fasterxml.jackson.annotation.JsonFormat;

import java.time.Instant;

public class ProjectResponseDTO {

    private Long id;
    private String name;
    private String description;

    private String status;
    private String githubStatus;
    private String vercelStatus;

    private String failedStage;
    private String failureMessage;

    private String githubUrl;
    private String liveUrl;

    // Required by ManageVercel.jsx to restore deployment details after reload.
    private String vercelDeploymentId;

    @JsonFormat(
        pattern = "yyyy-MM-dd HH:mm:ss",
        timezone = "Asia/Kolkata"
    )
    private Instant createdAt;

    // Linked Render backend service (Backend Integration), null when not linked.
    private String renderServiceId;
    private String renderServiceName;
    private String renderServiceUrl;

    // OWNER, EDITOR or VIEWER for the requesting user.
    private String role = "OWNER";

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public ProjectResponseDTO() {
    }

    public static ProjectResponseDTO fromEntity(Project project) {

        ProjectResponseDTO dto = new ProjectResponseDTO();

        dto.id = project.getId();
        dto.name = project.getName();
        dto.description = project.getDescription();

        dto.status = project.getStatus();
        dto.githubStatus = project.getGithubStatus();
        dto.vercelStatus = project.getVercelStatus();

        dto.failedStage = project.getFailedStage();
        dto.failureMessage = project.getFailureMessage();

        dto.githubUrl = project.getGithubUrl();
        dto.liveUrl = project.getLiveUrl();
        dto.vercelDeploymentId = project.getVercelDeploymentId();

        dto.createdAt = project.getCreatedAt();

        dto.renderServiceId = project.getRenderServiceId();
        dto.renderServiceName = project.getRenderServiceName();
        dto.renderServiceUrl = project.getRenderServiceUrl();

        return dto;
    }

    public String getRenderServiceId() { return renderServiceId; }
    public String getRenderServiceName() { return renderServiceName; }
    public String getRenderServiceUrl() { return renderServiceUrl; }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public String getDescription() {
        return description;
    }

    public String getStatus() {
        return status;
    }

    public String getGithubStatus() {
        return githubStatus;
    }

    public String getVercelStatus() {
        return vercelStatus;
    }

    public String getFailedStage() {
        return failedStage;
    }

    public String getFailureMessage() {
        return failureMessage;
    }

    public String getGithubUrl() {
        return githubUrl;
    }

    public String getLiveUrl() {
        return liveUrl;
    }

    public String getVercelDeploymentId() {
        return vercelDeploymentId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
