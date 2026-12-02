package com.devsync.room.repository;

import com.devsync.room.model.RoomMember;
import com.devsync.room.model.RoomStatus;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RoomMemberRepository extends JpaRepository<RoomMember, UUID> {

    Optional<RoomMember> findByRoomIdAndUserId(UUID roomId, UUID userId);

    @Query("""
        SELECT rm FROM RoomMember rm
        JOIN FETCH rm.user
        WHERE rm.room.id = :roomId AND rm.user.id = :userId
        """)
    Optional<RoomMember> findByRoomIdAndUserIdWithUser(@Param("roomId") UUID roomId, @Param("userId") UUID userId);

    Optional<RoomMember> findByIdAndRoomId(UUID id, UUID roomId);

    boolean existsByRoomIdAndUserId(UUID roomId, UUID userId);

    long countByRoomId(UUID roomId);

    @Query("""
        SELECT rm FROM RoomMember rm
        JOIN FETCH rm.user
        WHERE rm.room.id = :roomId
        ORDER BY rm.joinedAt ASC
        """)
    List<RoomMember> findAllByRoomIdWithUser(@Param("roomId") UUID roomId);

    @Query("""
        SELECT rm FROM RoomMember rm
        JOIN FETCH rm.room r
        JOIN FETCH rm.user
        WHERE r.project.id = :projectId
          AND r.status = :status
          AND rm.user.id = :userId
        """)
    List<RoomMember> findAllByProjectIdAndRoomStatusAndUserId(
        @Param("projectId") UUID projectId,
        @Param("status") RoomStatus status,
        @Param("userId") UUID userId
    );
}
