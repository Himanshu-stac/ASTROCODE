package com.devsync.collaboration.repository;

import com.devsync.collaboration.model.DocumentUpdate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentUpdateRepository extends JpaRepository<DocumentUpdate, UUID> {

    List<DocumentUpdate> findAllByFileIdOrderByBatchSeqAsc(UUID fileId);

    @Query("SELECT COALESCE(MAX(du.batchSeq), 0) FROM DocumentUpdate du WHERE du.file.id = :fileId")
    long findMaxBatchSeqByFileId(@Param("fileId") UUID fileId);

    long countByFileId(UUID fileId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM DocumentUpdate du WHERE du.file.id = :fileId")
    void deleteAllByFileId(@Param("fileId") UUID fileId);
}
