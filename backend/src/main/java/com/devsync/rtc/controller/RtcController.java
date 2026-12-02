package com.devsync.rtc.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.rtc.dto.CallParticipantDto;
import com.devsync.rtc.dto.RtcConfigResponse;
import com.devsync.rtc.service.RtcSignalingService;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/rooms/{roomId}/rtc")
public class RtcController {

    private final RtcSignalingService rtcSignalingService;

    public RtcController(RtcSignalingService rtcSignalingService) {
        this.rtcSignalingService = rtcSignalingService;
    }

    @GetMapping("/config")
    public ResponseEntity<RtcConfigResponse> getRtcConfig(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(rtcSignalingService.getRtcConfig(roomId, principal.getId()));
    }

    @GetMapping("/participants")
    public ResponseEntity<List<CallParticipantDto>> getCallParticipants(
        @PathVariable UUID roomId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(rtcSignalingService.getCallParticipants(roomId, principal.getId()));
    }
}
