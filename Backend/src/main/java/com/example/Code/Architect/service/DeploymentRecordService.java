package com.example.Code.Architect.service;

import com.example.Code.Architect.entity.DeploymentRecord;
import com.example.Code.Architect.repository.DeploymentRecordRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;

/** Saves provider deployments. Recording never breaks the deploy flow that calls it. */
@Service
public class DeploymentRecordService {

    private static final Logger log = LoggerFactory.getLogger(DeploymentRecordService.class);

    private final DeploymentRecordRepository repository;

    public DeploymentRecordService(DeploymentRecordRepository repository) {
        this.repository = repository;
    }

    /** Null arguments keep the stored value, so a partial update (e.g. status poll) does not wipe commit info. */
    public void record(Long projectId, Long userId, String platform, String deploymentId, String url,
                       String status, String branch, String commitSha, String commitMessage,
                       String errorMessage, Instant createdAt) {
        if (projectId == null || deploymentId == null || deploymentId.isBlank()) return;
        try {
            DeploymentRecord record = repository.findByPlatformAndDeploymentId(platform, deploymentId)
                    .orElseGet(() -> {
                        DeploymentRecord created = new DeploymentRecord();
                        created.setPlatform(platform);
                        created.setDeploymentId(deploymentId);
                        created.setProjectId(projectId);
                        created.setTriggeredByUserId(userId);
                        return created;
                    });
            if (url != null && !url.isBlank()) record.setUrl(url);
            if (status != null && !status.isBlank()) record.setStatus(status);
            if (branch != null) record.setBranch(branch);
            if (commitSha != null) record.setCommitSha(commitSha);
            if (commitMessage != null) record.setCommitMessage(commitMessage);
            if (errorMessage != null) record.setErrorMessage(errorMessage);
            if (createdAt != null) record.setCreatedAt(createdAt);
            repository.save(record);
        } catch (RuntimeException ex) {
            // A concurrent sync may have inserted the same deployment first (unique key); the next sync updates it.
            log.warn("Could not record {} deployment {}: {}", platform, deploymentId, ex.getMessage());
        }
    }

    /** Provider timestamps arrive as epoch millis (Vercel) or ISO-8601 strings (Render). */
    public static Instant parseTime(Object value) {
        if (value == null) return null;
        try {
            if (value instanceof Number n) return Instant.ofEpochMilli(n.longValue());
            String text = String.valueOf(value);
            return text.matches("\\d+") ? Instant.ofEpochMilli(Long.parseLong(text)) : Instant.parse(text);
        } catch (RuntimeException ex) {
            return null;
        }
    }
}
