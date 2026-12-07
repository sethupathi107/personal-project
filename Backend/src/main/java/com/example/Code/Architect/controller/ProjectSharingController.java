package com.example.Code.Architect.controller;

import com.example.Code.Architect.dto.response.ApiResponse;
import com.example.Code.Architect.service.ProjectSharingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
public class ProjectSharingController {

    private final ProjectSharingService sharingService;

    public ProjectSharingController(ProjectSharingService sharingService) {
        this.sharingService = sharingService;
    }

    @GetMapping("/api/v1/projects/shared")
    public ResponseEntity<ApiResponse<Map<String, Object>>> shared() {
        return ResponseEntity.ok(ApiResponse.success("Shared projects retrieved", sharingService.shared()));
    }

    @GetMapping("/api/v1/search")
    public ResponseEntity<ApiResponse<Map<String, Object>>> search(@RequestParam(defaultValue = "") String q) {
        List<Map<String, Object>> files = sharingService.searchFiles(q);
        return ResponseEntity.ok(ApiResponse.success("Search results", Map.of("files", files)));
    }
}
