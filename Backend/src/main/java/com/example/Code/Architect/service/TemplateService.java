package com.example.Code.Architect.service;

import com.example.Code.Architect.constants.ProjectStatus;
import com.example.Code.Architect.dto.response.ProjectResponseDTO;
import com.example.Code.Architect.entity.GeneratedFile;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.entity.ProjectConfig;
import com.example.Code.Architect.entity.ProjectTemplate;
import com.example.Code.Architect.entity.TemplateFile;
import com.example.Code.Architect.exception.ResourceNotFoundException;
import com.example.Code.Architect.repository.GeneratedFileRepository;
import com.example.Code.Architect.repository.ProjectConfigRepository;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.repository.ProjectTemplateRepository;
import com.example.Code.Architect.repository.TemplateFileRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Template library. Templates are snapshots: saving copies a project's config and files,
 * and using a template copies them into a new project, so neither side can change the other.
 */
@Service
public class TemplateService implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(TemplateService.class);

    private final ProjectTemplateRepository templateRepository;
    private final TemplateFileRepository templateFileRepository;
    private final ProjectRepository projectRepository;
    private final ProjectConfigRepository configRepository;
    private final GeneratedFileRepository fileRepository;
    private final CurrentUserProvider currentUserProvider;
    private final NotificationService notificationService;

    public TemplateService(
            ProjectTemplateRepository templateRepository,
            TemplateFileRepository templateFileRepository,
            ProjectRepository projectRepository,
            ProjectConfigRepository configRepository,
            GeneratedFileRepository fileRepository,
            CurrentUserProvider currentUserProvider,
            NotificationService notificationService) {
        this.templateRepository = templateRepository;
        this.templateFileRepository = templateFileRepository;
        this.projectRepository = projectRepository;
        this.configRepository = configRepository;
        this.fileRepository = fileRepository;
        this.currentUserProvider = currentUserProvider;
        this.notificationService = notificationService;
    }

    // ----- Built-in templates (same set as the Create Project quick start) -----

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (templateRepository.existsByOwnerIdIsNull()) return;
        builtIn("E-commerce Store", "Commerce", "Online store with product catalogue, cart, checkout and order history.",
                "FULLSTACK", "React", "Spring Boot", "MySQL",
                "Product catalogue with search and filters", "Shopping cart", "Checkout and order history",
                "User authentication", "Admin product management");
        builtIn("Task Manager", "Productivity", "Kanban-style task board with projects, due dates and assignees.",
                "FULLSTACK", "React", "Express", "MongoDB",
                "Kanban board with drag-and-drop columns", "Projects and labels", "Due dates and reminders",
                "User authentication", "Activity history");
        builtIn("Blog / CMS", "Content", "Publishing platform with posts, categories, comments and an editor dashboard.",
                "FULLSTACK", "React", "Express", "MySQL",
                "Rich-text post editor", "Categories and tags", "Comments with moderation",
                "Author dashboard", "SEO-friendly post pages");
        builtIn("Booking System", "Booking", "Appointment booking with availability calendar and confirmations.",
                "FULLSTACK", "React", "Spring Boot", "MySQL",
                "Service and staff listings", "Availability calendar", "Booking and cancellation",
                "Email confirmations", "Admin schedule management");
        builtIn("Analytics Dashboard", "Analytics", "KPI dashboard with charts, filters and CSV export.",
                "FULLSTACK", "React", "Flask", "MySQL",
                "KPI summary cards", "Interactive charts", "Date-range filters", "CSV export", "Role-based access");
        builtIn("REST API Service", "API", "Documented REST API for a restaurant menu and orders.",
                "BACKEND", "", "Spring Boot", "MySQL",
                "CRUD endpoints for menu items", "Order placement and status", "JWT authentication",
                "Input validation", "OpenAPI documentation");
        log.info("Seeded built-in project templates.");
    }

    private void builtIn(String name, String category, String description, String type,
                         String frontend, String backend, String database, String... features) {
        ProjectTemplate t = new ProjectTemplate();
        t.setName(name);
        t.setCategory(category);
        t.setDescription(description);
        t.setProjectType(type);
        t.setArchitecture("MONOLITHIC");
        t.setFrontendFramework(frontend);
        t.setBackendFramework(backend);
        t.setDatabaseType(database);
        t.setFeatures(String.join("\n", features));
        templateRepository.save(t);
    }

    // ----- Queries -----

    @Transactional(readOnly = true)
    public List<ProjectTemplate> list(String query, String category) {
        String q = query == null ? "" : query.trim().toLowerCase();
        return templateRepository.findVisibleTo(currentUserProvider.getCurrentUserId()).stream()
                .filter(t -> category == null || category.isBlank() || category.equalsIgnoreCase(t.getCategory()))
                .filter(t -> q.isEmpty() || (t.getName() + " " + t.getDescription() + " " + t.getFeatures())
                        .toLowerCase().contains(q))
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(Long id) {
        ProjectTemplate template = visible(id);
        List<Map<String, Object>> files = templateFileRepository.findByTemplateIdOrderByFilePathAsc(id).stream()
                .map(f -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", f.getId());
                    row.put("filePath", f.getFilePath());
                    row.put("fileType", f.getFileType());
                    return row;
                })
                .toList();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("template", template);
        result.put("files", files);
        return result;
    }

    @Transactional(readOnly = true)
    public TemplateFile getFile(Long id, Long fileId) {
        visible(id);
        return templateFileRepository.findByIdAndTemplateId(fileId, id)
                .orElseThrow(() -> new ResourceNotFoundException("Template file not found"));
    }

    // ----- Save a project as a template -----

    @Transactional
    public ProjectTemplate saveFromProject(Long projectId, String name, String description, String category) {
        Long me = currentUserProvider.getCurrentUserId();
        if (projectId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "projectId is required.");
        Project project = projectRepository.findReadableById(projectId, me)
                .orElseThrow(() -> new ResourceNotFoundException("Project not found with id: " + projectId));

        ProjectTemplate t = new ProjectTemplate();
        t.setOwnerId(me);
        t.setName(required(name, project.getName(), 120));
        t.setDescription(description == null || description.isBlank() ? project.getDescription() : description.trim());
        t.setCategory(required(category, "Custom", 60));
        t.setSourceProjectName(project.getName());
        configRepository.findByProjectId(projectId).ifPresent(c -> {
            t.setProjectType(c.getProjectType());
            t.setArchitecture(c.getArchitecture());
            t.setFrontendFramework(c.getFrontendFramework());
            t.setBackendFramework(c.getBackendFramework());
            t.setDatabaseType(c.getDatabaseType());
        });
        List<GeneratedFile> files = fileRepository.findByProjectId(projectId);
        t.setFileCount(files.size());
        ProjectTemplate saved = templateRepository.save(t);
        templateFileRepository.saveAll(files.stream()
                .map(f -> new TemplateFile(saved.getId(), f.getFilePath(), f.getFileType(), f.getFileContent()))
                .toList());
        return saved;
    }

    // ----- Create a new project from a template -----

    @Transactional
    public ProjectResponseDTO use(Long id, String name) {
        Long me = currentUserProvider.getCurrentUserId();
        ProjectTemplate t = visible(id);

        String description = t.getDescription() == null ? "" : t.getDescription();
        if (t.getFeatures() != null && !t.getFeatures().isBlank()) {
            description = (description + "\n\nKey features: " + String.join(", ", t.getFeatures().split("\n"))).trim();
        }
        Project project = projectRepository.save(new Project(me, required(name, t.getName(), 120), description));

        configRepository.save(new ProjectConfig(project.getId(), t.getProjectType(), t.getArchitecture(),
                t.getBackendFramework(), t.getFrontendFramework(), t.getDatabaseType()));

        List<TemplateFile> files = templateFileRepository.findByTemplateIdOrderByFilePathAsc(id);
        if (!files.isEmpty()) {
            fileRepository.saveAll(files.stream()
                    .map(f -> new GeneratedFile(project.getId(), f.getFilePath(), f.getFileType(), f.getFileContent()))
                    .toList());
            project.setStatus(ProjectStatus.GENERATED);
            project.setGenerationProgress(100);
            project.setGenerationStage("COMPLETED");
            project.setTotalFiles(files.size());
            project.setGeneratedFiles(files.size());
            project.setGenerationMessage("Created from template '" + t.getName() + "'.");
            projectRepository.save(project);
        }

        try {
            notificationService.log(project.getId(), "Project created from template",
                    "Project '" + project.getName() + "' was created from the '" + t.getName() + "' template.");
        } catch (RuntimeException e) {
            log.warn("Could not create template notification: {}", e.getMessage());
        }
        return ProjectResponseDTO.fromEntity(project);
    }

    @Transactional
    public void delete(Long id) {
        ProjectTemplate t = visible(id);
        if (t.isBuiltIn() || !t.getOwnerId().equals(currentUserProvider.getCurrentUserId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Built-in templates cannot be deleted.");
        }
        templateFileRepository.deleteByTemplateId(id);
        templateRepository.delete(t);
    }

    private ProjectTemplate visible(Long id) {
        return templateRepository.findVisibleById(id, currentUserProvider.getCurrentUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Template not found with id: " + id));
    }

    private static String required(String value, String fallback, int max) {
        String v = value == null || value.isBlank() ? fallback : value.trim();
        if (v == null || v.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name is required.");
        return v.length() > max ? v.substring(0, max) : v;
    }
}
