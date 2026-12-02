package com.devsync.rtc.dto;

import java.util.List;

public record RtcConfigResponse(
    String mode,
    int maxMeshParticipants,
    boolean sfuConfigured,
    String livekitUrl,
    List<IceServerConfigDto> iceServers
) {}
