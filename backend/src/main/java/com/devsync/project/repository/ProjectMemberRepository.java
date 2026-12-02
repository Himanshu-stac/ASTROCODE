package com.devsync.project.repository;

import com.devsync.project.model.ProjectMember;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProjectMemberRepository extends JpaRepository<ProjectMember, UUID> {

    Optional<ProjectMember> findByProjectIdAndUserId(UUID projectId, UUID userId);

    Optional<ProjectMember> findByIdAndProjectId(UUID id, UUID projectId);

    @Query("""
        SELECT pm FROM ProjectMember pm
        JOIN FETCH pm.user
        WHERE pm.project.id = :projectId
        ORDER BY pm.joinedAt ASC
        """)
    List<ProjectMember> findAllByProjectIdWithUser(@Param("projectId") UUID projectId);

    long countByProjectId(UUID projectId);

    boolean existsByProjectIdAndUserId(UUID projectId, UUID userId);
}
