package com.devsync.room.controller;

import com.devsync.auth.security.DevSyncUserDetails;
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
import com.devsync.room.service.RoomService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/rooms")
public class RoomController {

    private final RoomService roomService;

    public RoomController(RoomService roomService) {
        this.roomService = roomService;
    }

    @PostMapping
    public ResponseEntity<RoomResponse> createRoom(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CreateRoomRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(roomService.createRoom(principal.getId(), request));
    }

    @GetMapping
    public ResponseEntity<List<RoomResponse>> listRooms(
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(roomService.listRooms(principal.getId()));
    }

    @GetMapping("/{roomIdOrCode}")
    public ResponseEntity<RoomDetailResponse> getRoomDetail(
        @PathVariable String roomIdOrCode,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(roomService.getRoomDetail(roomIdOrCode, principal.getId()));
    }

    @PostMapping("/join")
    public ResponseEntity<RoomDetailResponse> joinRoom(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestBody JoinRoomRequest request
    ) {
        return ResponseEntity.ok(roomService.joinRoom(principal.getId(), request));
    }

    @PostMapping("/{roomId}/invitations")
    public ResponseEntity<RoomInvitationResponse> createInvitation(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CreateInvitationRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(roomService.createInvitation(roomId, principal.getId(), request));
    }

    @PostMapping("/{roomId}/members")
    public ResponseEntity<RoomMemberResponse> addMember(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody AddRoomMemberRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(roomService.addMember(roomId, principal.getId(), request));
    }

    @PutMapping("/{roomId}/members/{memberId}/role")
    public ResponseEntity<RoomMemberResponse> updateMemberRole(
        @PathVariable UUID roomId,
        @PathVariable UUID memberId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody UpdateRoomMemberRoleRequest request
    ) {
        return ResponseEntity.ok(
            roomService.updateMemberRole(roomId, memberId, principal.getId(), request)
        );
    }

    @DeleteMapping("/{roomId}/members/{memberId}")
    public ResponseEntity<Void> removeMember(
        @PathVariable UUID roomId,
        @PathVariable UUID memberId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        roomService.removeMember(roomId, memberId, principal.getId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{roomId}/leave")
    public ResponseEntity<Void> leaveRoom(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        roomService.leaveRoom(roomId, principal.getId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{roomId}/close")
    public ResponseEntity<RoomResponse> closeRoom(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(roomService.closeRoom(roomId, principal.getId()));
    }

    @GetMapping("/{roomId}/messages")
    public ResponseEntity<List<ChatMessageResponse>> listMessages(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(roomService.listMessages(roomId, principal.getId()));
    }

    @PostMapping("/{roomId}/messages")
    public ResponseEntity<ChatMessageResponse> sendMessage(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody SendChatMessageRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(roomService.sendChatMessage(roomId, principal.getId(), request));
    }
}
