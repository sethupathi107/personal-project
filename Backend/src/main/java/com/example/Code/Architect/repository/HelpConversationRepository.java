package com.example.Code.Architect.repository;

import com.example.Code.Architect.entity.HelpConversation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface HelpConversationRepository extends JpaRepository<HelpConversation, Long> {

    List<HelpConversation> findTop50ByUserIdOrderByUpdatedAtDesc(Long userId);

    Optional<HelpConversation> findByIdAndUserId(Long id, Long userId);
}
