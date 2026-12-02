package com.devsync.room.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ConflictException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.model.Project;
import com.devsync.project.service.ProjectAuthorizationService;
import com.devsync.room.dto.AddRoomMemberRequest;
import com.devsync.room.dto.ChatMessageResponse;
import com.devsync.room.dto.CreateInvitationRequest;
import com.devsync.room.dto.CreateRoomRequest;
import com.devsync.room.dto.JoinRoomRequest;
import com.devsync.room.dto.RoomDetailResponse;
import com.devsync.room.dto.RoomInvitationResponse;
import com.devsync.room.dto.RoomMemberResponse;
import com.devsync.room.dto.RoomResponse;
import com.devsync.room.dto.SendChatMessageRequest;
import com.devsync.room.dto.UpdateRoomMemberRoleRequest;
import com.devsync.room.event.RoomAccessRevokedEvent;
import com.devsync.room.event.RoomClosedEvent;
import com.devsync.room.model.ChatMessage;
import com.devsync.room.model.ChatMessageType;
import com.devsync.room.model.CodingRoom;
import com.devsync.room.model.RoomInvitation;
import com.devsync.room.model.RoomMember;
import com.devsync.room.model.RoomRole;
import com.devsync.room.model.RoomStatus;
import com.devsync.room.model.RoomVisibility;
import com.devsync.room.repository.ChatMessageRepository;
import com.devsync.room.repository.CodingRoomRepository;
import com.devsync.room.repository.RoomInvitationRepository;
import com.devsync.room.repository.RoomMemberRepository;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class RoomService {

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final CodingRoomRepository roomRepository;
    private final RoomMemberRepository roomMemberRepository;
    private final RoomInvitationRepository invitationRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final UserRepository userRepository;
    private final ProjectAuthorizationService projectAuthorizationService;
    private final RoomRealtimeService realtimeService;
    private final ApplicationEventPublisher eventPublisher;

    public RoomService(
        CodingRoomRepository roomRepository,
        RoomMemberRepository roomMemberRepository,
        RoomInvitationRepository invitationRepository,
        ChatMessageRepository chatMessageRepository,
        UserRepository userRepository,
        ProjectAuthorizationService projectAuthorizationService,
        RoomRealtimeService realtimeService,
        ApplicationEventPublisher eventPublisher
    ) {
        this.roomRepository = roomRepository;
        this.roomMemberRepository = roomMemberRepository;
        this.invitationRepository = invitationRepository;
        this.chatMessageRepository = chatMessageRepository;
        this.userRepository = userRepository;
        this.projectAuthorizationService = projectAuthorizationService;
        this.realtimeService = realtimeService;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public RoomResponse createRoom(UUID actorId, CreateRoomRequest request) {
        projectAuthorizationService.requireEditorOrOwner(request.projectId(), actorId);
        Project project = projectAuthorizationService.loadProjectOrThrow(request.projectId());
        User owner = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        String roomCode = generateUniqueRoomCode();
        RoomVisibility visibility = request.visibility() != null ? request.visibility() : RoomVisibility.PRIVATE;
        String desc = trimToNull(request.description());

        CodingRoom room = roomRepository.save(
            new CodingRoom(roomCode, request.name().trim(), desc, project, owner, visibility)
        );
        roomMemberRepository.save(new RoomMember(room, owner, RoomRole.OWNER));
        recordSystemMessage(room, owner, owner.getFullName() + " created coding room " + room.getRoomCode());

        return RoomResponse.from(room, RoomRole.OWNER, 1L, 0L);
    }

    @Transactional(readOnly = true)
    public List<RoomResponse> listRooms(UUID actorId) {
        return roomRepository.findAllAccessibleByUserId(actorId).stream()
            .map(room -> {
                RoomRole role = roomMemberRepository.findByRoomIdAndUserId(room.getId(), actorId)
                    .map(RoomMember::getRole)
                    .orElse(RoomRole.VIEWER);
                long memberCount = roomMemberRepository.countByRoomId(room.getId());
                long onlineCount = realtimeService.countOnlineUsers(room.getId());
                return RoomResponse.from(room, role, memberCount, onlineCount);
            })
            .toList();
    }

    @Transactional(readOnly = true)
    public RoomDetailResponse getRoomDetail(String roomIdOrCode, UUID actorId) {
        CodingRoom room = resolveRoomByIdOrCode(roomIdOrCode);
        RoomMember membership = requireRoomMembership(room.getId(), actorId);
        return buildRoomDetail(room, membership.getRole());
    }

    @Transactional
    public RoomDetailResponse joinRoom(UUID actorId, JoinRoomRequest request) {
        User actor = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        String inviteToken = trimToNull(request.inviteToken());
        String roomIdentifier = trimToNull(request.roomIdentifier());
        if (inviteToken == null && roomIdentifier == null) {
            throw new BadRequestException("Provide either a room ID/code or an invitation token");
        }

        if (inviteToken != null) {
            RoomInvitation invitation = invitationRepository.findByTokenWithRoom(inviteToken)
                .orElseThrow(() -> new ResourceNotFoundException("Invitation link is invalid or does not exist"));

            if (invitation.isRevoked() || invitation.getExpiresAt().isBefore(Instant.now())) {
                throw new BadRequestException("This invitation link has expired or been revoked");
            }
            if (invitation.getInvitedUser() != null && !invitation.getInvitedUser().getId().equals(actorId)) {
                throw new AccessDeniedException("This invitation is assigned to a different user");
            }

            CodingRoom room = invitation.getRoom();
            if (room.getStatus() == RoomStatus.CLOSED) {
                throw new BadRequestException("Cannot join a closed coding room");
            }

            RoomMember existing = roomMemberRepository.findByRoomIdAndUserId(room.getId(), actorId).orElse(null);
            if (existing != null) {
                return buildRoomDetail(room, existing.getRole());
            }

            RoomMember joined = roomMemberRepository.save(new RoomMember(room, actor, invitation.getRole()));
            invitation.setAcceptedAt(Instant.now());
            invitationRepository.save(invitation);

            ChatMessageResponse sysMsg = recordSystemMessage(
                room,
                actor,
                actor.getFullName() + " joined the room via invitation (" + joined.getRole() + ")"
            );
            realtimeService.broadcastChatMessage(room.getId(), sysMsg);
            return buildRoomDetail(room, joined.getRole());
        }

        CodingRoom room = resolveRoomByIdOrCode(roomIdentifier);
        if (room.getStatus() == RoomStatus.CLOSED) {
            throw new BadRequestException("Cannot join a closed coding room");
        }

        RoomMember existing = roomMemberRepository.findByRoomIdAndUserId(room.getId(), actorId).orElse(null);
        if (existing != null) {
            return buildRoomDetail(room, existing.getRole());
        }

        if (room.getVisibility() == RoomVisibility.PRIVATE) {
            throw new AccessDeniedException("This room is private; an invitation link is required to join");
        }

        RoomMember joined = roomMemberRepository.save(new RoomMember(room, actor, RoomRole.VIEWER));
        ChatMessageResponse sysMsg = recordSystemMessage(room, actor, actor.getFullName() + " joined the room");
        realtimeService.broadcastChatMessage(room.getId(), sysMsg);
        return buildRoomDetail(room, joined.getRole());
    }

    @Transactional
    public RoomInvitationResponse createInvitation(UUID roomId, UUID actorId, CreateInvitationRequest request) {
        CodingRoom room = loadActiveRoomForOwnerAction(roomId, actorId);
        if (request.role() == RoomRole.OWNER) {
            throw new BadRequestException("Cannot issue OWNER invitations; use EDITOR, VIEWER, or INTERVIEWER");
        }

        User creator = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        User invitedUser = null;
        String identifier = trimToNull(request.identifier());
        if (identifier != null) {
            invitedUser = userRepository.findByEmailIgnoreCase(identifier)
                .or(() -> userRepository.findByUsernameIgnoreCase(identifier))
                .orElseThrow(() -> new ResourceNotFoundException("No user found matching '" + identifier + "'"));
        }

        int hours = request.expiresInHours() != null ? request.expiresInHours() : 48;
        String token = generateInvitationToken();

        RoomInvitation saved = invitationRepository.save(
            new RoomInvitation(
                room,
                token,
                invitedUser,
                request.role(),
                creator,
                Instant.now().plus(hours, ChronoUnit.HOURS)
            )
        );
        return RoomInvitationResponse.from(saved);
    }

    @Transactional
    public RoomMemberResponse addMember(UUID roomId, UUID actorId, AddRoomMemberRequest request) {
        CodingRoom room = loadActiveRoomForOwnerAction(roomId, actorId);
        if (request.role() == RoomRole.OWNER) {
            throw new BadRequestException("Cannot assign additional OWNER role; use EDITOR, VIEWER, or INTERVIEWER");
        }

        String identifier = request.identifier().trim();
        User target = userRepository.findByEmailIgnoreCase(identifier)
            .or(() -> userRepository.findByUsernameIgnoreCase(identifier))
            .orElseThrow(() -> new ResourceNotFoundException("No user found matching '" + identifier + "'"));

        if (roomMemberRepository.existsByRoomIdAndUserId(roomId, target.getId())) {
            throw new ConflictException("User is already a participant in this room");
        }

        RoomMember saved = roomMemberRepository.save(new RoomMember(room, target, request.role()));
        ChatMessageResponse sysMsg = recordSystemMessage(
            room,
            target,
            target.getFullName() + " was added to the room as " + saved.getRole()
        );
        realtimeService.broadcastChatMessage(roomId, sysMsg);
        return RoomMemberResponse.from(saved, realtimeService.isUserOnline(roomId, target.getId()));
    }

    @Transactional
    public RoomMemberResponse updateMemberRole(
        UUID roomId,
        UUID memberId,
        UUID actorId,
        UpdateRoomMemberRoleRequest request
    ) {
        CodingRoom room = loadActiveRoomForOwnerAction(roomId, actorId);
        if (request.role() == RoomRole.OWNER) {
            throw new BadRequestException("Cannot transfer OWNER role via role update");
        }

        RoomMember target = roomMemberRepository.findByIdAndRoomId(memberId, roomId)
            .orElseThrow(() -> new ResourceNotFoundException("Room participant not found"));
        if (target.getRole() == RoomRole.OWNER) {
            throw new BadRequestException("Cannot change the room owner's role");
        }

        target.setRole(request.role());
        RoomMember saved = roomMemberRepository.save(target);
        realtimeService.broadcastRoleUpdated(roomId, saved.getUser().getId(), saved.getRole());

        if (saved.getRole() == RoomRole.VIEWER || saved.getRole() == RoomRole.INTERVIEWER) {
            eventPublisher.publishEvent(
                new RoomAccessRevokedEvent(roomId, room.getProject().getId(), saved.getUser().getId())
            );
        }

        return RoomMemberResponse.from(saved, realtimeService.isUserOnline(roomId, saved.getUser().getId()));
    }

    @Transactional
    public void removeMember(UUID roomId, UUID memberId, UUID actorId) {
        CodingRoom room = loadActiveRoomForOwnerAction(roomId, actorId);
        RoomMember target = roomMemberRepository.findByIdAndRoomId(memberId, roomId)
            .orElseThrow(() -> new ResourceNotFoundException("Room participant not found"));
        if (target.getRole() == RoomRole.OWNER) {
            throw new BadRequestException("Room owner cannot be removed");
        }

        User removedUser = target.getUser();
        roomMemberRepository.delete(target);

        ChatMessageResponse sysMsg = recordSystemMessage(
            room,
            removedUser,
            removedUser.getFullName() + " was removed from the room"
        );
        realtimeService.broadcastChatMessage(roomId, sysMsg);
        realtimeService.notifyMemberRemovedAndDisconnect(roomId, removedUser.getId());
        eventPublisher.publishEvent(
            new RoomAccessRevokedEvent(roomId, room.getProject().getId(), removedUser.getId())
        );
    }

    @Transactional
    public void leaveRoom(UUID roomId, UUID actorId) {
        CodingRoom room = loadRoomOrThrow(roomId);
        RoomMember membership = requireRoomMembership(roomId, actorId);
        if (membership.getRole() == RoomRole.OWNER) {
            throw new BadRequestException("Room owner cannot leave; close the room instead");
        }

        User leavingUser = membership.getUser();
        roomMemberRepository.delete(membership);

        ChatMessageResponse sysMsg = recordSystemMessage(
            room,
            leavingUser,
            leavingUser.getFullName() + " left the room"
        );
        realtimeService.broadcastChatMessage(roomId, sysMsg);
        realtimeService.notifyMemberRemovedAndDisconnect(roomId, leavingUser.getId());
        eventPublisher.publishEvent(
            new RoomAccessRevokedEvent(roomId, room.getProject().getId(), leavingUser.getId())
        );
    }

    @Transactional
    public RoomResponse closeRoom(UUID roomId, UUID actorId) {
        CodingRoom room = loadRoomOrThrow(roomId);
        RoomMember ownerMembership = requireRoomMembership(roomId, actorId);
        if (ownerMembership.getRole() != RoomRole.OWNER) {
            throw new AccessDeniedException("Only the room owner can close this room");
        }
        if (room.getStatus() == RoomStatus.CLOSED) {
            long count = roomMemberRepository.countByRoomId(roomId);
            return RoomResponse.from(room, RoomRole.OWNER, count, 0L);
        }

        room.setStatus(RoomStatus.CLOSED);
        room.setClosedAt(Instant.now());
        CodingRoom saved = roomRepository.saveAndFlush(room);

        User owner = ownerMembership.getUser();
        ChatMessageResponse sysMsg = recordSystemMessage(saved, owner, "Room closed by " + owner.getFullName());
        realtimeService.broadcastChatMessage(roomId, sysMsg);
        realtimeService.notifyRoomClosedAndDisconnectAll(roomId);
        eventPublisher.publishEvent(new RoomClosedEvent(roomId, saved.getProject().getId()));

        long memberCount = roomMemberRepository.countByRoomId(roomId);
        return RoomResponse.from(saved, RoomRole.OWNER, memberCount, 0L);
    }

    @Transactional(readOnly = true)
    public List<ChatMessageResponse> listMessages(UUID roomId, UUID actorId) {
        loadRoomOrThrow(roomId);
        requireRoomMembership(roomId, actorId);
        return chatMessageRepository.findTop100ByRoomIdOrderByCreatedAtAsc(roomId).stream()
            .map(ChatMessageResponse::from)
            .toList();
    }

    @Transactional
    public ChatMessageResponse sendChatMessage(UUID roomId, UUID actorId, SendChatMessageRequest request) {
        CodingRoom room = loadRoomOrThrow(roomId);
        RoomMember membership = requireRoomMembership(roomId, actorId);
        if (room.getStatus() == RoomStatus.CLOSED) {
            throw new BadRequestException("Cannot send messages to a closed coding room");
        }
        String text = request.content().trim();
        if (text.isEmpty()) {
            throw new BadRequestException("Message content cannot be blank");
        }

        User sender = membership.getUser();
        ChatMessage saved = chatMessageRepository.save(
            new ChatMessage(
                room,
                sender,
                sender.getUsername(),
                sender.getFullName(),
                ChatMessageType.CHAT,
                text
            )
        );
        ChatMessageResponse response = ChatMessageResponse.from(saved);
        runAfterCommit(() -> realtimeService.broadcastChatMessage(roomId, response));
        return response;
    }

    private static void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    public RoomMember requireRoomMembership(UUID roomId, UUID userId) {
        if (!roomRepository.existsById(roomId)) {
            throw new ResourceNotFoundException("Coding room not found");
        }
        return roomMemberRepository.findByRoomIdAndUserId(roomId, userId)
            .orElseThrow(() -> new AccessDeniedException("You are not a member of this coding room"));
    }

    private CodingRoom loadRoomOrThrow(UUID roomId) {
        return roomRepository.findByIdWithProjectAndOwner(roomId)
            .orElseThrow(() -> new ResourceNotFoundException("Coding room not found"));
    }

    private CodingRoom loadActiveRoomForOwnerAction(UUID roomId, UUID actorId) {
        CodingRoom room = loadRoomOrThrow(roomId);
        RoomMember membership = requireRoomMembership(roomId, actorId);
        if (membership.getRole() != RoomRole.OWNER) {
            throw new AccessDeniedException("Only the room owner can perform this action");
        }
        if (room.getStatus() == RoomStatus.CLOSED) {
            throw new BadRequestException("This coding room is already closed");
        }
        return room;
    }

    private CodingRoom resolveRoomByIdOrCode(String roomIdOrCode) {
        String trimmed = roomIdOrCode == null ? "" : roomIdOrCode.trim();
        if (trimmed.isEmpty()) {
            throw new BadRequestException("Room identifier is required");
        }
        try {
            UUID uuid = UUID.fromString(trimmed);
            return roomRepository.findByIdWithProjectAndOwner(uuid)
                .orElseThrow(() -> new ResourceNotFoundException("Coding room not found"));
        } catch (IllegalArgumentException ignored) {
            return roomRepository.findByRoomCodeIgnoreCaseWithProjectAndOwner(trimmed)
                .orElseThrow(() -> new ResourceNotFoundException("Coding room not found"));
        }
    }

    private RoomDetailResponse buildRoomDetail(CodingRoom room, RoomRole currentUserRole) {
        Set<UUID> onlineIds = realtimeService.getOnlineUserIds(room.getId());
        List<RoomMemberResponse> participants = roomMemberRepository.findAllByRoomIdWithUser(room.getId())
            .stream()
            .map(m -> RoomMemberResponse.from(m, onlineIds.contains(m.getUser().getId())))
            .toList();

        List<RoomInvitationResponse> invitations = currentUserRole == RoomRole.OWNER
            ? invitationRepository.findActiveByRoomId(room.getId()).stream()
                .map(RoomInvitationResponse::from)
                .toList()
            : List.of();

        List<ChatMessageResponse> messages = chatMessageRepository.findTop100ByRoomIdOrderByCreatedAtAsc(room.getId())
            .stream()
            .map(ChatMessageResponse::from)
            .toList();

        RoomResponse summary = RoomResponse.from(
            room,
            currentUserRole,
            participants.size(),
            onlineIds.size()
        );
        return new RoomDetailResponse(summary, participants, invitations, messages);
    }

    private ChatMessageResponse recordSystemMessage(CodingRoom room, User actor, String text) {
        ChatMessage saved = chatMessageRepository.save(
            new ChatMessage(
                room,
                actor,
                actor.getUsername(),
                actor.getFullName(),
                ChatMessageType.SYSTEM,
                text
            )
        );
        return ChatMessageResponse.from(saved);
    }

    private String generateUniqueRoomCode() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder sb = new StringBuilder("DS-");
            for (int i = 0; i < 4; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            sb.append('-');
            for (int i = 0; i < 4; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            String candidate = sb.toString();
            if (!roomRepository.existsByRoomCodeIgnoreCase(candidate)) {
                return candidate;
            }
        }
        return "DS-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    }

    private static String generateInvitationToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
