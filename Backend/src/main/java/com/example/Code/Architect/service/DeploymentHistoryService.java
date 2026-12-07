package com.example.Code.Architect.service;

import com.example.Code.Architect.constants.ProjectStatus;
import com.example.Code.Architect.entity.DeploymentRecord;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.entity.User;
import com.example.Code.Architect.exception.ResourceNotFoundException;
import com.example.Code.Architect.repository.DeploymentRecordRepository;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.repository.UserRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Saved Vercel/Render deployments for every project the caller owns or collaborates on. */
@Service
public class DeploymentHistoryService {

    private final DeploymentRecordRepository recordRepository;
    private final ProjectRepository projectRepository;
    private final UserRepository userRepository;
    private final CurrentUserProvider currentUserProvider;
    private final VercelIntegrationService vercelService;
    private final RenderIntegrationService renderService;

    public DeploymentHistoryService(DeploymentRecordRepository recordRepository,
                                    ProjectRepository projectRepository,
                                    UserRepository userRepository,
                                    CurrentUserProvider currentUserProvider,
                                    VercelIntegrationService vercelService,
                                    RenderIntegrationService renderService) {
        this.recordRepository = recordRepository;
        this.projectRepository = projectRepository;
        this.userRepository = userRepository;
        this.currentUserProvider = currentUserProvider;
        this.vercelService = vercelService;
        this.renderService = renderService;
    }

    /** from/to are ISO dates (yyyy-MM-dd), inclusive, in UTC. */
    public List<Map<String, Object>> list(Long projectId, String platform, String status, String from, String to) {
        Map<Long, Project> projects = accessibleProjects();
        Instant start = from == null || from.isBlank() ? null : LocalDate.parse(from).atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant end = to == null || to.isBlank() ? null : LocalDate.parse(to).plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Map<Long, User> owners = new HashMap<>();

        List<Map<String, Object>> rows = new ArrayList<>();
        for (DeploymentRecord record : recordRepository.findByProjectIdInOrderByCreatedAtDesc(projects.keySet())) {
            if (projectId != null && !projectId.equals(record.getProjectId())) continue;
            if (platform != null && !platform.isBlank() && !platform.equalsIgnoreCase(record.getPlatform())) continue;
            if (status != null && !status.isBlank() && !status.equalsIgnoreCase(record.getStatus())) continue;
            if (start != null && record.getCreatedAt().isBefore(start)) continue;
            if (end != null && !record.getCreatedAt().isBefore(end)) continue;
            rows.add(view(record, projects.get(record.getProjectId()), owners));
        }
        return rows;
    }

    public Map<String, Object> get(Long id) {
        DeploymentRecord record = accessibleRecord(id);
        return view(record, accessibleProjects().get(record.getProjectId()), new HashMap<>());
    }

    public List<Map<String, Object>> logs(Long id) {
        DeploymentRecord record = accessibleRecord(id);
        return DeploymentRecord.VERCEL.equals(record.getPlatform())
                ? vercelService.getDeploymentLogs(record.getProjectId(), record.getDeploymentId())
                : renderService.deployLogs(record.getProjectId(), record.getDeploymentId());
    }

    /**
     * Pulls real deployments from the providers and upserts them. Vercel uses the caller's token,
     * so only owned projects sync there; Render reads with the owner's key.
     */
    public Map<String, Object> sync(Long projectId) {
        Long me = currentUserProvider.getCurrentUserId();
        List<Map<String, Object>> errors = new ArrayList<>();
        int synced = 0;
        for (Project project : accessibleProjects().values()) {
            if (projectId != null && !projectId.equals(project.getId())) continue;
            boolean owner = me.equals(project.getUserId());
            boolean onVercel = project.getVercelDeploymentId() != null
                    || !ProjectStatus.VERCEL_NOT_DEPLOYED.equals(project.getVercelStatus());
            if (owner && onVercel) {
                try {
                    vercelService.listDeployments(project.getId());
                    synced++;
                } catch (RuntimeException ex) {
                    errors.add(error(project, DeploymentRecord.VERCEL, ex));
                }
            }
            if (project.getRenderServiceId() != null) {
                try {
                    renderService.syncDeploys(project.getId());
                    synced++;
                } catch (RuntimeException ex) {
                    errors.add(error(project, DeploymentRecord.RENDER, ex));
                }
            }
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("synced", synced);
        result.put("errors", errors);
        return result;
    }

    private Map<Long, Project> accessibleProjects() {
        Long me = currentUserProvider.getCurrentUserId();
        Map<Long, Project> projects = new LinkedHashMap<>();
        projectRepository.findByUserId(me).forEach(p -> projects.put(p.getId(), p));
        projectRepository.findSharedWith(me).forEach(p -> projects.put(p.getId(), p));
        return projects;
    }

    private DeploymentRecord accessibleRecord(Long id) {
        DeploymentRecord record = recordRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Deployment not found"));
        if (projectRepository.findReadableById(record.getProjectId(), currentUserProvider.getCurrentUserId()).isEmpty()) {
            throw new ResourceNotFoundException("Deployment not found");
        }
        return record;
    }

    private Map<String, Object> view(DeploymentRecord record, Project project, Map<Long, User> owners) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", record.getId());
        row.put("projectId", record.getProjectId());
        row.put("projectName", project == null ? null : project.getName());
        if (project != null) {
            User owner = owners.computeIfAbsent(project.getUserId(), uid -> userRepository.findById(uid).orElse(null));
            row.put("ownerName", owner == null ? null : owner.getName());
            row.put("owner", project.getUserId().equals(currentUserProvider.getCurrentUserId()));
        }
        row.put("platform", record.getPlatform());
        row.put("deploymentId", record.getDeploymentId());
        row.put("url", record.getUrl());
        row.put("status", record.getStatus());
        row.put("branch", record.getBranch());
        row.put("commitSha", record.getCommitSha());
        row.put("commitMessage", record.getCommitMessage());
        row.put("errorMessage", record.getErrorMessage());
        row.put("createdAt", record.getCreatedAt());
        row.put("updatedAt", record.getUpdatedAt());
        return row;
    }

    private static Map<String, Object> error(Project project, String platform, RuntimeException ex) {
        Map<String, Object> error = new LinkedHashMap<>();
        error.put("projectId", project.getId());
        error.put("projectName", project.getName());
        error.put("platform", platform);
        error.put("message", ex.getMessage());
        return error;
    }
}
