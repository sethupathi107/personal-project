package com.example.Code.Architect.controller;

import com.example.Code.Architect.dto.response.ApiResponse;
import com.example.Code.Architect.service.RenderIntegrationService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class RenderController {

    private final RenderIntegrationService renderService;

    public RenderController(RenderIntegrationService renderService) {
        this.renderService = renderService;
    }

    @GetMapping("/render/services")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> services() {
        return ResponseEntity.ok(ApiResponse.success("Render services retrieved", renderService.listMyServices()));
    }

    @GetMapping("/projects/{projectId}/render")
    public ResponseEntity<ApiResponse<Map<String, Object>>> service(@PathVariable Long projectId) {
        return ResponseEntity.ok(ApiResponse.success("Render service retrieved", renderService.projectService(projectId)));
    }

    @PutMapping("/projects/{projectId}/render")
    public ResponseEntity<ApiResponse<Map<String, Object>>> link(@PathVariable Long projectId,
                                                                 @RequestBody Map<String, String> body) {
        return ResponseEntity.ok(ApiResponse.success("Render service linked",
                renderService.link(projectId, body.get("serviceId"))));
    }

    @DeleteMapping("/projects/{projectId}/render")
    public ResponseEntity<ApiResponse<Void>> unlink(@PathVariable Long projectId) {
        renderService.unlink(projectId);
        return ResponseEntity.ok(ApiResponse.success("Render service unlinked", null));
    }

    @GetMapping("/projects/{projectId}/render/deploys")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> deploys(@PathVariable Long projectId) {
        return ResponseEntity.ok(ApiResponse.success("Render deploys retrieved", renderService.listDeploys(projectId)));
    }

    @PostMapping("/projects/{projectId}/render/deploys")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deploy(@PathVariable Long projectId,
                                                                   @RequestBody(required = false) Map<String, Object> body) {
        boolean clearCache = body != null && Boolean.TRUE.equals(body.get("clearCache"));
        return ResponseEntity.ok(ApiResponse.success("Render deploy started", renderService.triggerDeploy(projectId, clearCache)));
    }

    @GetMapping("/projects/{projectId}/render/logs")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> logs(@PathVariable Long projectId) {
        return ResponseEntity.ok(ApiResponse.success("Render logs retrieved", renderService.serviceLogs(projectId)));
    }

    @GetMapping("/projects/{projectId}/render/deploys/{deployId}/logs")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> deployLogs(@PathVariable Long projectId,
                                                                             @PathVariable String deployId) {
        return ResponseEntity.ok(ApiResponse.success("Render build logs retrieved", renderService.deployLogs(projectId, deployId)));
    }

    @GetMapping("/projects/{projectId}/render/env-vars")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> envVars(@PathVariable Long projectId) {
        return ResponseEntity.ok(ApiResponse.success("Environment variables retrieved", renderService.envVars(projectId)));
    }

    @PutMapping("/projects/{projectId}/render/env-vars/{key}")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> setEnvVar(@PathVariable Long projectId,
                                                                            @PathVariable String key,
                                                                            @RequestBody Map<String, String> body) {
        return ResponseEntity.ok(ApiResponse.success("Environment variable saved",
                renderService.setEnvVar(projectId, key, body.get("value"))));
    }

    @DeleteMapping("/projects/{projectId}/render/env-vars/{key}")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> deleteEnvVar(@PathVariable Long projectId,
                                                                               @PathVariable String key) {
        return ResponseEntity.ok(ApiResponse.success("Environment variable deleted",
                renderService.deleteEnvVar(projectId, key)));
    }
}
