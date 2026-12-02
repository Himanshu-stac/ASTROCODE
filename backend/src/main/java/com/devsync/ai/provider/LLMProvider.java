package com.devsync.ai.provider;

public interface LLMProvider {

    String getName();

    String getDefaultModel();

    LLMResponse generate(LLMRequest request);
}
