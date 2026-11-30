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

    console.info('[Diagram Studio]', new Date().toISOString(), 'editor-mount', {
      path: state.filePath,
      epoch: state.epoch,
      sourceLength: state.text.length,
      kind: state.kind,
    });

    const editor = createDiagramEditor(host, {
      kind: state.kind,
      text: state.text,
      onChange: (t) => {
        if (t.length === 0) {
          console.warn('[Diagram Studio]', new Date().toISOString(), 'editor-became-empty', {
            path: controller.getState().filePath,
            epoch: controller.getState().epoch,
          });
        }
        controller.onEditorChange(t);
      },
      getDiagnostics: () => controller.getState().diagnostics,
    });
    editorRef.current = editor;
    controller.attachEditor({ reveal: (line, column) => editor.reveal(line, column) });

    let settleTimer = 0;
    let frame = 0;
    const ensureFocusedLineVisible = () => {
      if (!host.contains(document.activeElement)) return;
      window.clearTimeout(settleTimer);
      window.cancelAnimationFrame(frame);
      // Wait for the keyboard's resize animation to settle. Scrolling during
      // that animation uses the old editor height and fails near the last line.
      settleTimer = window.setTimeout(() => {
        frame = window.requestAnimationFrame(() => {
          frame = window.requestAnimationFrame(() => {
            if (editorRef.current !== editor) return;
            editor.scrollCursorIntoView('center');
          });
        });
      }, 140);
    };
    const viewport = window.visualViewport;
    host.addEventListener('focusin', ensureFocusedLineVisible);
    viewport?.addEventListener('resize', ensureFocusedLineVisible);
    viewport?.addEventListener('scroll', ensureFocusedLineVisible);
    window.addEventListener('resize', ensureFocusedLineVisible);

    return () => {
      host.removeEventListener('focusin', ensureFocusedLineVisible);
      viewport?.removeEventListener('resize', ensureFocusedLineVisible);
      viewport?.removeEventListener('scroll', ensureFocusedLineVisible);
      window.removeEventListener('resize', ensureFocusedLineVisible);
      window.clearTimeout(settleTimer);
      window.cancelAnimationFrame(frame);
      controller.detachEditor();
      editor.destroy();
      editorRef.current = null;
    };
  }, [controller]);

  useEffect(() => {
    editorRef.current?.setKind(kind);
  }, [kind]);

  useEffect(() => {
    if (lastEpoch.current === epoch) return;
    lastEpoch.current = epoch;
    const editor = editorRef.current;
    if (editor) {
      const state = controller.getState();
      console.info('[Diagram Studio]', new Date().toISOString(), 'editor-reset-document', {
        path: state.filePath,
        epoch,
        sourceLength: state.text.length,
        previousEditorLength: editor.view.state.doc.length,
      });
      editor.resetDocument(state.text, state.kind);
    }
  }, [epoch, controller]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.view.state.doc.toString() !== text) {
      console.info('[Diagram Studio]', new Date().toISOString(), 'editor-sync-prop', {
        path: controller.getState().filePath,
        epoch,
        sourceLength: text.length,
        editorLength: editor.view.state.doc.length,
      });
      editor.view.dispatch({ changes: { from: 0, to: editor.view.state.doc.length, insert: text } });
    }
  }, [text]);

  useEffect(() => {
    editorRef.current?.refreshDiagnostics();
  }, [diagnostics]);

  return <div className="dgs-editor-host" ref={hostRef} />;
}
