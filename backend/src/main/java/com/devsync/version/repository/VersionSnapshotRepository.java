package com.devsync.version.repository;

import com.devsync.version.model.VersionSnapshot;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface VersionSnapshotRepository extends JpaRepository<VersionSnapshot, UUID> {

    @Query("""
        SELECT DISTINCT v FROM VersionSnapshot v
        LEFT JOIN FETCH v.createdBy
        LEFT JOIN FETCH v.files
        WHERE v.project.id = :projectId
        ORDER BY v.versionNumber DESC
        """)
    List<VersionSnapshot> findAllByProjectIdWithDetails(@Param("projectId") UUID projectId);

    @Query("""
        SELECT DISTINCT v FROM VersionSnapshot v
        LEFT JOIN FETCH v.createdBy
        LEFT JOIN FETCH v.files
        WHERE v.id = :id AND v.project.id = :projectId
        """)
    Optional<VersionSnapshot> findByIdAndProjectIdWithDetails(
        @Param("id") UUID id,
        @Param("projectId") UUID projectId
    );

    @Query("SELECT COALESCE(MAX(v.versionNumber), 0) FROM VersionSnapshot v WHERE v.project.id = :projectId")
    int findMaxVersionNumber(@Param("projectId") UUID projectId);

    Optional<VersionSnapshot> findTopByProjectIdOrderByVersionNumberDesc(UUID projectId);

    List<VersionSnapshot> findByProjectIdAndVersionNumberLessThanEqualOrderByVersionNumberAsc(
        UUID projectId,
        int versionNumber
    );
}
