package com.devsync.execution.repository;

import com.devsync.execution.model.ExecutionHistory;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExecutionHistoryRepository extends JpaRepository<ExecutionHistory, UUID> {

    List<ExecutionHistory> findTop25ByUserIdOrderByCreatedAtDesc(UUID userId);

    List<ExecutionHistory> findTop25ByProjectIdOrderByCreatedAtDesc(UUID projectId);
}
