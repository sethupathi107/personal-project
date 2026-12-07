package com.example.Code.Architect.repository;

import com.example.Code.Architect.entity.HelpMessage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface HelpMessageRepository extends JpaRepository<HelpMessage, Long> {

    List<HelpMessage> findByConversationIdOrderByIdAsc(Long conversationId);

    void deleteByConversationId(Long conversationId);
}
