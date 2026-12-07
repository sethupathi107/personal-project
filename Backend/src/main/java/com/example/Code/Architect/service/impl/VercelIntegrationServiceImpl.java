
package com.example.Code.Architect.service.impl;

import com.example.Code.Architect.entity.DeploymentRecord;
import com.example.Code.Architect.service.DeploymentRecordService;

import com.example.Code.Architect.constants.ProjectStatus;
import com.example.Code.Architect.dto.request.VercelDeployRequest;
import com.example.Code.Architect.dto.request.VercelStatusRequest;
import com.example.Code.Architect.dto.response.VercelDeploymentResponse;
import com.example.Code.Architect.entity.GeneratedFile;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.exception.ResourceNotFoundException;
import com.example.Code.Architect.repository.GeneratedFileRepository;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import com.example.Code.Architect.service.UserCredentialsService;
import com.example.Code.Architect.service.VercelIntegrationService;


import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.LinkedHashMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class VercelIntegrationServiceImpl
        implements VercelIntegrationService {

    private final ProjectRepository projectRepository;
    private final GeneratedFileRepository generatedFileRepository;
    private final CurrentUserProvider currentUserProvider;
    private final UserCredentialsService credentialsService;
    private final RestClient restClient;
    private final RestClient githubClient;
    private final com.example.Code.Architect.service.DeploymentAlertService alertService;
    private final com.example.Code.Architect.service.DeploymentRecordService recordService;

    public VercelIntegrationServiceImpl(
            ProjectRepository projectRepository,
            GeneratedFileRepository generatedFileRepository,
            CurrentUserProvider currentUserProvider,
            UserCredentialsService credentialsService,
            com.example.Code.Architect.service.DeploymentAlertService alertService,
            com.example.Code.Architect.service.DeploymentRecordService recordService) {

        this.alertService = alertService;
        this.recordService = recordService;
        this.projectRepository = projectRepository;
        this.generatedFileRepository = generatedFileRepository;
        this.currentUserProvider = currentUserProvider;
        this.credentialsService = credentialsService;

        this.restClient = RestClient.builder()
                .baseUrl("https://api.vercel.com")
                .build();

        this.githubClient = RestClient.builder()
                .baseUrl("https://api.github.com")
                .defaultHeader("Accept", "application/vnd.github+json")
                .defaultHeader("X-GitHub-Api-Version", "2022-11-28")
                .build();
    }

    // =========================================================
    // DEPLOY PROJECT
    // =========================================================

    @Override
    public VercelDeploymentResponse deployProject(
            Long projectId,
            VercelDeployRequest request) {

        Long userId = currentUserProvider.getCurrentUserId();
        Project project = getOwnedProject(projectId);

        if (project.getGithubUrl() == null || project.getGithubUrl().isBlank()
                || !ProjectStatus.GITHUB_PUSHED.equals(project.getGithubStatus())) {
            throw new IllegalStateException(
                    "Push the latest project files to GitHub before deploying to Vercel.");
        }

        if (!ProjectStatus.GENERATED.equals(project.getStatus())
                && !ProjectStatus.PUSHED.equals(project.getStatus())
                && !ProjectStatus.DEPLOYED.equals(project.getStatus())
                && !ProjectStatus.FAILED.equals(project.getStatus())) {
            throw new IllegalStateException(
                    "Project must be generated and pushed to GitHub before deployment.");
        }

        String vercelToken = credentialsService.getVercelToken(userId);
        if (vercelToken == null || vercelToken.isBlank()) {
            throw new IllegalStateException(
                    "Vercel token not found. Please connect your Vercel account.");
        }

        String githubToken = credentialsService.getGithubToken(userId);
        if (githubToken == null || githubToken.isBlank()) {
            throw new IllegalStateException(
                    "GitHub token not found. Please connect your GitHub account.");
        }

        String projectName = resolveProjectName(project, request);
        List<GeneratedFile> generatedFiles =
                generatedFileRepository.findByProjectId(projectId);

        if (generatedFiles == null || generatedFiles.isEmpty()) {
            throw new IllegalStateException(
                    "No generated files found. Generate and push the project first.");
        }

        // Reuse the frontend framework/root-directory detection already used
        // by the UI's existing deployment flow.
        Map<String, Object> projectSettings =
                buildProjectSettings(generatedFiles);

        project.setVercelStatus(ProjectStatus.VERCEL_DEPLOYING);
        project.setFailedStage(null);
        project.setFailureMessage(null);
        projectRepository.save(project);

        try {
            // Resolve the signed-in GitHub user and the repository created by
            // GitHubIntegrationServiceImpl (same project-name slug).
            String githubRepositoryName = createProjectSlug(project.getName());
            Map<String, String> githubRepository =
                    resolveGitHubRepository(githubToken, githubRepositoryName);

            String owner = githubRepository.get("owner");
            String repositoryName = githubRepository.get("name");
            String branch = githubRepository.get("defaultBranch");
            String repositoryId = githubRepository.get("repoId");
            if (repositoryId == null || repositoryId.isBlank()) {
                throw new IllegalStateException(
                        "GitHub repository ID is missing; cannot create Vercel deployment.");
            }

            // Create or reuse the Vercel project, matching the older working
            // CodeArchitect flow.
            Map<String, Object> vercelProject =
                    ensureVercelProjectExists(vercelToken, projectName);

            String vercelProjectId = getText(vercelProject, "id");
            if (vercelProjectId == null || vercelProjectId.isBlank()) {
                throw new IllegalStateException(
                        "Vercel did not return a project ID for " + projectName);
            }

            Map<String, Object> gitSource = new LinkedHashMap<>();
            gitSource.put("type", "github");
            gitSource.put("org", owner);
            gitSource.put("repo", repositoryName);
            // Keep repoId in the format expected by this Vercel API integration.
            gitSource.put("repoId", repositoryId);
            gitSource.put("ref", branch);

            Map<String, Object> deploymentRequest = new LinkedHashMap<>();
            deploymentRequest.put("name", projectName);
            deploymentRequest.put("project", vercelProjectId);
            deploymentRequest.put("gitSource", gitSource);
            deploymentRequest.put("projectSettings", projectSettings);

            if (request == null || request.isProduction()) {
                deploymentRequest.put("target", "production");
            }

            @SuppressWarnings("unchecked")
            Map<String, Object> deploymentResponse = restClient.post()
                    .uri("/v13/deployments?forceNew=1")
                    .header("Authorization", "Bearer " + vercelToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(deploymentRequest)
                    .retrieve()
                    .body(Map.class);

            if (deploymentResponse == null) {
                throw new IllegalStateException(
                        "Vercel returned an empty deployment response.");
            }

            String deploymentId = getText(deploymentResponse, "id");
            String deploymentUrl =
                    normalizeUrl(pickDeploymentUrl(deploymentResponse));
            String readyState = getText(deploymentResponse, "readyState");
            String deploymentStatus = getText(deploymentResponse, "status");

            if (deploymentId == null || deploymentId.isBlank()) {
                throw new IllegalStateException(
                        "Vercel did not return a deployment ID.");
            }

            project.setVercelDeploymentId(deploymentId);
            updateDeploymentLifecycle(project, readyState, deploymentUrl);
            projectRepository.save(project);

            recordService.record(projectId, userId, DeploymentRecord.VERCEL, deploymentId, deploymentUrl,
                    readyState != null ? readyState : deploymentStatus, branch, null, null,
                    getText(deploymentResponse, "errorMessage"),
                    DeploymentRecordService.parseTime(deploymentResponse.get("createdAt")));

            return new VercelDeploymentResponse(
                    deploymentId,
                    projectName,
                    deploymentUrl,
                    deploymentStatus,
                    readyState);

        } catch (Exception ex) {
            String message = getErrorMessage(ex);
            markDeploymentFailed(project, "VERCEL_DEPLOY", message);
            throw new IllegalStateException(
                    "Vercel GitHub deployment failed: " + message, ex);
        }
    }

    // =========================================================
    // CHECK DEPLOYMENT STATUS
    // =========================================================

    @Override
    public VercelDeploymentResponse getDeploymentStatus(
            Long projectId,
            VercelStatusRequest request) {

        Long userId = currentUserProvider.getCurrentUserId();

        Project project = getOwnedProject(projectId);

        String token = credentialsService.getVercelToken(userId);

        if (token == null || token.isBlank()) {
            throw new IllegalStateException(
                    "Vercel token not found.");
        }

        String deploymentId =
                request != null
                        && request.getDeploymentId() != null
                        && !request.getDeploymentId().isBlank()
                        ? request.getDeploymentId().trim()
                        : project.getVercelDeploymentId();

        if (deploymentId == null || deploymentId.isBlank()) {
            throw new IllegalArgumentException(
                    "This project has no Vercel deployment yet.");
        }

        if (project.getVercelDeploymentId() == null
                || !project.getVercelDeploymentId().equals(deploymentId)) {

            throw new IllegalArgumentException(
                    "This deployment does not belong to the selected project.");
        }

        try {

            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient.get()
                    .uri(
                            "/v13/deployments/{deploymentId}",
                            deploymentId)
                    .header("Authorization", "Bearer " + token)
                    .retrieve()
                    .body(Map.class);

            if (response == null) {
                throw new IllegalStateException(
                        "Vercel returned an empty status response.");
            }

            String url =
                    normalizeUrl(pickDeploymentUrl(response));

            String readyState =
                    getText(response, "readyState");

            String status =
                    getText(response, "status");

            String before = project.getVercelStatus();

            Object statusMeta = response.get("meta");
            Map<?, ?> meta = statusMeta instanceof Map<?, ?> m ? m : Map.of();
            recordService.record(projectId, userId, DeploymentRecord.VERCEL, deploymentId, url,
                    readyState != null ? readyState : status,
                    meta.get("githubCommitRef") == null ? null : String.valueOf(meta.get("githubCommitRef")),
                    meta.get("githubCommitSha") == null ? null : String.valueOf(meta.get("githubCommitSha")),
                    meta.get("githubCommitMessage") == null ? null : String.valueOf(meta.get("githubCommitMessage")),
                    getText(response, "errorMessage"),
                    DeploymentRecordService.parseTime(response.get("createdAt")));

            // Update overall and Vercel statuses.
            updateDeploymentLifecycle(
                    project,
                    readyState,
                    url);

            projectRepository.save(project);

            // Alert once, on the transition into a final state.
            String after = project.getVercelStatus();
            if (!java.util.Objects.equals(before, after)
                    && (ProjectStatus.VERCEL_DEPLOYED.equals(after) || ProjectStatus.VERCEL_FAILED.equals(after))) {
                alertService.deploymentFinished(project.getUserId(), project.getName(),
                        ProjectStatus.VERCEL_DEPLOYED.equals(after), url, project.getFailureMessage());
            }

            return new VercelDeploymentResponse(
                    getText(response, "id"),
                    getText(response, "name"),
                    url,
                    status,
                    readyState
            );

        } catch (Exception ex) {

            // Polling errors (network blips, 5xx) say nothing about the
            // deployment itself, so the stored status is left untouched.
            throw new IllegalStateException(
                    "Unable to retrieve Vercel deployment status: "
                            + getErrorMessage(ex),
                    ex);
        }
    }

    // =========================================================
    // DEPLOYMENT HISTORY & BUILD LOGS
    // =========================================================

    @Override
    public List<Map<String, Object>> listDeployments(Long projectId) {
        Project project = getOwnedProject(projectId);
        String token = requireVercelToken();

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient.get()
                    .uri("/v6/deployments?projectId={name}&limit=20",
                            createProjectSlug(project.getName()))
                    .header("Authorization", "Bearer " + token)
                    .retrieve()
                    .body(Map.class);

            Object list = response == null ? null : response.get("deployments");
            List<Map<String, Object>> result = new java.util.ArrayList<>();
            if (list instanceof List<?> items) {
                for (Object item : items) {
                    if (!(item instanceof Map<?, ?> d)) continue;
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", d.get("uid"));
                    row.put("url", normalizeUrl(d.get("url") == null ? null : String.valueOf(d.get("url"))));
                    row.put("state", d.get("state") != null ? d.get("state") : d.get("readyState"));
                    row.put("target", d.get("target"));
                    row.put("createdAt", d.get("created") != null ? d.get("created") : d.get("createdAt"));
                    Object meta = d.get("meta");
                    if (meta instanceof Map<?, ?> m) {
                        row.put("commitMessage", m.get("githubCommitMessage"));
                        row.put("commitRef", m.get("githubCommitRef"));
                        row.put("commitSha", m.get("githubCommitSha"));
                    }
                    result.add(row);
                    recordService.record(projectId, currentUserProvider.getCurrentUserId(), DeploymentRecord.VERCEL,
                            row.get("id") == null ? null : String.valueOf(row.get("id")),
                            (String) row.get("url"),
                            row.get("state") == null ? null : String.valueOf(row.get("state")),
                            row.get("commitRef") == null ? null : String.valueOf(row.get("commitRef")),
                            row.get("commitSha") == null ? null : String.valueOf(row.get("commitSha")),
                            row.get("commitMessage") == null ? null : String.valueOf(row.get("commitMessage")),
                            null, DeploymentRecordService.parseTime(row.get("createdAt")));
                }
            }
            return result;
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) return List.of(); // never deployed
            throw new IllegalStateException("Unable to load Vercel deployments: " + getErrorMessage(ex), ex);
        }
    }

    @Override
    public List<Map<String, Object>> getDeploymentLogs(Long projectId, String deploymentId) {
        Project project = getOwnedProject(projectId);
        String token = requireVercelToken();

        if (deploymentId == null || !deploymentId.matches("[A-Za-z0-9_-]{1,64}")) {
            throw new IllegalArgumentException("Invalid deployment ID.");
        }

        try {
            // Ownership: the deployment must belong to this project's Vercel project.
            @SuppressWarnings("unchecked")
            Map<String, Object> deployment = restClient.get()
                    .uri("/v13/deployments/{id}", deploymentId)
                    .header("Authorization", "Bearer " + token)
                    .retrieve()
                    .body(Map.class);
            if (deployment == null || !createProjectSlug(project.getName())
                    .equals(String.valueOf(deployment.get("name")))) {
                throw new IllegalArgumentException("This deployment does not belong to the selected project.");
            }

            List<?> events = restClient.get()
                    .uri("/v3/deployments/{id}/events?builds=1&limit=-1", deploymentId)
                    .header("Authorization", "Bearer " + token)
                    .retrieve()
                    .body(List.class);

            List<Map<String, Object>> lines = new java.util.ArrayList<>();
            if (events != null) {
                for (Object event : events) {
                    if (!(event instanceof Map<?, ?> e)) continue;
                    Object text = e.get("text");
                    if (text == null && e.get("payload") instanceof Map<?, ?> payload) text = payload.get("text");
                    if (text == null || String.valueOf(text).isBlank()) continue;
                    Map<String, Object> line = new LinkedHashMap<>();
                    line.put("type", e.get("type"));
                    line.put("created", e.get("created"));
                    line.put("text", String.valueOf(text));
                    lines.add(line);
                    if (lines.size() >= 2000) break;
                }
            }
            return lines;
        } catch (RestClientResponseException ex) {
            throw new IllegalStateException("Unable to load Vercel build logs: " + getErrorMessage(ex), ex);
        }
    }

    private String requireVercelToken() {
        String token = credentialsService.getVercelToken(currentUserProvider.getCurrentUserId());
        if (token == null || token.isBlank()) {
            throw new IllegalStateException("Vercel token not found. Please connect your Vercel account.");
        }
        return token;
    }

    // =========================================================
    // CENTRALIZED DEPLOYMENT STATUS MANAGEMENT
    // =========================================================

    private void updateDeploymentLifecycle(
            Project project,
            String readyState,
            String deploymentUrl) {

        if (readyState == null) {

            project.setStatus(ProjectStatus.PENDING);
            project.setVercelStatus(
                    ProjectStatus.VERCEL_DEPLOYING);

            return;
        }

        switch (readyState.toUpperCase()) {

            case "READY":

                project.setStatus(ProjectStatus.DEPLOYED);

                project.setVercelStatus(
                        ProjectStatus.VERCEL_DEPLOYED);

                if (deploymentUrl != null
                        && !deploymentUrl.isBlank()) {

                    project.setLiveUrl(deploymentUrl);
                }

                project.setFailedStage(null);
                project.setFailureMessage(null);

                break;

            case "ERROR":
            case "CANCELED":
            case "CANCELLED":

                markDeploymentFailed(
                        project,
                        "VERCEL_DEPLOY",
                        "Vercel deployment state: " + readyState);

                break;

            default:

                // BUILDING, QUEUED, INITIALIZING, etc.
                project.setStatus(ProjectStatus.PENDING);

                project.setVercelStatus(
                        ProjectStatus.VERCEL_DEPLOYING);

                break;
        }
    }

    private void markDeploymentFailed(
            Project project,
            String failedStage,
            String failureMessage) {

        project.setStatus(ProjectStatus.FAILED);

        project.setVercelStatus(
                ProjectStatus.VERCEL_FAILED);

        project.setFailedStage(failedStage);

        project.setFailureMessage(
                failureMessage == null
                        ? "Vercel deployment failed."
                        : failureMessage);

        projectRepository.save(project);
    }

    // =========================================================
    // PROJECT ACCESS
    // =========================================================

    private Project getOwnedProject(Long projectId) {

        Long userId = currentUserProvider.getCurrentUserId();

        return projectRepository
                .findByIdAndUserId(projectId, userId)
                .orElseThrow(() ->
                        new ResourceNotFoundException(
                                "Project not found with id: " + projectId));
    }

    // =========================================================
    // GITHUB REPOSITORY RESOLUTION
    // =========================================================

    private Map<String, String> resolveGitHubRepository(
            String githubToken,
            String projectName) {

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> user = githubClient.get()
                    .uri("/user")
                    .header("Authorization", "Bearer " + githubToken)
                    .retrieve()
                    .body(Map.class);

            String owner = getText(user, "login");
            if (owner == null || owner.isBlank()) {
                throw new IllegalStateException(
                        "GitHub did not return the authenticated username.");
            }

            @SuppressWarnings("unchecked")
            Map<String, Object> repository = githubClient.get()
                    .uri("/repos/{owner}/{repo}", owner, projectName)
                    .header("Authorization", "Bearer " + githubToken)
                    .retrieve()
                    .body(Map.class);

            if (repository == null) {
                throw new IllegalStateException(
                        "GitHub repository was not found: "
                                + owner + "/" + projectName);
            }

            String repositoryName = getText(repository, "name");
            String defaultBranch = getText(repository, "default_branch");
            // GitHub numeric repository ID required by Vercel gitSource.
            String repositoryId = getText(repository, "id");

            if (repositoryName == null || repositoryName.isBlank()) {
                repositoryName = projectName;
            }
            if (defaultBranch == null || defaultBranch.isBlank()) {
                defaultBranch = "main";
            }
            if (repositoryId == null || repositoryId.isBlank()) {
                throw new IllegalStateException(
                        "GitHub repository response did not include its numeric ID.");
            }

            Map<String, String> result = new LinkedHashMap<>();
            result.put("owner", owner);
            result.put("name", repositoryName);
            result.put("defaultBranch", defaultBranch);
            result.put("repoId", repositoryId);
            return result;

        } catch (RestClientResponseException ex) {
            throw new IllegalStateException(
                    "Unable to access the GitHub repository. Confirm that the "
                            + "repository was pushed and that your GitHub token can read it. "
                            + ex.getStatusCode() + " - "
                            + ex.getResponseBodyAsString(), ex);
        }
    }

    // =========================================================
    // VERCEL PROJECT CREATION / REUSE
    // =========================================================

    private Map<String, Object> ensureVercelProjectExists(
            String token,
            String projectName) {

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> existingProject = restClient.get()
                    .uri("/v9/projects/{projectName}", projectName)
                    .header("Authorization", "Bearer " + token)
                    .retrieve()
                    .body(Map.class);

            if (existingProject != null) {
                return existingProject;
            }
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() != 404) {
                throw new IllegalStateException(
                        "Unable to check Vercel project: "
                                + ex.getResponseBodyAsString(), ex);
            }
        }

        Map<String, Object> projectRequest = new LinkedHashMap<>();
        projectRequest.put("name", projectName);

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> createdProject = restClient.post()
                    .uri("/v11/projects")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(projectRequest)
                    .retrieve()
                    .body(Map.class);

            if (createdProject == null) {
                throw new IllegalStateException(
                        "Vercel returned an empty project response.");
            }
            return createdProject;

        } catch (RestClientResponseException ex) {
            // A concurrent request may have created the same project after
            // our initial lookup. Re-fetch it on a conflict.
            if (ex.getStatusCode().value() == 409) {
                @SuppressWarnings("unchecked")
                Map<String, Object> existingProject = restClient.get()
                        .uri("/v9/projects/{projectName}", projectName)
                        .header("Authorization", "Bearer " + token)
                        .retrieve()
                        .body(Map.class);
                if (existingProject != null) {
                    return existingProject;
                }
            }

            throw new IllegalStateException(
                    "Unable to create Vercel project: "
                            + ex.getStatusCode() + " - "
                            + ex.getResponseBodyAsString(), ex);
        }
    }

    // =========================================================
    // FILE PATH VALIDATION
    // =========================================================

    private String validateFilePath(String filePath) {

        if (filePath == null || filePath.isBlank()) {

            throw new IllegalStateException(
                    "Generated file has an empty file path.");
        }

        String normalized =
                filePath.replace("\\", "/").trim();

        if (normalized.startsWith("/")
                || normalized.contains(":")) {

            throw new IllegalStateException(
                    "Invalid generated file path: " + filePath);
        }

        String[] pathParts = normalized.split("/");

        for (String part : pathParts) {

            if (part.equals("..") || part.isBlank()) {

                throw new IllegalStateException(
                        "Invalid generated file path: " + filePath);
            }
        }

        return normalized;
    }

    // =========================================================
    // PROJECT NAME
    // =========================================================

    private String createProjectSlug(String projectName) {

        if (projectName == null || projectName.isBlank()) {
            return "code-architect-project";
        }

        String slug = projectName
                .toLowerCase()
                .replaceAll("[^a-z0-9-]", "-")
                .replaceAll("-+", "-")
                .replaceAll("^-|-$", "");

        if (slug.isBlank()) {
            slug = "code-architect-project";
        }

        if (slug.length() > 100) {
            slug = slug.substring(0, 100);
        }

        return slug;
    }

    // =========================================================
    // URL NORMALIZATION
    // =========================================================

    private String normalizeUrl(String url) {

        if (url == null || url.isBlank()) {
            return null;
        }

        if (!url.startsWith("http")) {
            return "https://" + url;
        }

        return url;
    }

    // =========================================================
    // JSON RESPONSE HELPERS
    // =========================================================

    private String getText(
            Map<String, Object> node,
            String fieldName) {

        if (node == null) {
            return null;
        }

        Object value = node.get(fieldName);
        return value == null ? null : String.valueOf(value);
    }

    // =========================================================
    // PROJECT NAME / SETTINGS / URL HELPERS
    // =========================================================

    private String resolveProjectName(
            Project project,
            VercelDeployRequest request) {

        if (request != null
                && request.getProjectName() != null
                && !request.getProjectName().isBlank()) {

            return createProjectSlug(request.getProjectName());
        }

        return createProjectSlug(project.getName());
    }

    /**
     * Vercel hosts the web frontend only. Generated full-stack projects keep
     * the frontend in a sub-folder, so point Vercel at that folder and pick the
     * matching framework preset instead of deploying the repository root.
     */
    private Map<String, Object> buildProjectSettings(
        List<GeneratedFile> files) {

    Map<String, String> contentByPath = new HashMap<>();

    for (GeneratedFile file : files) {
        if (file.getFilePath() == null) {
            continue;
        }

        String path = file.getFilePath()
                .replace("\\", "/")
                .trim();

        contentByPath.put(
                path,
                file.getFileContent() == null
                        ? ""
                        : file.getFileContent()
        );
    }

    // Detect the frontend root directory.
    String root = null;

    for (String candidate : List.of(
            "",
            "frontend/",
            "client/",
            "web/"
    )) {
        if (contentByPath.containsKey(candidate + "package.json")) {
            root = candidate;
            break;
        }
    }

    Map<String, Object> settings = new HashMap<>();

    // Static HTML project.
    if (root == null) {

        if (!contentByPath.containsKey("index.html")) {
            throw new IllegalArgumentException(
                    "No frontend package.json or root index.html found."
            );
        }

        settings.put("framework", null);
        settings.put("buildCommand", null);
        settings.put("installCommand", null);
        settings.put("outputDirectory", ".");

        return settings;
    }

    String packageJson = contentByPath
            .get(root + "package.json");

    String lowerPackageJson = packageJson.toLowerCase();

    // Detect frontend framework.
    String framework = null;
    String buildCommand = "npm run build";
    String outputDirectory = "dist";

    if (lowerPackageJson.contains("\"next\"")) {

        framework = "nextjs";
        outputDirectory = null;

    } else if (lowerPackageJson.contains("\"vite\"")) {

        framework = "vite";
        outputDirectory = "dist";

    } else if (lowerPackageJson.contains("\"react-scripts\"")) {

        framework = "create-react-app";
        outputDirectory = "build";

    } else if (lowerPackageJson.contains("\"@angular/core\"")) {

        framework = "angular";
        outputDirectory = "dist";

    } else {
        throw new IllegalArgumentException(
                "Unsupported frontend framework. "
                        + "Currently supported: Vite, Next.js, "
                        + "Create React App and Angular."
        );
    }

    // Configure the frontend root.
    if (!root.isEmpty()) {
        settings.put(
                "rootDirectory",
                root.substring(0, root.length() - 1)
        );
    }

    settings.put("framework", framework);
    settings.put("buildCommand", buildCommand);
    settings.put("installCommand", "npm install");

    if (outputDirectory != null) {
        settings.put("outputDirectory", outputDirectory);
    }

    return settings;
}

    /**
     * Unique deployment URLs sit behind Vercel's deployment protection and
     * ask visitors to sign in. The project alias is the shareable address.
     */
    private String pickDeploymentUrl(Map<String, Object> deployment) {

        Object aliasesValue = deployment == null
                ? null
                : deployment.get("alias");

        if (aliasesValue instanceof List<?> aliases) {
            for (Object alias : aliases) {
                if (alias != null && !String.valueOf(alias).isBlank()) {
                    return String.valueOf(alias);
                }
            }
        }

        return getText(deployment, "url");
    }

    // =========================================================
    // ERROR MESSAGE
    // =========================================================

    private String getErrorMessage(Exception ex) {

        if (ex instanceof RestClientResponseException responseException) {

            return responseException.getStatusCode()
                    + " - "
                    + responseException.getResponseBodyAsString();
        }

        return ex.getMessage() == null
                ? "Unknown Vercel error."
                : ex.getMessage();
    }
}
