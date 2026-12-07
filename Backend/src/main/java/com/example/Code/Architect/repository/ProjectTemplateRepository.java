package com.example.Code.Architect.repository;

import com.example.Code.Architect.entity.ProjectTemplate;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ProjectTemplateRepository extends JpaRepository<ProjectTemplate, Long> {

    boolean existsByOwnerIdIsNull();

    @Query("select t from ProjectTemplate t where t.ownerId is null or t.ownerId = :userId "
            + "order by case when t.ownerId is null then 0 else 1 end, t.createdAt desc")
    List<ProjectTemplate> findVisibleTo(@Param("userId") Long userId);

    @Query("select t from ProjectTemplate t where t.id = :id and (t.ownerId is null or t.ownerId = :userId)")
    Optional<ProjectTemplate> findVisibleById(@Param("id") Long id, @Param("userId") Long userId);
}
