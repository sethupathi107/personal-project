
package com.example.Code.Architect.controller;

import com.example.Code.Architect.service.UserCredentialsService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/me/credentials")
public class UserCredentialsController {

    private final UserCredentialsService credentialsService;

    public UserCredentialsController(
            UserCredentialsService credentialsService) {
        this.credentialsService = credentialsService;
    }

    @PostMapping
    public ResponseEntity<Map<String, Boolean>> saveCredentials(
            @RequestBody CredentialRequest request) {

        Map<String, Boolean> status =
                credentialsService.saveCredentials(
                        request.geminiKey(),
                        request.githubToken(),
                        request.vercelToken(),
                        request.renderApiKey()
                );

        return ResponseEntity.ok(status);
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Boolean>> getStatus() {
        return ResponseEntity.ok(
                credentialsService.getConnectionStatus()
        );
    }

    public record CredentialRequest(
            String geminiKey,
            String githubToken,
            String vercelToken,
            String renderApiKey
    ) {}
}
