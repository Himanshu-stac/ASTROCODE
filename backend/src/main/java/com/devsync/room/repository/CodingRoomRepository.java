package com.devsync.room.repository;

import com.devsync.room.model.CodingRoom;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CodingRoomRepository extends JpaRepository<CodingRoom, UUID> {

    @Query("""
        SELECT r FROM CodingRoom r
        JOIN FETCH r.project
        JOIN FETCH r.owner
        WHERE r.id = :roomId
        """)
    Optional<CodingRoom> findByIdWithProjectAndOwner(@Param("roomId") UUID roomId);

    @Query("""
        SELECT r FROM CodingRoom r
        JOIN FETCH r.project
        JOIN FETCH r.owner
        WHERE UPPER(r.roomCode) = UPPER(:roomCode)
        """)
    Optional<CodingRoom> findByRoomCodeIgnoreCaseWithProjectAndOwner(@Param("roomCode") String roomCode);

    @Query("""
        SELECT DISTINCT r FROM CodingRoom r
        JOIN FETCH r.project
        JOIN FETCH r.owner
        JOIN RoomMember rm ON rm.room.id = r.id
        WHERE rm.user.id = :userId
        ORDER BY r.updatedAt DESC
        """)
    List<CodingRoom> findAllAccessibleByUserId(@Param("userId") UUID userId);

    boolean existsByRoomCodeIgnoreCase(String roomCode);

    List<CodingRoom> findByProjectId(UUID projectId);
}
