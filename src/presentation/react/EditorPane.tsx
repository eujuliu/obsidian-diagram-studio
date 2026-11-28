import { useEffect, useRef } from 'react';
import type { DiagramController } from '../../application/DiagramController';
import type { DiagramDiagnostic, DiagramKind } from '../../domain/model';
import { createDiagramEditor, type DiagramEditor } from '../../infrastructure/editor/createEditor';

export function EditorPane({ controller, kind, text, epoch, diagnostics }: {
  controller: DiagramController;
  kind: DiagramKind;
  text: string;
  epoch: number;
  diagnostics: DiagramDiagnostic[];
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<DiagramEditor | null>(null);
  const lastEpoch = useRef(epoch);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const state = controller.getState();
    const editor = createDiagramEditor(host, {
      kind: state.kind,
      text: state.text,
      onChange: (t) => controller.onEditorChange(t),
      getDiagnostics: () => controller.getState().diagnostics,
    });
    editorRef.current = editor;
    controller.attachEditor({ reveal: (line, column) => editor.reveal(line, column) });
    return () => {
      controller.detachEditor();
      editor.destroy();
      editorRef.current = null;
    };
  }, [controller]);

  // Switch syntax highlighting when the file kind changes (.dbml <-> .puml in the same leaf).
  useEffect(() => {
    editorRef.current?.setKind(kind);
  }, [kind]);

  // A different file was loaded: reset document + undo history.
  useEffect(() => {
    if (lastEpoch.current === epoch) return;
    lastEpoch.current = epoch;
    const editor = editorRef.current;
    if (editor) editor.resetDocument(controller.getState().text, controller.getState().kind);
  }, [epoch, controller]);

  // External changes (disk reload, sync): sync only when the doc differs, so typing never loops.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.view.state.doc.toString() !== text) {
      editor.view.dispatch({ changes: { from: 0, to: editor.view.state.doc.length, insert: text } });
    }
  }, [text]);

  // Refresh squiggles whenever new diagnostics arrive from the render pipeline.
  useEffect(() => {
    editorRef.current?.refreshDiagnostics();
  }, [diagnostics]);

  return <div className="dgs-editor-host" ref={hostRef} />;
}
