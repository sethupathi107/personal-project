package com.example.Code.Architect.entity;

import jakarta.persistence.*;
import java.time.Instant;

/** A reusable project template. ownerId == null means a built-in template visible to everyone. */
@Entity
@Table(name = "project_templates")
public class ProjectTemplate {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long ownerId;

    @Column(nullable = false)
    private String name;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(length = 60)
    private String category;

    // Newline-separated feature list.
    @Column(columnDefinition = "TEXT")
    private String features;

    private String projectType;
    private String architecture;
    private String frontendFramework;
    private String backendFramework;
    private String databaseType;
    private String sourceProjectName;
    private Integer fileCount = 0;
    private Instant createdAt = Instant.now();

    public Long getId() { return id; }
    public Long getOwnerId() { return ownerId; }
    public void setOwnerId(Long ownerId) { this.ownerId = ownerId; }
    public boolean isBuiltIn() { return ownerId == null; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getFeatures() { return features; }
    public void setFeatures(String features) { this.features = features; }
    public String getProjectType() { return projectType; }
    public void setProjectType(String projectType) { this.projectType = projectType; }
    public String getArchitecture() { return architecture; }
    public void setArchitecture(String architecture) { this.architecture = architecture; }
    public String getFrontendFramework() { return frontendFramework; }
    public void setFrontendFramework(String frontendFramework) { this.frontendFramework = frontendFramework; }
    public String getBackendFramework() { return backendFramework; }
    public void setBackendFramework(String backendFramework) { this.backendFramework = backendFramework; }
    public String getDatabaseType() { return databaseType; }
    public void setDatabaseType(String databaseType) { this.databaseType = databaseType; }
    public String getSourceProjectName() { return sourceProjectName; }
    public void setSourceProjectName(String sourceProjectName) { this.sourceProjectName = sourceProjectName; }
    public Integer getFileCount() { return fileCount; }
    public void setFileCount(Integer fileCount) { this.fileCount = fileCount; }
    public Instant getCreatedAt() { return createdAt; }
}
