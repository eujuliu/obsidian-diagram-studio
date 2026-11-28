export type DiagramKind = "dbml" | "plantuml";
export type Severity = "error" | "warning";
export type DiagMode = "collapsed" | "normal" | "max";

export interface DiagramDiagnostic {
  severity: Severity;
  message: string;
  line: number; // 1-based
  column: number; // 1-based
  endLine?: number;
  endColumn?: number;
}

export type DiagramImage =
  | { format: "svg"; svg: string; width: number; height: number }
  | {
      format: "png";
      dataUrl: string;
      bytes: ArrayBuffer;
      width: number;
      height: number;
    };

export interface RenderOutcome {
  image: DiagramImage | null;
  diagnostics: DiagramDiagnostic[];
  /** Infrastructure failure (network, server...), distinct from syntax diagnostics. */
  error?: string;
}

export interface EditorTheme {
  dark: boolean;
  background: string;
  fontSans: string;
  fontMono: string;
}

export interface RenderContext {
  theme: EditorTheme;
  plantuml: { server: string; format: "svg" | "png" };
}

export interface DiagramSettings {
  plantumlServer: string;
  plantumlFormat: "svg" | "png";
  autoSaveDelayMs: number;
  renderDelayMs: number;
}

export const DEFAULT_SETTINGS: DiagramSettings = {
  plantumlServer: "https://www.plantuml.com/plantuml",
  plantumlFormat: "svg",
  autoSaveDelayMs: 1000,
  renderDelayMs: 500,
};

export function kindFromExtension(ext: string | undefined): DiagramKind {
  const e = (ext ?? "").toLowerCase();
  return e === "dbml" || e === "xdbml" ? "dbml" : "plantuml";
}

export const TEMPLATES: Record<DiagramKind, string> = {
  dbml: `// DBML - database schema diagram (xDBML extensions also work)
Table users {
  id integer [pk]
  email varchar [not null, unique]
  created_at timestamp
}

Table posts {
  id integer [pk]
  user_id integer [ref: > users.id]
  title varchar
  body text
}
`,
  plantuml: `@startuml
Alice -> Bob: Authentication request
Bob --> Alice: Authentication response
@enduml
`,
};
