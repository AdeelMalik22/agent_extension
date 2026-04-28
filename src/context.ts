import * as vscode from "vscode";

export function getContext() {
  const editor = vscode.window.activeTextEditor;

  if (!editor) {
    return {
      file: null,
      selection: null,
      workspace: vscode.workspace.name,
    };
  }

  return {
    file: editor.document.fileName,
    selection: editor.document.getText(editor.selection),
    fullText: editor.document.getText(),
    workspace: vscode.workspace.name,
  };
}