package com.devsync.room.repository;

import com.devsync.room.model.RoomInvitation;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RoomInvitationRepository extends JpaRepository<RoomInvitation, UUID> {

    @Query("""
        SELECT ri FROM RoomInvitation ri
        JOIN FETCH ri.room r
        JOIN FETCH r.project
        JOIN FETCH r.owner
        LEFT JOIN FETCH ri.invitedUser
        WHERE ri.token = :token
        """)
    Optional<RoomInvitation> findByTokenWithRoom(@Param("token") String token);

    @Query("""
        SELECT ri FROM RoomInvitation ri
        LEFT JOIN FETCH ri.invitedUser
        WHERE ri.room.id = :roomId
          AND ri.revoked = false
        ORDER BY ri.createdAt DESC
        """)
    List<RoomInvitation> findActiveByRoomId(@Param("roomId") UUID roomId);
}
