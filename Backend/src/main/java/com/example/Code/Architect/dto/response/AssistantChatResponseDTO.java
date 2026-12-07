package com.example.Code.Architect.dto.response;

import java.util.List;

public record AssistantChatResponseDTO(
        String reply,
        List<ProposedEdit> edits,
        // Help center only: the saved conversation this reply belongs to.
        Long conversationId
) {

    public AssistantChatResponseDTO(String reply, List<ProposedEdit> edits) {
        this(reply, edits, null);
    }

    /**
     * A change the assistant suggests. Nothing is written to the project
     * until the user applies it from the workspace.
     */
    public record ProposedEdit(
            String filePath,
            String action,
            String summary,
            String content
    ) {
    }
}
