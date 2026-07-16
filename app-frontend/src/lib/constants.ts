// constants.ts
//
// Shared display-only constants used across multiple components. Centralized
// here so a value that appears in more than one place (e.g. the model name
// shown in both the header and the composer) only needs to change once.

// The LLM currently backing the chat. Shown in ChatHeader's model line and
// Composer's model-status pill. Update here if the served model changes.
export const MODEL_NAME = "qwen2.5:7b";
