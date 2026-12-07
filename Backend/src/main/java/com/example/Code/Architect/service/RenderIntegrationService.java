package com.example.Code.Architect.service;

import com.example.Code.Architect.entity.DeploymentRecord;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.exception.ResourceNotFoundException;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriBuilder;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Render (https://api.render.com/v1) for a project's backend service.
 * Reads use the project owner's Render API key, so collaborators can see status and history;
 * linking, deploying, logs and env vars are owner-only. Env var values are never returned.
 */
@Service
public class RenderIntegrationService {

    private static final Pattern SERVICE_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern ENV_KEY = Pattern.compile("[A-Za-z_][A-Za-z0-9_]{0,127}");

    private final RestClient client = RestClient.builder()
            .baseUrl("https://api.render.com/v1")
            .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
            .build();

    private final ProjectRepository projectRepository;
    private final CurrentUserProvider currentUserProvider;
    private final UserCredentialsService credentialsService;
    private final DeploymentRecordService recordService;

    public RenderIntegrationService(ProjectRepository projectRepository,
                                    CurrentUserProvider currentUserProvider,
                                    UserCredentialsService credentialsService,
                                    DeploymentRecordService recordService) {
        this.projectRepository = projectRepository;
        this.currentUserProvider = currentUserProvider;
        this.credentialsService = credentialsService;
        this.recordService = recordService;
    }

    // ---------------------------------------------------------------- services

    /** Services visible to the signed-in user's Render API key. */
    public List<Map<String, Object>> listMyServices() {
        List<?> items = call(keyOf(currentUserProvider.getCurrentUserId()),
                c -> c.get().uri("/services?limit=100").retrieve().body(List.class));
        List<Map<String, Object>> result = new ArrayList<>();
        if (items != null) {
            for (Object item : items) {
                if (item instanceof Map<?, ?> wrapper && wrapper.get("service") instanceof Map<?, ?> service) {
                    result.add(serviceView(service));
                }
            }
        }
        return result;
    }

    /** Linked service details plus its latest deploy. {linked:false} when nothing is linked. */
    public Map<String, Object> projectService(Long projectId) {
        Project project = readable(projectId);
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("projectId", project.getId());
        view.put("owner", isOwner(project));
        view.put("linked", project.getRenderServiceId() != null);
        if (project.getRenderServiceId() == null) return view;

        Map<?, ?> service = call(keyOf(project.getUserId()),
                c -> c.get().uri("/services/{id}", project.getRenderServiceId()).retrieve().body(Map.class));
        view.putAll(serviceView(service));
        List<Map<String, Object>> deploys = listDeploys(projectId, 1);
        view.put("latestDeploy", deploys.isEmpty() ? null : deploys.get(0));
        return view;
    }

    public Map<String, Object> link(Long projectId, String serviceId) {
        Project project = owned(projectId);
        if (serviceId == null || !SERVICE_ID.matcher(serviceId.trim()).matches()) {
            throw new IllegalArgumentException("Select a valid Render service.");
        }
        // Fetching it with the owner's key proves the service belongs to that Render account.
        Map<?, ?> service = call(keyOf(project.getUserId()),
                c -> c.get().uri("/services/{id}", serviceId.trim()).retrieve().body(Map.class));
        if (service == null || service.get("id") == null) {
            throw new IllegalStateException("Render API returned no service for " + serviceId);
        }
        project.setRenderServiceId(String.valueOf(service.get("id")));
        project.setRenderServiceName(text(service.get("name")));
        project.setRenderServiceUrl(serviceUrl(service));
        project.setRenderOwnerId(text(service.get("ownerId")));
        projectRepository.save(project);
        return projectService(projectId);
    }

    public void unlink(Long projectId) {
        Project project = owned(projectId);
        project.setRenderServiceId(null);
        project.setRenderServiceName(null);
        project.setRenderServiceUrl(null);
        project.setRenderOwnerId(null);
        projectRepository.save(project);
    }

    // ---------------------------------------------------------------- deploys

    public List<Map<String, Object>> listDeploys(Long projectId) {
        return listDeploys(projectId, 20);
    }

    private List<Map<String, Object>> listDeploys(Long projectId, int limit) {
        Project project = linked(readable(projectId));
        List<?> items = call(keyOf(project.getUserId()), c -> c.get()
                .uri("/services/{id}/deploys?limit={limit}", project.getRenderServiceId(), limit)
                .retrieve().body(List.class));
        List<Map<String, Object>> result = new ArrayList<>();
        if (items != null) {
            for (Object item : items) {
                if (item instanceof Map<?, ?> wrapper && wrapper.get("deploy") instanceof Map<?, ?> deploy) {
                    result.add(record(project, deploy));
                }
            }
        }
        return result;
    }

    public Map<String, Object> triggerDeploy(Long projectId, boolean clearCache) {
        Project project = linked(owned(projectId));
        Map<?, ?> deploy = call(keyOf(project.getUserId()), c -> c.post()
                .uri("/services/{id}/deploys", project.getRenderServiceId())
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("clearCache", clearCache ? "clear" : "do_not_clear"))
                .retrieve().body(Map.class));
        // 202 Queued has no body: Render accepted it but has not created the deploy yet.
        if (deploy == null || deploy.get("id") == null) {
            return Map.of("queued", true, "message", "Render queued the deploy. It appears in the history once Render creates it.");
        }
        return record(project, deploy);
    }

    // ---------------------------------------------------------------- logs

    /** Recent service logs (Render's default window: the last hour). */
    public List<Map<String, Object>> serviceLogs(Long projectId) {
        Project project = linked(owned(projectId));
        return logs(project, b -> b);
    }

    /** Build logs of one deploy, via the deploy's buildId. */
    public List<Map<String, Object>> deployLogs(Long projectId, String deployId) {
        Project project = linked(owned(projectId));
        if (deployId == null || !SERVICE_ID.matcher(deployId).matches()) {
            throw new IllegalArgumentException("Invalid deploy ID.");
        }
        Map<?, ?> deploy = call(keyOf(project.getUserId()), c -> c.get()
                .uri("/services/{id}/deploys/{deployId}", project.getRenderServiceId(), deployId)
                .retrieve().body(Map.class));
        String buildId = deploy == null ? null : text(deploy.get("buildId"));
        if (buildId == null) {
            throw new IllegalStateException("Render API did not return a build for this deploy, so no build logs are available.");
        }
        String start = text(deploy.get("startedAt")) != null ? text(deploy.get("startedAt")) : text(deploy.get("createdAt"));
        String end = text(deploy.get("finishedAt"));
        return logs(project, b -> {
            b.queryParam("build", buildId).queryParam("direction", "forward");
            if (start != null) b.queryParam("startTime", start);
            if (end != null) b.queryParam("endTime", end);
            return b;
        });
    }

    private List<Map<String, Object>> logs(Project project, Function<UriBuilder, UriBuilder> filters) {
        if (project.getRenderOwnerId() == null) {
            throw new IllegalStateException("Relink the Render service to load logs (its workspace ID is missing).");
        }
        Map<?, ?> response = call(keyOf(project.getUserId()), c -> c.get()
                .uri(b -> {
                    UriBuilder base = b.path("/logs")
                            .queryParam("ownerId", project.getRenderOwnerId())
                            .queryParam("resource", project.getRenderServiceId())
                            .queryParam("limit", 100);
                    return filters.apply(base).build();
                })
                .retrieve().body(Map.class));
        List<Map<String, Object>> lines = new ArrayList<>();
        if (response != null && response.get("logs") instanceof List<?> logs) {
            for (Object item : logs) {
                if (!(item instanceof Map<?, ?> log)) continue;
                Map<String, Object> line = new LinkedHashMap<>();
                line.put("timestamp", log.get("timestamp"));
                line.put("text", log.get("message"));
                if (log.get("labels") instanceof List<?> labels) {
                    for (Object label : labels) {
                        if (label instanceof Map<?, ?> l && "level".equals(l.get("name"))) line.put("level", l.get("value"));
                        if (label instanceof Map<?, ?> l && "type".equals(l.get("name"))) line.put("type", l.get("value"));
                    }
                }
                lines.add(line);
            }
        }
        return lines;
    }

    // ---------------------------------------------------------------- env vars

    /** Keys only: values stay on Render. */
    public List<Map<String, Object>> envVars(Long projectId) {
        Project project = linked(owned(projectId));
        List<?> items = call(keyOf(project.getUserId()), c -> c.get()
                .uri("/services/{id}/env-vars?limit=100", project.getRenderServiceId())
                .retrieve().body(List.class));
        List<Map<String, Object>> result = new ArrayList<>();
        if (items != null) {
            for (Object item : items) {
                if (item instanceof Map<?, ?> wrapper && wrapper.get("envVar") instanceof Map<?, ?> envVar) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("key", envVar.get("key"));
                    row.put("value", "••••••••");
                    result.add(row);
                }
            }
        }
        return result;
    }

    public List<Map<String, Object>> setEnvVar(Long projectId, String key, String value) {
        Project project = linked(owned(projectId));
        String safeKey = envKey(key);
        if (value == null) throw new IllegalArgumentException("Enter a value for " + safeKey + ".");
        call(keyOf(project.getUserId()), c -> c.put()
                .uri("/services/{id}/env-vars/{key}", project.getRenderServiceId(), safeKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("value", value))
                .retrieve().toBodilessEntity());
        return envVars(projectId);
    }

    public List<Map<String, Object>> deleteEnvVar(Long projectId, String key) {
        Project project = linked(owned(projectId));
        String safeKey = envKey(key);
        call(keyOf(project.getUserId()), c -> c.delete()
                .uri("/services/{id}/env-vars/{key}", project.getRenderServiceId(), safeKey)
                .retrieve().toBodilessEntity());
        return envVars(projectId);
    }

    // ---------------------------------------------------------------- helpers

    private Map<String, Object> record(Project project, Map<?, ?> deploy) {
        Map<?, ?> commit = deploy.get("commit") instanceof Map<?, ?> m ? m : Map.of();
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", deploy.get("id"));
        row.put("status", deploy.get("status"));
        row.put("trigger", deploy.get("trigger"));
        row.put("commitSha", commit.get("id"));
        row.put("commitMessage", commit.get("message"));
        row.put("createdAt", deploy.get("createdAt"));
        row.put("finishedAt", deploy.get("finishedAt"));
        String status = text(deploy.get("status"));
        boolean failed = status != null && (status.endsWith("_failed") || "canceled".equals(status));
        recordService.record(project.getId(), currentUserProvider.getCurrentUserId(), DeploymentRecord.RENDER,
                text(deploy.get("id")), project.getRenderServiceUrl(), status, null,
                text(commit.get("id")), text(commit.get("message")),
                // Render's deploy object has no error text; build logs hold the details.
                failed ? "Render reported status " + status + ". Open the build logs for details." : null,
                DeploymentRecordService.parseTime(deploy.get("createdAt")));
        return row;
    }

    private Map<String, Object> serviceView(Map<?, ?> service) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("serviceId", service.get("id"));
        view.put("name", service.get("name"));
        view.put("type", service.get("type"));
        view.put("url", serviceUrl(service));
        view.put("repo", service.get("repo"));
        view.put("branch", service.get("branch"));
        view.put("rootDir", service.get("rootDir"));
        view.put("autoDeploy", service.get("autoDeploy"));
        view.put("suspended", service.get("suspended"));
        view.put("dashboardUrl", service.get("dashboardUrl"));
        view.put("updatedAt", service.get("updatedAt"));
        if (service.get("serviceDetails") instanceof Map<?, ?> details) {
            view.put("runtime", details.get("runtime"));
            view.put("region", details.get("region"));
            view.put("plan", details.get("plan"));
            view.put("healthCheckPath", details.get("healthCheckPath"));
        }
        return view;
    }

    private static String serviceUrl(Map<?, ?> service) {
        return service != null && service.get("serviceDetails") instanceof Map<?, ?> details
                ? text(details.get("url")) : null;
    }

    private static String text(Object value) {
        return value == null || String.valueOf(value).isBlank() ? null : String.valueOf(value);
    }

    private static String envKey(String key) {
        String value = key == null ? "" : key.trim();
        if (!ENV_KEY.matcher(value).matches()) {
            throw new IllegalArgumentException("Environment variable names use letters, digits and underscores, and cannot start with a digit.");
        }
        return value;
    }

    private String keyOf(Long userId) {
        try {
            return credentialsService.getRenderApiKey(userId);
        } catch (IllegalStateException ex) {
            boolean mine = userId.equals(currentUserProvider.getCurrentUserId());
            // A missing key is a setup problem (400), not a Render outage (502).
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.BAD_REQUEST, mine
                    ? "Render account is not connected. Save your Render API key first."
                    : "The project owner has not connected a Render account.");
        }
    }

    /** Runs one Render request with the given key; provider errors become readable messages (key never included). */
    private <T> T call(String apiKey, Function<RestClient, T> request) {
        RestClient authed = client.mutate().defaultHeader("Authorization", "Bearer " + apiKey).build();
        try {
            return request.apply(authed);
        } catch (RestClientResponseException ex) {
            int status = ex.getStatusCode().value();
            if (status == 401) {
                throw new IllegalStateException("Render API rejected the API key (401). Save a valid Render API key.");
            }
            if (status == 404) {
                throw new ResourceNotFoundException("Render API: resource not found (it may have been deleted or belong to another workspace).");
            }
            String body = ex.getResponseBodyAsString();
            if (body.length() > 300) body = body.substring(0, 300);
            throw new IllegalStateException("Render API error (" + status + "): " + body);
        } catch (org.springframework.web.client.ResourceAccessException ex) {
            throw new IllegalStateException("Render API could not be reached: " + ex.getMessage());
        }
    }

    private Project readable(Long projectId) {
        return projectRepository.findReadableById(projectId, currentUserProvider.getCurrentUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Project not found with id: " + projectId));
    }

    private Project owned(Long projectId) {
        Project project = readable(projectId);
        if (!isOwner(project)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the project owner can manage its Render service.");
        }
        return project;
    }

    private boolean isOwner(Project project) {
        return project.getUserId().equals(currentUserProvider.getCurrentUserId());
    }

    private static Project linked(Project project) {
        if (project.getRenderServiceId() == null) {
            throw new IllegalArgumentException("Link a Render service to this project first.");
        }
        return project;
    }

    /** Used by deployment-history sync: records the latest Render deploys of a linked project. */
    public void syncDeploys(Long projectId) {
        listDeploys(projectId, 20);
    }
}
