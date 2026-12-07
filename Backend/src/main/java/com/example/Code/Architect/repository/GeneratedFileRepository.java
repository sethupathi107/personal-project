package com.example.Code.Architect.repository;

import com.example.Code.Architect.entity.GeneratedFile;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface GeneratedFileRepository extends JpaRepository<GeneratedFile, Long> {

    List<GeneratedFile> findByProjectId(Long projectId);

    Optional<GeneratedFile> findByProjectIdAndFilePath(Long projectId, String filePath);

    void deleteByProjectId(Long projectId);

    // Path search without loading file contents: rows are [fileId, projectId, filePath].
    @Query("select f.id, f.projectId, f.filePath from GeneratedFile f "
            + "where f.projectId in :projectIds and lower(f.filePath) like :pattern escape '\\' order by f.filePath")
    List<Object[]> searchPaths(@Param("projectIds") List<Long> projectIds,
                               @Param("pattern") String pattern, Pageable page);
}