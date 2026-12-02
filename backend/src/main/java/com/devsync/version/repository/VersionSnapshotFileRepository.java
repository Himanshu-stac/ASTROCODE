package com.devsync.version.repository;

import com.devsync.version.model.VersionSnapshotFile;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface VersionSnapshotFileRepository extends JpaRepository<VersionSnapshotFile, UUID> {

    List<VersionSnapshotFile> findBySnapshotIdInOrderBySnapshotIdAsc(List<UUID> snapshotIds);
}
