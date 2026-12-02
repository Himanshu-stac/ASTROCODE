package com.devsync.github.repository;

import com.devsync.github.model.ProjectGitHubLink;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProjectGitHubLinkRepository extends JpaRepository<ProjectGitHubLink, UUID> {

    Optional<ProjectGitHubLink> findByProjectId(UUID projectId);
}
