/**
 * Agent Client - Communication with Local Agent Server
 *
 * Handles all HTTP communication with the local agent server running
 * at localhost:3000. Defines the response types and network logic.
 */

/**
 * Union type representing all possible response types from the agent server
 *
 * The agent can respond with various types of actions:
 * - message: Simple text response
 * - file_read: File content read operation
 * - file_write: File creation/write operation
 * - files_list: Directory listing
 * - edit_file: File editing operation
 * - tool_call/tool_calls: Tool invocation responses
 * - error: Error response
 */
export type AgentResponse =
  | {
      type: 'message';
      content: string;
      agent?: string;
    }
  | {
      type: 'file_read';
      file_path: string;
      content: string;
      size_bytes: number;
    }
  | {
      type: 'file_write';
      file_path: string;
      content: string;
      size_bytes: number;
      message?: string;
    }
  | {
      type: 'files_list';
      directory: string;
      entries: Array<{
        name: string;
        type: 'file' | 'directory';
        size_bytes?: number;
        path: string;
      }>;
    }
  | {
      type: 'edit_file';
      file: string;
      content: string;
      details?: Record<string, unknown>;
    }
  | {
      type: 'error';
      content: string;
    }
  | {
      type: 'tool_call';
      content: string;
      details?: Record<string, unknown>;
    }
  | {
      type: 'tool_calls';
      content: string;
      tool_calls?: unknown[];
      agent?: string;
    };

/**
 * Context object sent to the agent with workspace information
 */
export interface AgentContextPayload {
  message: string;
  context: {
    workspace_root: string;
    workspace_name: string;
    current_file: string | null;
    open_files: string[];
    selected_text: string;
    full_file_content?: string;
  };
}

/**
 * Calls the local agent server with a user message and context
 *
 * @param message - The user's message/query
 * @param context - The workspace context (files, selections, etc.)
 * @param baseUrl - The base URL of the agent server (default: http://localhost:3000)
 * @returns Promise resolving to the agent's response
 * @throws Error if the request fails or returns a non-2xx status
 *
 * @example
 * ```typescript
 * const response = await callAgent(
 *   'Fix this bug in main.py',
 *   agentContext,
 *   'http://localhost:3000'
 * );
 * ```
 */
export async function callAgent(
  message: string,
  context: Record<string, unknown>,
  baseUrl: string
): Promise<AgentResponse> {
  const endpoint = `${baseUrl}/chat`;

  try {
    console.log('[Agent Client] 📤 Calling agent endpoint:', endpoint);
    console.log('[Agent Client] 📍 Workspace root:', (context as any).workspace_root);

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        context,
      }),
    });

    console.log('[Agent Client] 📥 Response status:', response.status);

    // Handle non-2xx responses
    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Agent Client] ❌ Error response:', errorText);
      throw new Error(
        `Agent error (${response.status}): ${response.statusText}\n${errorText}`
      );
    }

    // Parse and validate JSON response
    const data = await response.json();
    console.log('[Agent Client] ✅ Response received:', data.type);

    return data as AgentResponse;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('[Agent Client] ❌ Exception:', errorMessage);

    // Re-throw with more context
    throw new Error(
      `Failed to communicate with agent server: ${errorMessage}`
    );
  }
}