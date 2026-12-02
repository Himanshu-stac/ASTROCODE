package com.devsync.project.repository;

import com.devsync.project.model.Project;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProjectRepository extends JpaRepository<Project, UUID> {

    @Query("""
        SELECT DISTINCT p FROM Project p
        JOIN FETCH p.owner
        JOIN ProjectMember pm ON pm.project.id = p.id
        WHERE pm.user.id = :userId
        ORDER BY p.lastOpenedAt DESC
        """)
    List<Project> findAllAccessibleByUserId(@Param("userId") UUID userId);

    @Query("""
        SELECT DISTINCT p FROM Project p
        JOIN FETCH p.owner
        JOIN ProjectMember pm ON pm.project.id = p.id
        WHERE pm.user.id = :userId
          AND (LOWER(p.name) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(COALESCE(p.description, '')) LIKE LOWER(CONCAT('%', :query, '%')))
        ORDER BY p.lastOpenedAt DESC
        """)
    List<Project> searchAccessibleByUserId(@Param("userId") UUID userId, @Param("query") String query);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Project p WHERE p.id = :projectId")
    void deleteByIdCascading(@Param("projectId") UUID projectId);
}
