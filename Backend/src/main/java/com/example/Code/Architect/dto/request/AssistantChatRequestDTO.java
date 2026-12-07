package com.example.Code.Architect.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

public record AssistantChatRequestDTO(

        @NotBlank(message = "Message is required")
        @Size(max = 4000, message = "Message is too long (maximum 4000 characters)")
        String message,

        @Size(max = 500, message = "Active file path is too long")
        String activeFilePath,

        // Current editor buffer, including changes that are not saved yet.
        @Size(max = 60000, message = "Active file content is too large (maximum 60000 characters)")
        String activeFileContent,

        @Size(max = 20, message = "Conversation history is too long")
        List<@Valid Turn> history,

        // Help center only: the saved conversation to continue (null starts a new one).
        Long conversationId
) {

    public record Turn(
            @Size(max = 20) String role,
            @Size(max = 8000) String content
    ) {
    }
}
