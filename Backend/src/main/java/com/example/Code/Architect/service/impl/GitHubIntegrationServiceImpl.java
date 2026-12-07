
package com.example.Code.Architect.service.impl;

import com.example.Code.Architect.util.GeneratedProjectSupport;

import com.example.Code.Architect.constants.ProjectStatus;
import com.example.Code.Architect.dto.request.GitHubPushRequest;
import com.example.Code.Architect.dto.response.GitHubPushResponse;
import com.example.Code.Architect.entity.GeneratedFile;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.exception.ResourceNotFoundException;
import com.example.Code.Architect.repository.GeneratedFileRepository;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import com.example.Code.Architect.service.GitHubIntegrationService;
import com.example.Code.Architect.service.UserCredentialsService;

import tools.jackson.databind.JsonNode;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.util.UriUtils;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class GitHubIntegrationServiceImpl
        implements GitHubIntegrationService {

    private static final String GITHUB_API =
            "https://api.github.com";

    private final ProjectRepository projectRepository;
    private final GeneratedFileRepository generatedFileRepository;
    private final CurrentUserProvider currentUserProvider;
    private final UserCredentialsService credentialsService;

    public GitHubIntegrationServiceImpl(
            ProjectRepository projectRepository,
            GeneratedFileRepository generatedFileRepository,
            CurrentUserProvider currentUserProvider,
            UserCredentialsService credentialsService) {

        this.projectRepository = projectRepository;
        this.generatedFileRepository = generatedFileRepository;
        this.currentUserProvider = currentUserProvider;
        this.credentialsService = credentialsService;
    }

    @Override
    public GitHubPushResponse pushProjectToGitHub(
            Long projectId,
            GitHubPushRequest request) {

        Long userId = currentUserProvider.getCurrentUserId();

        Project project = projectRepository
                .findByIdAndUserId(projectId, userId)
                .orElseThrow(() ->
                        new ResourceNotFoundException("Project not found"));

        List<GeneratedFile> files =
                generatedFileRepository.findByProjectId(projectId);

        if (files == null || files.isEmpty()) {
            throw new IllegalStateException(
                    "No generated files found for this project");
        }

        // Projects generated before the Maven Wrapper fix still push a buildable backend.
        files = new ArrayList<>(files);
        java.util.Map<String, String> byPath = new java.util.LinkedHashMap<>();
        files.forEach(f -> byPath.put(f.getFilePath(), f.getFileContent()));
        for (var extra : GeneratedProjectSupport.missingBackendFiles(byPath)) {
            files.add(new GeneratedFile(projectId, extra.getFilePath(), extra.getFileType(), extra.getFileContent()));
        }

        if (!ProjectStatus.GENERATED.equals(project.getStatus())
                && !ProjectStatus.GITHUB_PUSHED.equals(project.getStatus())
                && !ProjectStatus.DEPLOYED.equals(project.getStatus())
                && !ProjectStatus.FAILED.equals(project.getStatus())) {

            throw new IllegalStateException(
                    "Project must be generated before pushing to GitHub.");
        }

        String token = credentialsService.getGithubToken(userId);

        if (token == null || token.isBlank()) {
            throw new IllegalStateException(
                    "GitHub token not found. Please reconnect GitHub.");
        }

        String repositoryName = createProjectSlug(project.getName());

        // Start GitHub push lifecycle.
        project.setStatus(ProjectStatus.GITHUB_PUSHING);
        project.setGithubStatus(ProjectStatus.GITHUB_PUSHING);
        project.setFailedStage(null);
        project.setFailureMessage(null);

        projectRepository.save(project);

        try {

            JsonNode authenticatedUser = get(token, "/user");

            String owner = authenticatedUser
                    .path("login")
                    .asText();

            if (owner.isBlank()) {
                throw new IllegalStateException(
                        "Unable to identify your GitHub account");
            }

            JsonNode repository = getOrCreateRepository(
                    token,
                    owner,
                    repositoryName,
                    request.isPrivateRepository(),
                    project.getDescription());

            String repoName = repository.path("name").asText();

            String repositoryUrl = repository
                    .path("html_url")
                    .asText();

            String defaultBranch = repository
                    .path("default_branch")
                    .asText();

            if (defaultBranch.isBlank()) {
                defaultBranch = "main";
            }

            // Use the requested branch or repository default branch.
            String targetBranch = hasValue(request.getBranchName())
                    ? request.getBranchName().trim()
                    : defaultBranch;

            validateBranchName(targetBranch);

            // Get the selected branch's current commit.
            String latestCommitSha = getLatestCommitIfAvailable(
                    token,
                    owner,
                    repoName,
                    targetBranch);

            // Pull request mode: commit on a fresh branch cut from the base branch.
            String pullRequestBase = null;
            if (request.isCreatePullRequest() && latestCommitSha != null) {
                pullRequestBase = targetBranch;
                targetBranch = "codearchitect/update-"
                        + java.time.LocalDateTime.now(java.time.ZoneOffset.UTC)
                                .format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss"));
            }

            // Do not silently create an explicitly selected branch.
            if (hasValue(request.getBranchName())
                    && latestCommitSha == null) {

                throw new IllegalArgumentException(
                        "The selected branch does not exist. "
                                + "Refresh branches and try again.");
            }

            String baseTreeSha = null;

            if (latestCommitSha != null) {

                baseTreeSha = getBaseTree(
                        token,
                        owner,
                        repoName,
                        latestCommitSha);
            }

            // Upload generated files as GitHub blobs.
            List<Map<String, Object>> treeEntries =
                    createBlobs(token, owner, repoName, files);

            // Create Git tree.
            String newTreeSha = createTree(
                    token,
                    owner,
                    repoName,
                    baseTreeSha,
                    treeEntries);

            String message = hasValue(request.getCommitMessage())
                    ? request.getCommitMessage().trim()
                    : "Project update from Code Architect";

            // Create Git commit.
            String newCommitSha = createCommit(
                    token,
                    owner,
                    repoName,
                    newTreeSha,
                    latestCommitSha,
                    message);

            // Update the selected branch (PR branches are always new refs).
            updateBranch(
                    token,
                    owner,
                    repoName,
                    targetBranch,
                    newCommitSha,
                    latestCommitSha != null && pullRequestBase == null);

            String pullRequestUrl = null;
            if (pullRequestBase != null) {
                Map<String, Object> pr = new java.util.HashMap<>();
                pr.put("title", hasValue(request.getPullRequestTitle())
                        ? request.getPullRequestTitle().trim()
                        : message);
                pr.put("head", targetBranch);
                pr.put("base", pullRequestBase);
                pr.put("body", "Changes generated and edited in Code Architect.");
                pullRequestUrl = post(token,
                        "/repos/" + owner + "/" + repoName + "/pulls", pr)
                        .path("html_url").asText(null);
            }

            // GitHub push successful.
            project.setGithubUrl(repositoryUrl);

            project.setStatus(ProjectStatus.GITHUB_PUSHED);
            project.setGithubStatus(ProjectStatus.GITHUB_PUSHED);

            project.setFailedStage(null);
            project.setFailureMessage(null);

            projectRepository.save(project);

            GitHubPushResponse response = new GitHubPushResponse(
                    repositoryUrl,
                    targetBranch,
                    newCommitSha,
                    pullRequestUrl != null
                            ? "Pull request opened from " + targetBranch + " into " + pullRequestBase
                            : "Project changes pushed successfully to " + targetBranch);
            response.setPullRequestUrl(pullRequestUrl);
            return response;

        } catch (RuntimeException e) {

            String errorMessage;

            if (e instanceof RestClientResponseException responseException) {

                errorMessage = "GitHub API error: "
                        + responseException.getStatusCode()
                        + " - "
                        + responseException.getResponseBodyAsString();

            } else {
                errorMessage = e.getMessage();
            }

            project.setStatus(ProjectStatus.FAILED);
            project.setGithubStatus(ProjectStatus.GITHUB_FAILED);

            project.setFailedStage("GITHUB_PUSH");

            project.setFailureMessage(
                    errorMessage == null || errorMessage.isBlank()
                            ? "GitHub push failed."
                            : errorMessage);

            projectRepository.save(project);

            throw new IllegalStateException(
                    project.getFailureMessage(),
                    e);
        }
    }

    private JsonNode getOrCreateRepository(
            String token,
            String owner,
            String repositoryName,
            boolean privateRepository,
            String description) {

        String path =
                "/repos/" + owner + "/" + repositoryName;

        try {

            return get(token, path);

        } catch (HttpClientErrorException.NotFound e) {

            return createRepository(
                    token,
                    repositoryName,
                    privateRepository,
                    description);
        }
    }

    private JsonNode createRepository(
            String token,
            String repositoryName,
            boolean privateRepository,
            String description) {

        Map<String, Object> body = new HashMap<>();

        body.put("name", repositoryName);
        body.put("private", privateRepository);
        body.put("auto_init", true);

        if (hasValue(description)) {

            String cleanDescription = description
                    .replaceAll("\\p{Cntrl}", " ")
                    .replaceAll("\\s+", " ")
                    .trim();

            cleanDescription = limitDescription(cleanDescription);

            if (!cleanDescription.isEmpty()) {
                body.put("description", cleanDescription);
            }
        }

        return post(token, "/user/repos", body);
    }

    // GitHub rejects repository descriptions over 350 characters with a 422,
    // so long project descriptions are shortened at a word boundary.
    private static final int GITHUB_DESCRIPTION_LIMIT = 340;

    private String limitDescription(String description) {

        if (description.codePointCount(0, description.length())
                <= GITHUB_DESCRIPTION_LIMIT) {
            return description;
        }

        int end = description.offsetByCodePoints(
                0, GITHUB_DESCRIPTION_LIMIT - 1);

        String cut = description.substring(0, end);

        int lastSpace = cut.lastIndexOf(' ');

        if (lastSpace > GITHUB_DESCRIPTION_LIMIT / 2) {
            cut = cut.substring(0, lastSpace);
        }

        return cut.trim() + "\u2026";
    }

    private String getLatestCommitIfAvailable(
            String token,
            String owner,
            String repo,
            String branch) {

        String encodedBranch = encodeBranch(branch);

        try {

            JsonNode ref = get(
                    token,
                    "/repos/" + owner + "/" + repo
                            + "/git/ref/heads/" + encodedBranch);

            String sha = ref.path("object").path("sha").asText();

            return sha.isBlank() ? null : sha;

        } catch (HttpClientErrorException.NotFound e) {

            return null;
        }
    }

    private String getBaseTree(
            String token,
            String owner,
            String repo,
            String commitSha) {

        JsonNode commit = get(
                token,
                "/repos/" + owner + "/" + repo
                        + "/git/commits/" + commitSha);

        String sha = commit.path("tree").path("sha").asText();

        if (sha.isBlank()) {
            throw new IllegalStateException(
                    "Unable to retrieve the GitHub base tree");
        }

        return sha;
    }

    private List<Map<String, Object>> createBlobs(
            String token,
            String owner,
            String repo,
            List<GeneratedFile> files) {

        List<Map<String, Object>> entries = new ArrayList<>();

        for (GeneratedFile file : files) {

            String path = validateFilePath(file.getFilePath());

            Map<String, Object> blobBody = new HashMap<>();

            blobBody.put(
                    "content",
                    file.getFileContent() == null
                            ? ""
                            : file.getFileContent());

            blobBody.put("encoding", "utf-8");

            JsonNode blob = post(
                    token,
                    "/repos/" + owner + "/" + repo + "/git/blobs",
                    blobBody);

            String blobSha = blob.path("sha").asText();

            if (blobSha.isBlank()) {
                throw new IllegalStateException(
                        "GitHub did not return a blob SHA for " + path);
            }

            Map<String, Object> entry = new HashMap<>();

            entry.put("path", path);
            entry.put("mode", GeneratedProjectSupport.isExecutable(path) ? "100755" : "100644");
            entry.put("type", "blob");
            entry.put("sha", blobSha);

            entries.add(entry);
        }

        return entries;
    }

    private String createTree(
            String token,
            String owner,
            String repo,
            String baseTreeSha,
            List<Map<String, Object>> entries) {

        Map<String, Object> body = new HashMap<>();

        if (hasValue(baseTreeSha)) {
            body.put("base_tree", baseTreeSha);
        }

        body.put("tree", entries);

        JsonNode tree = post(
                token,
                "/repos/" + owner + "/" + repo + "/git/trees",
                body);

        String sha = tree.path("sha").asText();

        if (sha.isBlank()) {
            throw new IllegalStateException(
                    "GitHub did not return the new tree SHA");
        }

        return sha;
    }

    private String createCommit(
            String token,
            String owner,
            String repo,
            String treeSha,
            String parentSha,
            String message) {

        Map<String, Object> body = new HashMap<>();

        body.put("message", message);
        body.put("tree", treeSha);

        if (hasValue(parentSha)) {
            body.put("parents", List.of(parentSha));
        }

        JsonNode commit = post(
                token,
                "/repos/" + owner + "/" + repo + "/git/commits",
                body);

        String sha = commit.path("sha").asText();

        if (sha.isBlank()) {
            throw new IllegalStateException(
                    "GitHub did not return the new commit SHA");
        }

        return sha;
    }

    private void updateBranch(
            String token,
            String owner,
            String repo,
            String branch,
            String commitSha,
            boolean branchExists) {

        Map<String, Object> body = new HashMap<>();

        body.put("sha", commitSha);

        if (branchExists) {

            body.put("force", false);

            patch(
                    token,
                    "/repos/" + owner + "/" + repo
                            + "/git/refs/heads/" + encodeBranch(branch),
                    body);

        } else {

            body.put("ref", "refs/heads/" + branch);

            post(
                    token,
                    "/repos/" + owner + "/" + repo + "/git/refs",
                    body);
        }
    }

    private String validateFilePath(String filePath) {

        if (!hasValue(filePath)) {
            throw new IllegalArgumentException(
                    "Generated file path cannot be empty");
        }

        String path = filePath.replace("\\", "/").trim();

        if (path.startsWith("/") || path.contains(":")) {
            throw new IllegalArgumentException(
                    "Absolute file paths are not allowed");
        }

        for (String part : path.split("/")) {

            if (part.equals("..") || part.isBlank()) {
                throw new IllegalArgumentException(
                        "Invalid generated file path");
            }
        }

        return path;
    }

    private String createProjectSlug(String projectName) {

        if (!hasValue(projectName)) {
            throw new IllegalArgumentException(
                    "Project name cannot be empty");
        }

        String slug = projectName
                .toLowerCase()
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-|-$", "");

        if (slug.isBlank()) {
            throw new IllegalArgumentException(
                    "Unable to generate a valid repository name");
        }

        return slug;
    }

    private void validateBranchName(String branchName) {

        if (!hasValue(branchName)
                || branchName.startsWith("/")
                || branchName.endsWith("/")
                || branchName.contains("..")
                || branchName.contains(" ")
                || branchName.contains("~")
                || branchName.contains("^")
                || branchName.contains(":")
                || branchName.contains("\\")
                || branchName.contains("?")
                || branchName.contains("*")
                || branchName.contains("[")) {

            throw new IllegalArgumentException(
                    "Invalid Git branch name");
        }
    }

    private String encodeBranch(String branch) {

        return UriUtils.encodePathSegment(
                branch,
                StandardCharsets.UTF_8);
    }

    private boolean hasValue(String value) {

        return value != null && !value.isBlank();
    }

    private JsonNode get(String token, String path) {

        return client(token)
                .get()
                .uri(path)
                .retrieve()
                .body(JsonNode.class);
    }

    private JsonNode post(
            String token,
            String path,
            Object body) {

        return client(token)
                .post()
                .uri(path)
                .body(body)
                .retrieve()
                .body(JsonNode.class);
    }

    private void patch(
            String token,
            String path,
            Object body) {

        client(token)
                .method(HttpMethod.PATCH)
                .uri(path)
                .body(body)
                .retrieve()
                .toBodilessEntity();
    }

    private RestClient client(String token) {

        return RestClient.builder()
                .baseUrl(GITHUB_API)
                .defaultHeader(
                        HttpHeaders.AUTHORIZATION,
                        "Bearer " + token)
                .defaultHeader(
                        HttpHeaders.ACCEPT,
                        "application/vnd.github+json")
                .defaultHeader(
                        "X-GitHub-Api-Version",
                        "2022-11-28")
                .defaultHeader(
                        HttpHeaders.CONTENT_TYPE,
                        MediaType.APPLICATION_JSON_VALUE)
                .build();
    }
}
