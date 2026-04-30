export type AgentResponse =
  | {
      type: "message";
      content: string;
      agent?: string;
    }
  | {
      type: "file_read";
      file_path: string;
      content: string;
      size_bytes: number;
    }
  | {
      type: "file_write";
      file_path: string;
      content: string;
      size_bytes: number;
      message?: string;
    }
  | {
      type: "files_list";
      directory: string;
      entries: Array<{
        name: string;
        type: "file" | "directory";
        size_bytes?: number;
        path: string;
      }>;
    }
  | {
      type: "edit_file";
      file: string;
      content: string;
      details?: Record<string, any>;
    }
  | {
      type: "error";
      content: string;
    }
  | {
      type: "tool_call";
      content: string;
      details?: Record<string, any>;
    }
  | {
      type: "tool_calls";
      content: string;
      tool_calls?: any[];
      agent?: string;
    };

export async function callAgent(
  message: string,
  context: any,
  baseUrl: string
): Promise<AgentResponse> {
  try {
    console.log("[Agent Client] Sending message to:", baseUrl + "/chat");
    console.log("[Agent Client] Context includes workspace_root:", context.workspace_root);

    const res = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message,
        context,
      }),
    });

    console.log("[Agent Client] Response status:", res.status);

    if (!res.ok) {
      const error = await res.text();
      console.error("[Agent Client] Error response:", error);
      throw new Error(`Agent error: ${res.status} ${res.statusText}`);
    }

    const data = await res.json();
    console.log("[Agent Client] Response received:", data);

    return data as AgentResponse;
  } catch (error) {
    console.error("[Agent Client] Exception:", error);
    throw error;
  }
}