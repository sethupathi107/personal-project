package com.example.Code.Architect.entity;

import jakarta.persistence.*;

import java.time.Instant;

/** One message in a Help & Support conversation. role is "user" or "assistant". */
@Entity
@Table(name = "help_messages", indexes = @Index(columnList = "conversation_id"))
public class HelpMessage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "conversation_id", nullable = false)
    private Long conversationId;

    @Column(nullable = false, length = 10)
    private String role;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String content;

    @Column(nullable = false)
    private boolean error;

    private Instant createdAt = Instant.now();

    public HelpMessage() {
    }

    public HelpMessage(Long conversationId, String role, String content, boolean error) {
        this.conversationId = conversationId;
        this.role = role;
        this.content = content;
        this.error = error;
    }

    public Long getId() { return id; }
    public Long getConversationId() { return conversationId; }
    public String getRole() { return role; }
    public String getContent() { return content; }
    public boolean isError() { return error; }
    public Instant getCreatedAt() { return createdAt; }
}
