import * as vscode from "vscode";
import { callAgent } from "./agentClient";
import { getContext } from "./context";

export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "agentChat";
  private webviewView?: vscode.WebviewView;

  constructor(private context: vscode.ExtensionContext) {}

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    context: vscode.WebviewViewResolveContext,
    token: vscode.CancellationToken
  ) {
    this.webviewView = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    webviewView.webview.html = this.getHtmlContent();

    webviewView.webview.onDidReceiveMessage(async (message) => {
      console.log("[ChatPanel] Message received from webview:", message);
      
      if (message.type === "send") {
        console.log("[ChatPanel] Processing 'send' message:", message.text);
        await this.handleUserMessage(message.text);
      } else {
        console.warn("[ChatPanel] Unknown message type:", message.type);
      }
    });
  }

  private async handleUserMessage(userMessage: string) {
    if (!this.webviewView) {
      return;
    }

    this.webviewView.webview.postMessage({
      type: "userMessage",
      content: userMessage,
    });

    try {
      const context = getContext();

      this.webviewView.webview.postMessage({
        type: "loading",
        content: "🤔 Thinking...",
      });

      console.log("[ChatPanel] Calling agent with message:", userMessage);
      
      const response = await callAgent(userMessage, context, "http://localhost:3000");

      this.webviewView.webview.postMessage({
        type: "clearLoading",
      });

      console.log("[ChatPanel] Agent response type:", response.type);

      if (response.type === "message") {
        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: response.content,
        });
      } else if (response.type === "tool_calls") {
        // Handle tool calls response
        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: response.content || "Processing completed.",
        });
      } else if (response.type === "tool_call") {
        // Single tool call
        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: response.content,
        });
      } else if (response.type === "edit_file") {
        const choice = await vscode.window.showWarningMessage(
          `Agent wants to edit ${response.file}`,
          "Apply",
          "Preview",
          "Reject"
        );

        if (choice === "Apply") {
          await this.applyFileEdit(response.file, response.content);
          this.webviewView.webview.postMessage({
            type: "assistantMessage",
            content: `✅ Applied changes to ${response.file}`,
          });
        } else if (choice === "Preview") {
          const doc = await vscode.workspace.openTextDocument(
            vscode.Uri.file(response.file)
          );
          vscode.window.showTextDocument(doc);
        }
      } else if (response.type === "error") {
        this.webviewView.webview.postMessage({
          type: "errorMessage",
          content: `❌ Error: ${response.content}`,
        });
      } else {
        // Unknown response type - handle gracefully
        console.warn("[ChatPanel] Unknown response type:", (response as any).type);
        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: (response as any).content || "Response received.",
        });
      }
    } catch (error) {
      console.error("[ChatPanel] Error:", error);
      
      const errorMsg = error instanceof Error ? error.message : String(error);
      this.webviewView.webview.postMessage({
        type: "errorMessage",
        content: `❌ Connection Error: ${errorMsg}\n\nMake sure the backend is running on http://localhost:3000`,
      });
    }
  }

  private async applyFileEdit(file: string, content: string) {
    const uri = vscode.Uri.file(file);
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc);

    const fullRange = new vscode.Range(
      doc.positionAt(0),
      doc.positionAt(doc.getText().length)
    );

    await editor.edit((editBuilder) => {
      editBuilder.replace(fullRange, content);
    });
  }

  private getHtmlContent() {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            padding: 12px;
            height: 100vh;
            display: flex;
            flex-direction: column;
            background-color: var(--vscode-editor-background);
            color: var(--vscode-editor-foreground);
          }
          
          h3 {
            margin-bottom: 12px;
            font-size: 14px;
            font-weight: 600;
            display: flex;
            align-items: center;
            gap: 8px;
          }
          
          #chatContainer {
            flex: 1;
            overflow-y: auto;
            margin-bottom: 12px;
            padding: 8px;
            background-color: var(--vscode-input-background);
            border-radius: 4px;
            border: 1px solid var(--vscode-input-border);
          }
          
          .message {
            margin-bottom: 16px;
            padding: 10px 12px;
            border-radius: 6px;
            line-height: 1.5;
            word-wrap: break-word;
          }
          
          .userMessage {
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            margin-left: 20px;
            text-align: right;
            border-radius: 12px;
          }
          
          .assistantMessage {
            background-color: var(--vscode-editor-background);
            color: var(--vscode-editor-foreground);
            border-left: 3px solid var(--vscode-button-background);
            margin-right: 20px;
          }
          
          .assistantMessage p {
            margin-bottom: 8px;
          }
          
          .assistantMessage p:last-child {
            margin-bottom: 0;
          }
          
          .errorMessage {
            background-color: #5f1f1f;
            color: #ff6b6b;
            border-left: 3px solid #ff6b6b;
            margin-right: 20px;
          }
          
          .loadingMessage {
            background-color: var(--vscode-editor-background);
            color: var(--vscode-descriptionForeground);
            margin-right: 20px;
            font-style: italic;
          }
          
          /* Code Block Styling */
          .codeBlock {
            position: relative;
            background-color: #1e1e1e;
            border: 1px solid var(--vscode-input-border);
            border-radius: 6px;
            margin: 10px 0;
            overflow: hidden;
          }
          
          .codeBlockHeader {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 8px 12px;
            background-color: #2d2d30;
            border-bottom: 1px solid var(--vscode-input-border);
            font-size: 12px;
            color: var(--vscode-descriptionForeground);
            font-weight: 500;
          }
          
          .codeBlockLanguage {
            text-transform: capitalize;
            letter-spacing: 0.5px;
          }
          
          .copyBtn {
            padding: 4px 10px;
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            font-weight: 500;
            transition: background-color 0.2s;
          }
          
          .copyBtn:hover {
            background-color: var(--vscode-button-hoverBackground);
          }
          
          .copyBtn.copied {
            background-color: #4ec9b0;
            color: #1e1e1e;
          }
          
          .codeBlockContent {
            padding: 12px;
            overflow-x: auto;
            font-family: 'Courier New', Courier, monospace;
            font-size: 12px;
            line-height: 1.6;
            color: #d4d4d4;
          }
          
          .codeBlockContent code {
            display: block;
            white-space: pre-wrap;
            word-wrap: break-word;
          }
          
          /* Inline code */
          code.inline {
            background-color: rgba(255, 255, 255, 0.1);
            padding: 2px 6px;
            border-radius: 3px;
            font-family: 'Courier New', Courier, monospace;
            font-size: 0.9em;
          }
          
          /* Bold and italic */
          strong {
            font-weight: 600;
            color: #fff;
          }
          
          em {
            font-style: italic;
          }
          
          /* Links */
          a {
            color: var(--vscode-textLink-foreground);
            text-decoration: none;
          }
          
          a:hover {
            text-decoration: underline;
          }
          
          .inputArea {
            display: flex;
            gap: 8px;
          }
          
          #input {
            flex: 1;
            padding: 10px;
            border: 1px solid var(--vscode-input-border);
            background-color: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border-radius: 4px;
            font-family: inherit;
            font-size: 13px;
            resize: vertical;
            min-height: 40px;
            max-height: 100px;
          }
          
          #input:focus {
            outline: none;
            border-color: var(--vscode-focusBorder);
          }
          
          #send {
            padding: 10px 18px;
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 4px;
            cursor: pointer;
            font-size: 13px;
            font-weight: 600;
            transition: background-color 0.2s;
          }
          
          #send:hover {
            background-color: var(--vscode-button-hoverBackground);
          }
          
          #send:active {
            transform: scale(0.98);
          }
        </style>
      </head>
      <body>
        <h3>🤖 Agent IDE Chat</h3>
        
        <div id="chatContainer"></div>
        
        <div class="inputArea">
          <textarea 
            id="input" 
            placeholder="Ask your agent to code... (Ctrl+Enter to send)"
          ></textarea>
          <button id="send">Send</button>
        </div>
        
        <script>
          console.log("[Webview] Script loaded");
          
          let vscode;
          try {
            vscode = acquireVsCodeApi();
            console.log("[Webview] VS Code API acquired");
          } catch (e) {
            console.error("[Webview] Failed to acquire VS Code API:", e);
          }
          
          const chatContainer = document.getElementById('chatContainer');
          const input = document.getElementById('input');
          const sendBtn = document.getElementById('send');
          
          console.log("[Webview] Elements found:", {
            chatContainer: !!chatContainer,
            input: !!input,
            sendBtn: !!sendBtn
          });
          
          if (!sendBtn) {
            console.error("[Webview] CRITICAL: Send button not found!");
          }
          
          // Parse markdown and code blocks
          function parseMarkdown(text) {
            let html = text;
            
            // Escape HTML
            html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            
            // Unescape already escaped angle brackets in code blocks
            // (will be handled separately)
            
            // Split by code blocks first
            const parts = [];
            const codeBlockRegex = /\`\`\`(\w+)?\n([\s\S]*?)\`\`\`/g;
            let lastIndex = 0;
            let match;
            
            while ((match = codeBlockRegex.exec(html)) !== null) {
              // Add text before code block
              if (match.index > lastIndex) {
                parts.push({ type: 'text', content: html.substring(lastIndex, match.index) });
              }
              // Add code block
              const language = match[1] || 'text';
              const code = match[2];
              parts.push({ type: 'code', language, code });
              lastIndex = match.index + match[0].length;
            }
            
            // Add remaining text
            if (lastIndex < html.length) {
              parts.push({ type: 'text', content: html.substring(lastIndex) });
            }
            
            // Convert to HTML
            return parts.map(part => {
              if (part.type === 'code') {
                return createCodeBlock(part.language, part.code);
              } else {
                // Process inline markdown in text
                let content = part.content;
                // Bold
                content = content.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
                // Italic
                content = content.replace(/\*(.*?)\*/g, '<em>$1</em>');
                // Inline code
                content = content.replace(/\`([^\`]+)\`/g, '<code class="inline">$1</code>');
                // Line breaks
                content = content.replace(/\n/g, '<br>');
                return '<p>' + content + '</p>';
              }
            }).join('');
          }
          
          function createCodeBlock(language, code) {
            const escapedCode = code.trim();
            const blockId = 'code-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
            
            return \`
              <div class="codeBlock">
                <div class="codeBlockHeader">
                  <span class="codeBlockLanguage">\${language || 'code'}</span>
                  <button class="copyBtn" onclick="copyCode('\${blockId}')">📋 Copy</button>
                </div>
                <div class="codeBlockContent">
                  <code id="\${blockId}">\${escapedCode}</code>
                </div>
              </div>
            \`;
          }
          
          function copyCode(elementId) {
            const codeElement = document.getElementById(elementId);
            const code = codeElement.textContent;
            
            navigator.clipboard.writeText(code).then(() => {
              const btn = codeElement.closest('.codeBlock').querySelector('.copyBtn');
              const originalText = btn.textContent;
              btn.textContent = '✅ Copied!';
              btn.classList.add('copied');
              
              setTimeout(() => {
                btn.textContent = originalText;
                btn.classList.remove('copied');
              }, 2000);
            }).catch(err => {
              console.error('Failed to copy:', err);
            });
          }
          
          function addMessage(type, content) {
            const msg = document.createElement('div');
            msg.className = 'message ' + type;
            
            if (type === 'assistantMessage') {
              // Parse markdown for assistant messages
              msg.innerHTML = parseMarkdown(content);
            } else {
              // Plain text for user/error/loading messages
              msg.textContent = content;
            }
            
            chatContainer.appendChild(msg);
            chatContainer.scrollTop = chatContainer.scrollHeight;
          }
          
          function send() {
            console.log("[Webview] Send function called");
            
            if (!input) {
              console.error("[Webview] Input element not found");
              return;
            }
            
            const text = input.value.trim();
            console.log("[Webview] Input text:", text);
            
            if (!text) {
              console.warn("[Webview] Empty input, not sending");
              return;
            }
            
            addMessage('userMessage', text);
            input.value = '';
            input.focus();
            
            if (!vscode) {
              console.error("[Webview] VS Code API not available");
              addMessage('errorMessage', 'Error: VS Code API not available');
              return;
            }
            
            console.log("[Webview] Sending message via postMessage:", { type: 'send', text });
            vscode.postMessage({ type: 'send', text });
            console.log("[Webview] Message sent");
          }
          
          // Attach send button handler
          if (sendBtn) {
            console.log("[Webview] Attaching click handler to send button");
            sendBtn.onclick = (e) => {
              console.log("[Webview] Button click event triggered");
              e.preventDefault();
              send();
            };
          } else {
            console.error("[Webview] Cannot attach handler - send button not found");
          }
          
          input.onkeydown = (e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              console.log("[Webview] Ctrl+Enter pressed");
              send();
            }
          };
          
          window.addEventListener('message', (event) => {
            console.log("[Webview] Message received from VS Code:", event.data);
            const msg = event.data;
            
            if (msg.type === 'userMessage') {
              addMessage('userMessage', msg.content);
            } else if (msg.type === 'assistantMessage') {
              addMessage('assistantMessage', msg.content);
            } else if (msg.type === 'errorMessage') {
              addMessage('errorMessage', msg.content);
            } else if (msg.type === 'loading') {
              addMessage('loadingMessage', msg.content);
            } else if (msg.type === 'clearLoading') {
              const loading = chatContainer.querySelector('.loadingMessage');
              if (loading) loading.remove();
            } else {
              console.warn("[Webview] Unknown message type:", msg.type);
            }
          });
          
          console.log("[Webview] Script initialization complete");
        </script>
      </body>
      </html>
    `;
  }
}