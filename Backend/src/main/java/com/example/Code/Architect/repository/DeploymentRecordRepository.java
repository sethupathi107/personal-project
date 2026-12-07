package com.example.Code.Architect.repository;

import com.example.Code.Architect.entity.DeploymentRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface DeploymentRecordRepository extends JpaRepository<DeploymentRecord, Long> {

    Optional<DeploymentRecord> findByPlatformAndDeploymentId(String platform, String deploymentId);

    List<DeploymentRecord> findByProjectIdInOrderByCreatedAtDesc(Collection<Long> projectIds);

    @Modifying
    @Query("delete from DeploymentRecord d where d.projectId = :projectId")
    void deleteByProjectId(@Param("projectId") Long projectId);
}
