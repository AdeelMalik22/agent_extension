import * as vscode from "vscode";
import { ChatViewProvider } from "./chatPanel";

export function activate(context: vscode.ExtensionContext) {
  const chatProvider = new ChatViewProvider(context);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("agentChat", chatProvider)
  );

  const openChat = vscode.commands.registerCommand("agent-ide.openChat", () => {
    vscode.commands.executeCommand("agentChat.focus");
  });

  context.subscriptions.push(openChat);

  console.log("Agent IDE extension activated!");
}

export function deactivate() {} 