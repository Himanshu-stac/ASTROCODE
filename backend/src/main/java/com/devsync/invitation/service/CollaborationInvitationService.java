package com.devsync.invitation.service;

import com.devsync.auth.event.UserEmailVerifiedEvent;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ConflictException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.common.exception.TooManyRequestsException;
import com.devsync.email.service.EmailService;
import com.devsync.email.service.EmailTemplateService;
import com.devsync.invitation.dto.CreateInvitationRequest;
import com.devsync.invitation.dto.InvitationPageResponse;
import com.devsync.invitation.dto.InvitationResponse;
import com.devsync.invitation.model.CollaborationInvitation;
import com.devsync.invitation.model.CollaborationInvitationStatus;
import com.devsync.invitation.repository.CollaborationInvitationRepository;
import com.devsync.notification.model.NotificationType;
import com.devsync.notification.service.NotificationService;
import com.devsync.project.dto.ProjectMemberResponse;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectMemberRepository;
import com.devsync.project.repository.ProjectRepository;
import com.devsync.project.service.ProjectAuthorizationService;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.StringUtils;

@Service
public class CollaborationInvitationService {

    private static final Logger log = LoggerFactory.getLogger(CollaborationInvitationService.class);
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final CollaborationInvitationRepository invitationRepository;
    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository memberRepository;
    private final ProjectAuthorizationService projectAuthorizationService;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final EmailService emailService;
    private final EmailTemplateService templateService;
    private final AppProperties appProperties;

    public CollaborationInvitationService(
        CollaborationInvitationRepository invitationRepository,
        ProjectRepository projectRepository,
        ProjectMemberRepository memberRepository,
        ProjectAuthorizationService projectAuthorizationService,
        UserRepository userRepository,
        NotificationService notificationService,
        EmailService emailService,
        EmailTemplateService templateService,
        AppProperties appProperties
    ) {
        this.invitationRepository = invitationRepository;
        this.projectRepository = projectRepository;
        this.memberRepository = memberRepository;
        this.projectAuthorizationService = projectAuthorizationService;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.emailService = emailService;
        this.templateService = templateService;
        this.appProperties = appProperties;
    }

    @Transactional
    public InvitationResponse createInvitation(UUID projectId, UUID actorId, CreateInvitationRequest request) {
        ProjectMember actorMembership = projectAuthorizationService.requireOwner(projectId, actorId);
        Project project = actorMembership.getProject();
        User inviter = actorMembership.getUser();

        if (request.requestedRole() == null || request.requestedRole() == ProjectRole.OWNER) {
            throw new BadRequestException("Invitations may only grant EDITOR or VIEWER access.");
        }

        String recipientInput = request.recipient().trim();
        Optional<User> targetUserOpt = userRepository.findByEmailIgnoreCase(recipientInput)
            .or(() -> userRepository.findByUsernameIgnoreCase(recipientInput));

        String recipientEmail;
        User targetUser = targetUserOpt.orElse(null);
        if (targetUser != null) {
            recipientEmail = targetUser.getEmail().trim().toLowerCase(Locale.ROOT);
        } else {
            if (!EMAIL_PATTERN.matcher(recipientInput).matches()) {
                throw new BadRequestException(
                    "No user found with that username. Enter a valid email address to invite a collaborator."
                );
            }
            recipientEmail = recipientInput.toLowerCase(Locale.ROOT);
        }

        if ((targetUser != null && targetUser.getId().equals(actorId))
            || recipientEmail.equalsIgnoreCase(inviter.getEmail())) {
            throw new BadRequestException("You cannot invite yourself to a project.");
        }

        if (project.getOwner().getEmail().equalsIgnoreCase(recipientEmail)
            || (targetUser != null && memberRepository.findByProjectIdAndUserId(projectId, targetUser.getId()).isPresent())) {
            throw new ConflictException("This user is already a collaborator on this project.");
        }

        if (invitationRepository.existsByProjectIdAndRecipientEmailIgnoreCaseAndStatus(
            projectId, recipientEmail, CollaborationInvitationStatus.PENDING)) {
            throw new ConflictException("A pending invitation already exists for this recipient.");
        }

        Instant now = Instant.now();
        int expiryDays = Math.max(1, appProperties.getEmail().getCollaborationInviteExpiryDays());
        Instant expiresAt = now.plus(expiryDays, ChronoUnit.DAYS);

        boolean verificationEnforced = emailService.isVerificationEnforced();
        User eligibleRecipient = (targetUser != null
            && (targetUser.isEmailVerified() || !verificationEnforced || !targetUser.isVerificationRequired()))
            ? targetUser
            : null;

        String optionalMessage = StringUtils.hasText(request.message()) ? request.message().trim() : null;
        CollaborationInvitation invitation = new CollaborationInvitation(
            project,
            inviter,
            eligibleRecipient,
            recipientEmail,
            request.requestedRole(),
            optionalMessage,
            expiresAt
        );

        CollaborationInvitation saved;
        try {
            saved = invitationRepository.save(invitation);
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("A pending invitation already exists for this recipient.");
        }

        emailService.queueEmail(
            templateService.buildCollaborationInvitationEmail(
                recipientEmail,
                inviter.getFullName(),
                project.getName(),
                request.requestedRole().name(),
                optionalMessage,
                saved.getId().toString(),
                eligibleRecipient != null
            )
        );

        if (eligibleRecipient != null) {
            notificationService.createNotification(
                eligibleRecipient.getId(),
                NotificationType.COLLABORATION_INVITATION_RECEIVED,
                "Collaboration invitation",
                inviter.getFullName() + " invited you to collaborate on \"" + project.getName()
                    + "\" as " + formatRole(request.requestedRole()) + ".",
                project.getId(),
                saved.getId()
            );
        }

        return InvitationResponse.from(saved);
    }

