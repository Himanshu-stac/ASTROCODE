package com.devsync.version.dto;

public record DiffLineDto(
    String kind,
    Integer oldLineNumber,
    Integer newLineNumber,
    String text
) {}
