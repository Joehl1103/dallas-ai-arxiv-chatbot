// One chat turn. `status` tracks render state for streaming/error UI.
export type Role = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  status?: "streaming" | "done" | "error";
}

// The request body sent to the backend POST /ask endpoint.
export interface AskRequest {
  query: string;
  history: ChatMessage[];
  user_id: string;
}