    @Transactional
    public InvitationPageResponse getProjectInvitations(
        UUID projectId,
        UUID actorId,
        CollaborationInvitationStatus status,
        int page,
        int size
    ) {
        projectAuthorizationService.requireOwner(projectId, actorId);
        int boundedPage = Math.max(0, page);
        int boundedSize = Math.min(50, Math.max(1, size));
        Page<CollaborationInvitation> result = invitationRepository.findByProjectIdAndOptionalStatus(
            projectId,
            status,
            PageRequest.of(boundedPage, boundedSize)
        );
        List<InvitationResponse> items = result.getContent().stream()
            .map(this::expireInPlaceIfNeeded)
            .map(InvitationResponse::from)
            .toList();
        return new InvitationPageResponse(items, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional
    public InvitationPageResponse getReceivedInvitations(
        UUID actorId,
        CollaborationInvitationStatus status,
        String search,
        int page,
        int size
    ) {
        User actor = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (emailService.isVerificationEnforced() && actor.requiresVerification()) {
            return new InvitationPageResponse(List.of(), Math.max(0, page), Math.min(50, Math.max(1, size)), 0, 0);
        }

        int boundedPage = Math.max(0, page);
        int boundedSize = Math.min(50, Math.max(1, size));
        String searchPattern = toSearchPattern(search);
        Page<CollaborationInvitation> result = invitationRepository.findReceived(
            actorId,
            actor.getEmail(),
            status,
            searchPattern,
            PageRequest.of(boundedPage, boundedSize)
        );
        List<InvitationResponse> items = result.getContent().stream()
            .map(this::expireInPlaceIfNeeded)
            .map(InvitationResponse::from)
            .toList();
        return new InvitationPageResponse(items, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional
    public InvitationPageResponse getSentInvitations(
        UUID actorId,
        CollaborationInvitationStatus status,
        String search,
        int page,
        int size
    ) {
        int boundedPage = Math.max(0, page);
        int boundedSize = Math.min(50, Math.max(1, size));
        String searchPattern = toSearchPattern(search);
        Page<CollaborationInvitation> result = invitationRepository.findSent(
            actorId,
            status,
            searchPattern,
            PageRequest.of(boundedPage, boundedSize)
        );
        List<InvitationResponse> items = result.getContent().stream()
            .map(this::expireInPlaceIfNeeded)
            .map(InvitationResponse::from)
            .toList();
        return new InvitationPageResponse(items, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional
    public InvitationResponse getInvitation(UUID invitationId, UUID actorId) {
        CollaborationInvitation invitation = invitationRepository.findByIdWithDetails(invitationId)
            .orElseThrow(() -> new ResourceNotFoundException("Invitation not found"));
        User actor = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        boolean isInviterOrOwner = invitation.getInviter().getId().equals(actorId)
            || invitation.getProject().getOwner().getId().equals(actorId);
        if (!isInviterOrOwner && !isAuthorizedRecipient(invitation, actor)) {
            throw new AccessDeniedException("You do not have permission to view this invitation.");
        }

        expireInPlaceIfNeeded(invitation);
        return InvitationResponse.from(invitation);
    }

    @Transactional
    public ProjectMemberResponse acceptInvitation(UUID invitationId, UUID actorId) {
        CollaborationInvitation invitation = invitationRepository.findByIdForUpdate(invitationId)
            .orElseThrow(() -> new ResourceNotFoundException("Invitation not found"));
        User actor = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (!isAuthorizedRecipient(invitation, actor)) {
            throw new AccessDeniedException("This invitation does not belong to your verified account.");
        }
        if ((emailService.isVerificationEnforced() && actor.requiresVerification())
            || (emailService.isDeliveryOperational() && invitation.getRecipientUser() == null && !actor.isEmailVerified())) {
            throw new AccessDeniedException("Verify your email address before accepting a collaboration invitation.");
        }

        if (invitation.getStatus() == CollaborationInvitationStatus.ACCEPTED) {
            throw new ConflictException("This invitation has already been accepted.");
        }
        if (invitation.getStatus() == CollaborationInvitationStatus.CANCELLED) {
            throw new BadRequestException("This invitation was cancelled by the project owner.");
        }
        if (invitation.getStatus() == CollaborationInvitationStatus.DECLINED) {
            throw new BadRequestException("This invitation has already been declined.");
        }

        Instant now = Instant.now();
        if (invitation.getStatus() == CollaborationInvitationStatus.EXPIRED || invitation.getExpiresAt().isBefore(now)) {
            if (invitation.getStatus() == CollaborationInvitationStatus.PENDING) {
                invitation.setStatus(CollaborationInvitationStatus.EXPIRED);
                invitationRepository.save(invitation);
            }
            throw new BadRequestException("This invitation has expired.");
        }

        Project project = projectRepository.findById(invitation.getProject().getId())
            .orElseThrow(() -> new ResourceNotFoundException("Project no longer exists."));

        // Recheck inviter authorization at acceptance time.
        projectAuthorizationService.requireOwner(project.getId(), invitation.getInviter().getId());

        if (invitation.getRequestedRole() == ProjectRole.OWNER) {
            throw new AccessDeniedException("Invitations cannot grant project ownership.");
        }

        ProjectMember membership = memberRepository.findByProjectIdAndUserId(project.getId(), actor.getId())
            .orElseGet(() -> memberRepository.save(new ProjectMember(project, actor, invitation.getRequestedRole())));

        invitation.setRecipientUser(actor);
        invitation.setStatus(CollaborationInvitationStatus.ACCEPTED);
        invitation.setRespondedAt(now);
        invitationRepository.save(invitation);

        User inviter = invitation.getInviter();
        notificationService.createNotification(
            inviter.getId(),
            NotificationType.COLLABORATION_INVITATION_ACCEPTED,
            "Invitation accepted",
            actor.getFullName() + " accepted your invitation to join \"" + project.getName()
                + "\" as " + formatRole(membership.getRole()) + ".",
            project.getId(),
            invitation.getId()
        );
        emailService.queueEmail(
            templateService.buildInvitationAcceptedEmail(
                inviter.getEmail(),
                inviter.getFullName(),
                actor.getFullName(),
                project.getName(),
                membership.getRole().name()
            )
        );

        return ProjectMemberResponse.from(membership);
    }

    @Transactional
    public InvitationResponse declineInvitation(UUID invitationId, UUID actorId) {
        CollaborationInvitation invitation = invitationRepository.findByIdForUpdate(invitationId)
            .orElseThrow(() -> new ResourceNotFoundException("Invitation not found"));
        User actor = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (!isAuthorizedRecipient(invitation, actor)) {
            throw new AccessDeniedException("This invitation does not belong to your account.");
        }
        if (invitation.getStatus() == CollaborationInvitationStatus.ACCEPTED) {
            throw new ConflictException("Accepted invitations cannot be declined.");
        }
        if (invitation.getStatus() == CollaborationInvitationStatus.CANCELLED) {
            throw new BadRequestException("This invitation has already been cancelled.");
        }
        if (invitation.getStatus() == CollaborationInvitationStatus.DECLINED) {
            return InvitationResponse.from(invitation);
        }

        Instant now = Instant.now();
        if (invitation.getStatus() == CollaborationInvitationStatus.EXPIRED || invitation.getExpiresAt().isBefore(now)) {
            invitation.setStatus(CollaborationInvitationStatus.EXPIRED);
            invitationRepository.save(invitation);
            throw new BadRequestException("This invitation has expired.");
        }

        invitation.setRecipientUser(actor);
        invitation.setStatus(CollaborationInvitationStatus.DECLINED);
        invitation.setRespondedAt(now);
        CollaborationInvitation saved = invitationRepository.save(invitation);

        User inviter = invitation.getInviter();
        notificationService.createNotification(
            inviter.getId(),
            NotificationType.COLLABORATION_INVITATION_DECLINED,
            "Invitation declined",
            actor.getFullName() + " declined your invitation to collaborate on \"" + invitation.getProject().getName() + "\".",
            invitation.getProject().getId(),
            saved.getId()
        );
        emailService.queueEmail(
            templateService.buildInvitationDeclinedEmail(
                inviter.getEmail(),
                inviter.getFullName(),
                actor.getFullName(),
                invitation.getProject().getName()
            )
        );

        return InvitationResponse.from(saved);
    }

    @Transactional
    public InvitationResponse cancelInvitation(UUID invitationId, UUID actorId) {
        CollaborationInvitation invitation = invitationRepository.findByIdForUpdate(invitationId)
            .orElseThrow(() -> new ResourceNotFoundException("Invitation not found"));
        projectAuthorizationService.requireOwner(invitation.getProject().getId(), actorId);

        if (invitation.getStatus() == CollaborationInvitationStatus.ACCEPTED) {
            throw new ConflictException("This invitation was already accepted. Manage the collaborator in Active Collaborators.");
        }
        if (invitation.getStatus() != CollaborationInvitationStatus.PENDING) {
            throw new BadRequestException("Only pending invitations can be cancelled.");
        }

        Instant now = Instant.now();
        invitation.setStatus(CollaborationInvitationStatus.CANCELLED);
        invitation.setCancelledAt(now);
        CollaborationInvitation saved = invitationRepository.save(invitation);

        if (saved.getRecipientUser() != null) {
            notificationService.createNotification(
                saved.getRecipientUser().getId(),
                NotificationType.COLLABORATION_INVITATION_CANCELLED,
                "Invitation cancelled",
                invitation.getInviter().getFullName() + " cancelled the invitation to collaborate on \""
                    + invitation.getProject().getName() + "\".",
                invitation.getProject().getId(),
                saved.getId()
            );
        }

        return InvitationResponse.from(saved);
    }

    @Transactional
    public InvitationResponse resendInvitation(UUID invitationId, UUID actorId) {
        CollaborationInvitation invitation = invitationRepository.findByIdForUpdate(invitationId)
            .orElseThrow(() -> new ResourceNotFoundException("Invitation not found"));
        projectAuthorizationService.requireOwner(invitation.getProject().getId(), actorId);

        if (invitation.getStatus() != CollaborationInvitationStatus.PENDING) {
            throw new BadRequestException("Only pending invitations can be resent.");
        }

        Instant now = Instant.now();
        int cooldownSeconds = Math.max(10, appProperties.getEmail().getCollaborationInviteResendCooldownSeconds());
        long elapsed = Duration.between(invitation.getLastSentAt(), now).getSeconds();
        if (elapsed < cooldownSeconds) {
            long remaining = cooldownSeconds - Math.max(0L, elapsed);
            throw new TooManyRequestsException(
                "Please wait " + remaining + " seconds before resending this invitation.",
                remaining
            );
        }

        int expiryDays = Math.max(1, appProperties.getEmail().getCollaborationInviteExpiryDays());
        invitation.setLastSentAt(now);
        invitation.setExpiresAt(now.plus(expiryDays, ChronoUnit.DAYS));
        CollaborationInvitation saved = invitationRepository.save(invitation);

        emailService.queueEmail(
            templateService.buildCollaborationInvitationEmail(
                saved.getRecipientEmail(),
                saved.getInviter().getFullName(),
                saved.getProject().getName(),
                saved.getRequestedRole().name(),
                saved.getInvitationMessage(),
                saved.getId().toString(),
                saved.getRecipientUser() != null
            )
        );

        return InvitationResponse.from(saved);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onUserEmailVerified(UserEmailVerifiedEvent event) {
        attachVerifiedUserToPendingInvitations(event.userId(), event.email());
    }

    @Transactional
    public void attachVerifiedUserToPendingInvitations(UUID userId, String email) {
        if (userId == null || !StringUtils.hasText(email)) return;
        User verifiedUser = userRepository.findById(userId).orElse(null);
        if (verifiedUser == null) return;

        List<CollaborationInvitation> pending = invitationRepository.findUnlinkedPendingByEmail(email.trim());
        Instant now = Instant.now();
        for (CollaborationInvitation invitation : pending) {
            if (invitation.getExpiresAt().isBefore(now)) {
                invitation.setStatus(CollaborationInvitationStatus.EXPIRED);
                invitationRepository.save(invitation);
                continue;
            }
            invitation.setRecipientUser(verifiedUser);
            invitationRepository.save(invitation);
            notificationService.createNotification(
                verifiedUser.getId(),
                NotificationType.COLLABORATION_INVITATION_RECEIVED,
                "Collaboration invitation",
                invitation.getInviter().getFullName() + " invited you to collaborate on \""
                    + invitation.getProject().getName() + "\" as " + formatRole(invitation.getRequestedRole()) + ".",
                invitation.getProject().getId(),
                invitation.getId()
            );
        }
    }

    @Scheduled(cron = "0 */15 * * * *")
    @Transactional
    public void expireOverdueInvitations() {
        List<CollaborationInvitation> overdue = invitationRepository.findExpiredPending(Instant.now());
        for (CollaborationInvitation invitation : overdue) {
            invitation.setStatus(CollaborationInvitationStatus.EXPIRED);
            invitationRepository.save(invitation);
            if (invitation.getRecipientUser() != null) {
                notificationService.createNotification(
                    invitation.getRecipientUser().getId(),
                    NotificationType.COLLABORATION_INVITATION_EXPIRED,
                    "Invitation expired",
                    "Your invitation to collaborate on \"" + invitation.getProject().getName() + "\" has expired.",
                    invitation.getProject().getId(),
                    invitation.getId()
                );
            }
        }
        if (!overdue.isEmpty()) {
            log.info("Marked {} collaboration invitation(s) as expired", overdue.size());
        }
    }

    private CollaborationInvitation expireInPlaceIfNeeded(CollaborationInvitation invitation) {
        if (invitation.getStatus() == CollaborationInvitationStatus.PENDING
            && invitation.getExpiresAt().isBefore(Instant.now())) {
            invitation.setStatus(CollaborationInvitationStatus.EXPIRED);
            return invitationRepository.save(invitation);
        }
        return invitation;
    }

    private boolean isAuthorizedRecipient(CollaborationInvitation invitation, User actor) {
        if (actor == null) return false;
        boolean emailMatches = actor.getEmail() != null
            && actor.getEmail().equalsIgnoreCase(invitation.getRecipientEmail());
        if (invitation.getRecipientUser() != null) {
            return invitation.getRecipientUser().getId().equals(actor.getId()) && emailMatches;
        }
        if (!emailMatches) {
            return false;
        }
        if (emailService.isDeliveryOperational()) {
            return actor.isEmailVerified() || !actor.requiresVerification();
        }
        return !emailService.isVerificationEnforced() || actor.isEmailVerified() || !actor.requiresVerification();
    }

    private String toSearchPattern(String search) {
        if (!StringUtils.hasText(search)) return null;
        return "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
    }

    private String formatRole(ProjectRole role) {
        return switch (role) {
            case OWNER -> "Owner";
            case EDITOR -> "Editor";
            case VIEWER -> "Viewer";
        };
    }
}
