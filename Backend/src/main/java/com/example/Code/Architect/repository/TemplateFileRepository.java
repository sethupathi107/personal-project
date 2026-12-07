package com.example.Code.Architect.repository;

import com.example.Code.Architect.entity.TemplateFile;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface TemplateFileRepository extends JpaRepository<TemplateFile, Long> {

    List<TemplateFile> findByTemplateIdOrderByFilePathAsc(Long templateId);

    Optional<TemplateFile> findByIdAndTemplateId(Long id, Long templateId);

    void deleteByTemplateId(Long templateId);
}
