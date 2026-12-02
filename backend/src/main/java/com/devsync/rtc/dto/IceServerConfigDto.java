package com.devsync.rtc.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record IceServerConfigDto(
    List<String> urls,
    String username,
    String credential
) {}
