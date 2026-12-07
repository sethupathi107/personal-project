
package com.example.Code.Architect.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(
    name = "user_credentials",
    uniqueConstraints = @UniqueConstraint(columnNames = "user_id")
)
public class UserCredentials {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "gemini_api_key", columnDefinition = "TEXT")
    private String geminiApiKey;

    @Column(name = "github_token", columnDefinition = "TEXT")
    private String githubToken;

    @Column(name = "vercel_token", columnDefinition = "TEXT")
    private String vercelToken;

    @Column(name = "render_api_key", columnDefinition = "TEXT")
    private String renderApiKey;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    @PreUpdate
    public void updateTimestamp() {
        updatedAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }

    public String getGeminiApiKey() {
        return geminiApiKey;
    }

    public void setGeminiApiKey(String geminiApiKey) {
        this.geminiApiKey = geminiApiKey;
    }

    public String getGithubToken() {
        return githubToken;
    }

    public void setGithubToken(String githubToken) {
        this.githubToken = githubToken;
    }

    public String getVercelToken() {
        return vercelToken;
    }

    public void setVercelToken(String vercelToken) {
        this.vercelToken = vercelToken;
    }

    public String getRenderApiKey() {
        return renderApiKey;
    }

    public void setRenderApiKey(String renderApiKey) {
        this.renderApiKey = renderApiKey;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }
}
