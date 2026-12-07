
package com.example.Code.Architect.controller;

import com.example.Code.Architect.util.GeneratedProjectSupport;
import java.nio.file.FileSystem;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.LinkedHashMap;
import java.util.Map;

import com.example.Code.Architect.entity.GeneratedFile;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.exception.ResourceNotFoundException;
import com.example.Code.Architect.repository.GeneratedFileRepository;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import com.example.Code.Architect.util.FilePathValidator;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/v1/projects")
public class ProjectDownloadController {

    private final ProjectRepository projectRepository;
    private final GeneratedFileRepository generatedFileRepository;
    private final CurrentUserProvider currentUserProvider;

    public ProjectDownloadController(
            ProjectRepository projectRepository,
            GeneratedFileRepository generatedFileRepository,
            CurrentUserProvider currentUserProvider) {

        this.projectRepository = projectRepository;
        this.generatedFileRepository = generatedFileRepository;
        this.currentUserProvider = currentUserProvider;
    }

    @GetMapping("/{projectId}/download")
    public ResponseEntity<byte[]> downloadProject(
            @PathVariable Long projectId) throws IOException {

        Long userId = currentUserProvider.getCurrentUserId();

        Project project = projectRepository
                .findReadableById(projectId, userId)
                .orElseThrow(() ->
                        new ResourceNotFoundException(
                                "Project not found with id: " + projectId
                        )
                );

        List<GeneratedFile> files =
                generatedFileRepository.findByProjectId(projectId);

        if (files == null || files.isEmpty()) {
            throw new IllegalStateException(
                    "No generated files available for download."
            );
        }

        // Ordered map of path -> content; older projects get the Maven Wrapper added here.
        Map<String, String> entries = new LinkedHashMap<>();
        for (GeneratedFile file : files) {
            String path = FilePathValidator.validateAndNormalize(file.getFilePath());
            if (entries.put(path, file.getFileContent() == null ? "" : file.getFileContent()) != null) {
                throw new IllegalStateException("Duplicate generated file path: " + path);
            }
        }
        GeneratedProjectSupport.missingBackendFiles(entries);

        // The zip filesystem can store POSIX permissions, so ./mvnw stays executable after unzip.
        Path zipPath = Files.createTempFile("codearchitect-", ".zip");
        byte[] bytes;
        try {
            Files.delete(zipPath);
            try (FileSystem zip = FileSystems.newFileSystem(zipPath,
                    Map.of("create", "true", "enablePosixFileAttributes", "true"))) {
                for (Map.Entry<String, String> entry : entries.entrySet()) {
                    Path target = zip.getPath(entry.getKey());
                    if (target.getParent() != null) Files.createDirectories(target.getParent());
                    Files.writeString(target, entry.getValue(), StandardCharsets.UTF_8);
                    Files.setPosixFilePermissions(target, PosixFilePermissions.fromString(
                            GeneratedProjectSupport.isExecutable(entry.getKey()) ? "rwxr-xr-x" : "rw-r--r--"));
                }
            }
            bytes = Files.readAllBytes(zipPath);
        } finally {
            Files.deleteIfExists(zipPath);
        }

        String safeName = project.getName()
                .replaceAll("[^a-zA-Z0-9._-]", "-");

        if (safeName.isBlank()) {
            safeName = "project";
        }

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("application/zip"))
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + safeName + ".zip\""
                )
                .body(bytes);
    }
}
