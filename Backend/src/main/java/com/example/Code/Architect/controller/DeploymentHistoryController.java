package com.example.Code.Architect.controller;

import com.example.Code.Architect.dto.response.ApiResponse;
import com.example.Code.Architect.service.DeploymentHistoryService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/deployments")
public class DeploymentHistoryController {

    private final DeploymentHistoryService historyService;

    public DeploymentHistoryController(DeploymentHistoryService historyService) {
        this.historyService = historyService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> list(
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) String platform,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to) {
        return ResponseEntity.ok(ApiResponse.success("Deployments retrieved",
                historyService.list(projectId, platform, status, from, to)));
    }

    @PostMapping("/sync")
    public ResponseEntity<ApiResponse<Map<String, Object>>> sync(@RequestParam(required = false) Long projectId) {
        return ResponseEntity.ok(ApiResponse.success("Deployments synced", historyService.sync(projectId)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> get(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("Deployment retrieved", historyService.get(id)));
    }

    @GetMapping("/{id}/logs")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> logs(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("Deployment logs retrieved", historyService.logs(id)));
    }
}
