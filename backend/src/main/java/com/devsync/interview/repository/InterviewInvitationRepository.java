package com.devsync.interview.repository;

import com.devsync.interview.model.InterviewInvitation;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InterviewInvitationRepository extends JpaRepository<InterviewInvitation, UUID> {

    Optional<InterviewInvitation> findByToken(String token);

    List<InterviewInvitation> findAllBySessionIdOrderByCreatedAtDesc(UUID sessionId);
}
