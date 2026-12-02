package com.devsync.project.repository;

import com.devsync.project.model.ProjectFile;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProjectFileRepository extends JpaRepository<ProjectFile, UUID> {

    @Query("""
        SELECT pf FROM ProjectFile pf
        LEFT JOIN FETCH pf.parent
        WHERE pf.project.id = :projectId
        ORDER BY pf.nodeType DESC, LOWER(pf.name) ASC
        """)
    List<ProjectFile> findAllByProjectIdOrdered(@Param("projectId") UUID projectId);

    Optional<ProjectFile> findByIdAndProjectId(UUID id, UUID projectId);

    long countByProjectId(UUID projectId);

    boolean existsByProjectIdAndParentIdIsNullAndNameIgnoreCase(UUID projectId, String name);

    boolean existsByProjectIdAndParentIdAndNameIgnoreCase(UUID projectId, UUID parentId, String name);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM ProjectFile pf WHERE pf.id = :fileId")
    void deleteByIdCascading(@Param("fileId") UUID fileId);
}
