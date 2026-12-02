package com.devsync.github.dto;

import java.util.List;

public record GitHubProjectStateDto(
    boolean linked,
    boolean connectionActive,
    GitHubProjectLinkDto link,
    List<GitHubBranchDto> branches,
    List<GitHubCommitDto> commits
) {}
