
package com.example.Code.Architect.service;

import com.example.Code.Architect.entity.User;
import com.example.Code.Architect.entity.UserCredentials;
import com.example.Code.Architect.repository.UserCredentialsRepository;
import com.example.Code.Architect.repository.UserRepository;
import com.example.Code.Architect.security.CredentialEncryptionService;
import com.example.Code.Architect.security.CurrentUserProvider;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.Map;

@Service
public class UserCredentialsService {

    private final UserCredentialsRepository credentialsRepository;
    private final UserRepository userRepository;
    private final CredentialEncryptionService encryptionService;
    private final CurrentUserProvider currentUserProvider;

    public UserCredentialsService(
            UserCredentialsRepository credentialsRepository,
            UserRepository userRepository,
            CredentialEncryptionService encryptionService,
            CurrentUserProvider currentUserProvider) {

        this.credentialsRepository = credentialsRepository;
        this.userRepository = userRepository;
        this.encryptionService = encryptionService;
        this.currentUserProvider = currentUserProvider;
    }

    @Transactional
    public Map<String, Boolean> saveCredentials(
            String geminiKey,
            String githubToken,
            String vercelToken) {
        return saveCredentials(geminiKey, githubToken, vercelToken, null);
    }

    @Transactional
    public Map<String, Boolean> saveCredentials(
            String geminiKey,
            String githubToken,
            String vercelToken,
            String renderApiKey) {

        Long userId = currentUserProvider.getCurrentUserId();

        User user = userRepository.findById(userId)
                .orElseThrow(() ->
                        new IllegalStateException("User not found"));

        UserCredentials credentials =
                credentialsRepository.findByUserId(userId)
                        .orElseGet(() -> {
                            UserCredentials newCredentials =
                                    new UserCredentials();
                            newCredentials.setUser(user);
                            return newCredentials;
                        });

        if (hasValue(geminiKey)) {
            credentials.setGeminiApiKey(
                    encryptionService.encrypt(geminiKey.trim()));
        }

        if (hasValue(githubToken)) {
            credentials.setGithubToken(
                    encryptionService.encrypt(githubToken.trim()));
        }

        if (hasValue(vercelToken)) {
            credentials.setVercelToken(
                    encryptionService.encrypt(vercelToken.trim()));
        }

        if (hasValue(renderApiKey)) {
            credentials.setRenderApiKey(
                    encryptionService.encrypt(renderApiKey.trim()));
        }

        credentialsRepository.save(credentials);

        return getConnectionStatus(credentials);
    }

    @Transactional(readOnly = true)
    public Map<String, Boolean> getConnectionStatus() {

        Long userId = currentUserProvider.getCurrentUserId();

        return credentialsRepository.findByUserId(userId)
                .map(this::getConnectionStatus)
                .orElseGet(() -> {
                    Map<String, Boolean> status =
                            new LinkedHashMap<>();
                    status.put("gemini", false);
                    status.put("github", false);
                    status.put("vercel", false);
                    status.put("render", false);
                    return status;
                });
    }

    private Map<String, Boolean> getConnectionStatus(
            UserCredentials credentials) {

        Map<String, Boolean> status = new LinkedHashMap<>();

        status.put("gemini",
                hasValue(credentials.getGeminiApiKey()));

        status.put("github",
                hasValue(credentials.getGithubToken()));

        status.put("vercel",
                hasValue(credentials.getVercelToken()));

        status.put("render",
                hasValue(credentials.getRenderApiKey()));

        return status;
    }

    @Transactional(readOnly = true)
    public String getGeminiApiKey(Long userId) {
        return getDecryptedCredential(
                userId, CredentialType.GEMINI);
    }

    @Transactional(readOnly = true)
    public String getGithubToken(Long userId) {
        return getDecryptedCredential(
                userId, CredentialType.GITHUB);
    }

    @Transactional(readOnly = true)
    public String getVercelToken(Long userId) {
        return getDecryptedCredential(
                userId, CredentialType.VERCEL);
    }

    @Transactional(readOnly = true)
    public String getRenderApiKey(Long userId) {
        return getDecryptedCredential(
                userId, CredentialType.RENDER);
    }

    private String getDecryptedCredential(
            Long userId, CredentialType type) {

        UserCredentials credentials =
                credentialsRepository.findByUserId(userId)
                        .orElseThrow(() ->
                                new IllegalStateException(
                                        "Credentials not configured"));

        String encryptedValue = switch (type) {
            case GEMINI -> credentials.getGeminiApiKey();
            case GITHUB -> credentials.getGithubToken();
            case VERCEL -> credentials.getVercelToken();
            case RENDER -> credentials.getRenderApiKey();
        };

        if (!hasValue(encryptedValue)) {
            throw new IllegalStateException(
                    type.name() + " credential is not configured");
        }

        return encryptionService.decrypt(encryptedValue);
    }

    private boolean hasValue(String value) {
        return value != null && !value.isBlank();
    }

    private enum CredentialType {
        GEMINI, GITHUB, VERCEL, RENDER
    }
}
