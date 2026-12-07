package com.example.Code.Architect.service;

import com.example.Code.Architect.dto.request.AssistantChatRequestDTO;
import com.example.Code.Architect.dto.response.AssistantChatResponseDTO;
import com.example.Code.Architect.entity.HelpConversation;
import com.example.Code.Architect.entity.HelpMessage;
import com.example.Code.Architect.exception.ResourceNotFoundException;
import com.example.Code.Architect.repository.HelpConversationRepository;
import com.example.Code.Architect.repository.HelpMessageRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/** Saves Help & Support chats per user so they survive reloads and new logins. */
@Service
public class HelpChatService {

    private static final int HISTORY_TURNS = 10;

    private final HelpConversationRepository conversations;
    private final HelpMessageRepository messages;
    private final AssistantService assistantService;
    private final CurrentUserProvider currentUserProvider;

    public HelpChatService(HelpConversationRepository conversations, HelpMessageRepository messages,
                           AssistantService assistantService, CurrentUserProvider currentUserProvider) {
        this.conversations = conversations;
        this.messages = messages;
        this.assistantService = assistantService;
        this.currentUserProvider = currentUserProvider;
    }

    public List<HelpConversation> list() {
        return conversations.findTop50ByUserIdOrderByUpdatedAtDesc(currentUserProvider.getCurrentUserId());
    }

    public List<HelpMessage> messages(Long conversationId) {
        return messages.findByConversationIdOrderByIdAsc(owned(conversationId).getId());
    }

    @Transactional
    public void delete(Long conversationId) {
        HelpConversation conversation = owned(conversationId);
        messages.deleteByConversationId(conversation.getId());
        conversations.delete(conversation);
    }

    /** Not transactional: the user's message stays saved even when the AI call fails. */
    public AssistantChatResponseDTO chat(AssistantChatRequestDTO request) {
        HelpConversation conversation;
        if (request.conversationId() != null) {
            conversation = owned(request.conversationId());
        } else {
            conversation = new HelpConversation();
            conversation.setUserId(currentUserProvider.getCurrentUserId());
            String text = request.message().trim();
            conversation.setTitle(text.length() > 60 ? text.substring(0, 60) : text);
            conversation = conversations.save(conversation);
        }
        Long id = conversation.getId();

        // History comes from the database, not the client.
        List<AssistantChatRequestDTO.Turn> history = messages.findByConversationIdOrderByIdAsc(id).stream()
                .filter(m -> !m.isError())
                .map(m -> new AssistantChatRequestDTO.Turn(m.getRole(), m.getContent()))
                .toList();
        history = history.subList(Math.max(0, history.size() - HISTORY_TURNS), history.size());

        messages.save(new HelpMessage(id, "user", request.message(), false));
        touch(conversation);

        try {
            AssistantChatResponseDTO answer = assistantService.helpChat(new AssistantChatRequestDTO(
                    request.message(), null, null, history, id));
            String reply = answer.reply() == null || answer.reply().isBlank() ? "No answer received." : answer.reply();
            messages.save(new HelpMessage(id, "assistant", reply, false));
            touch(conversation);
            return new AssistantChatResponseDTO(reply, List.of(), id);
        } catch (RuntimeException ex) {
            String text = ex.getMessage() == null ? "The assistant is unavailable right now." : ex.getMessage();
            messages.save(new HelpMessage(id, "assistant", text, true));
            touch(conversation);
            throw ex;
        }
    }

    private void touch(HelpConversation conversation) {
        conversation.setUpdatedAt(Instant.now());
        conversations.save(conversation);
    }

    private HelpConversation owned(Long conversationId) {
        return conversations.findByIdAndUserId(conversationId, currentUserProvider.getCurrentUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
    }
}
