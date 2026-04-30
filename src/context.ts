import * as vscode from "vscode";
import {
  getWorkspaceRoot,
  getOpenFiles,
  getCurrentFile,
  getSelectedText,
} from "./fileManager";

export interface AgentContext {
  workspace_root: string;
  workspace_name: string;
  current_file: string | null;
  open_files: string[];
  selected_text: string;
  full_file_content?: string;
}

export function getContext(): AgentContext {
  const editor = vscode.window.activeTextEditor;
  const workspaceRoot = getWorkspaceRoot();
  const openFiles = getOpenFiles();
  const currentFile = getCurrentFile();
  const selectedText = getSelectedText();

  return {
    workspace_root: workspaceRoot,
    workspace_name: vscode.workspace.name || "untitled",
    current_file: currentFile,
    open_files: openFiles,
    selected_text: selectedText,
    full_file_content: editor?.document.getText(),
  };
}