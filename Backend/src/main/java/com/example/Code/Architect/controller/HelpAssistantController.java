package com.example.Code.Architect.controller;

import com.example.Code.Architect.dto.request.AssistantChatRequestDTO;
import com.example.Code.Architect.dto.response.ApiResponse;
import com.example.Code.Architect.dto.response.AssistantChatResponseDTO;
import com.example.Code.Architect.entity.HelpConversation;
import com.example.Code.Architect.entity.HelpMessage;
import com.example.Code.Architect.service.HelpChatService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/help")
public class HelpAssistantController {

    private final HelpChatService helpChatService;

    public HelpAssistantController(HelpChatService helpChatService) {
        this.helpChatService = helpChatService;
    }

    @PostMapping("/assistant")
    public ResponseEntity<ApiResponse<AssistantChatResponseDTO>> chat(
            @Valid @RequestBody AssistantChatRequestDTO request) {
        return ResponseEntity.ok(ApiResponse.success(
                "Assistant replied successfully",
                helpChatService.chat(request)));
    }

    @GetMapping("/conversations")
    public ResponseEntity<ApiResponse<List<HelpConversation>>> conversations() {
        return ResponseEntity.ok(ApiResponse.success("Conversations retrieved", helpChatService.list()));
    }

    @GetMapping("/conversations/{id}/messages")
    public ResponseEntity<ApiResponse<List<HelpMessage>>> messages(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("Messages retrieved", helpChatService.messages(id)));
    }

    @DeleteMapping("/conversations/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        helpChatService.delete(id);
        return ResponseEntity.ok(ApiResponse.success("Conversation deleted", null));
    }
}
