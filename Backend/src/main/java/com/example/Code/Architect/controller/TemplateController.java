package com.example.Code.Architect.controller;

import com.example.Code.Architect.dto.response.ApiResponse;
import com.example.Code.Architect.dto.response.ProjectResponseDTO;
import com.example.Code.Architect.entity.ProjectTemplate;
import com.example.Code.Architect.entity.TemplateFile;
import com.example.Code.Architect.service.TemplateService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/templates")
public class TemplateController {

    private final TemplateService templateService;

    public TemplateController(TemplateService templateService) {
        this.templateService = templateService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<ProjectTemplate>>> list(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String category) {
        return ResponseEntity.ok(ApiResponse.success("Templates retrieved", templateService.list(q, category)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> get(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("Template retrieved", templateService.get(id)));
    }

    @GetMapping("/{id}/files/{fileId}")
    public ResponseEntity<ApiResponse<TemplateFile>> file(@PathVariable Long id, @PathVariable Long fileId) {
        return ResponseEntity.ok(ApiResponse.success("Template file retrieved", templateService.getFile(id, fileId)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<ProjectTemplate>> save(@RequestBody Map<String, Object> body) {
        Object projectId = body.get("projectId");
        ProjectTemplate saved = templateService.saveFromProject(
                projectId == null ? null : Long.valueOf(projectId.toString()),
                (String) body.get("name"), (String) body.get("description"), (String) body.get("category"));
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("Template saved", saved));
    }

    @PostMapping("/{id}/use")
    public ResponseEntity<ApiResponse<ProjectResponseDTO>> use(
            @PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("Project created from template",
                templateService.use(id, body == null ? null : body.get("name"))));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        templateService.delete(id);
        return ResponseEntity.ok(ApiResponse.success("Template deleted", null));
    }
}
