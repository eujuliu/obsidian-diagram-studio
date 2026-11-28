import { StreamLanguage, type StreamParser } from "@codemirror/language";
import {
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { tags } from "@lezer/highlight";
import type { DiagramKind } from "../../domain/model";

interface LangState {
  block: "comment" | "multiline" | null;
}

const tokenTable = {
  keyword: tags.keyword,
  typeName: tags.typeName,
  comment: tags.comment,
  string: tags.string,
  number: tags.number,
  operator: tags.operator,
  atom: tags.atom,
  meta: tags.meta,
  tagName: tags.tagName,
  strong: tags.strong,
};

const DBML_KEYWORDS = new Set(
  "table project ref enum tablegroup tablepartial note indexes checks constraints records type container schema database view edge dep diagramview supertypegroup definitions use reuse from as xdbml pk primary key not null unique increment default delete update cascade restrict no action set headercolor name database_type targets partial".split(
    " ",
  ),
);
const DBML_TYPE_LIST =
  "int integer tinyint smallint bigint float double decimal numeric real money boolean bool bit char varchar nvarchar text ntext date time datetime datetime2 timestamp timestamptz uuid json jsonb blob binary varbinary bytea serial xml array object map list set union struct record dict dictionary".split(
    " ",
  );
const DBML_TYPES = new Set(DBML_TYPE_LIST);

const PUML_KEYWORDS = new Set(
  "participant actor boundary control entity database collections queue class interface abstract enum annotation package namespace node folder frame cloud rectangle component state usecase object map table json yaml partition activate deactivate destroy note end group alt else opt loop par break critical title header footer legend caption skinparam hide show newpage autonumber return if then endif elseif while endwhile repeat fork split start stop kill detach as left right up down to of on is are not over ref across order bottom top scale rotate sprite together allow_mixing style theme box".split(
    " ",
  ),
);

const dbmlParser: StreamParser<LangState> = {
  startState: () => ({ block: null }),
  token(stream, state) {
    if (state.block === "comment") {
      while (!stream.eol()) {
        if (stream.match("*/")) {
          state.block = null;
          break;
        }
        stream.next();
      }
      return "comment";
    }
    if (state.block === "multiline") {
      while (!stream.eol()) {
        if (stream.match("'''")) {
          state.block = null;
          break;
        }
        stream.next();
      }
      return "string";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match("/*")) {
      state.block = "comment";
      return "comment";
    }
    if (stream.match("'''")) {
      state.block = "multiline";
      return "string";
    }
    const ch = stream.peek();
    if (ch === "'" || ch === '"' || ch === "`") {
      stream.next();
      while (!stream.eol()) {
        const c = stream.next();
        if (c === "\\") stream.next();
        else if (c === ch) break;
      }
      return "string";
    }
    if (stream.match(/^\d+(\.\d+)?/)) return "number";
    if (stream.match(/^[<>*-]/)) return "operator";
    const word = stream.match(/^[A-Za-z_][A-Za-z0-9_]*/);

    if (word) {
      const w = String(typeof word == "object" ? word[0] : "").toLowerCase();

      if (w === "true" || w === "false") return "atom";
      if (DBML_KEYWORDS.has(w)) return "keyword";
      if (DBML_TYPES.has(w)) return "typeName";
      return null;
    }
    stream.next();
    return null;
  },
  tokenTable,
};

const plantumlParser: StreamParser<LangState> = {
  startState: () => ({ block: null }),
  token(stream, state) {
    if (state.block === "comment") {
      while (!stream.eol()) {
        if (stream.match("'/")) {
          state.block = null;
          break;
        }
        stream.next();
      }
      return "comment";
    }
    if (stream.eatSpace()) return null;
    if (stream.sol() && stream.peek() === "'") {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match("/'")) {
      state.block = "comment";
      return "comment";
    }
    if (stream.match(/^@[a-zA-Z]+/)) return "keyword";
    if (stream.match(/^![a-zA-Z_]+/)) return "meta";
    if (stream.match(/^<<[^>]*>>/)) return "meta";
    if (stream.match(/^<\/?[A-Za-z][^>]*>/)) return "tagName";
    if (stream.match("**")) {
      while (!stream.eol()) {
        if (stream.match("**")) break;
        stream.next();
      }
      return "strong";
    }
    if (stream.match('""')) {
      while (!stream.eol()) {
        if (stream.match('""')) break;
        stream.next();
      }
      return "string";
    }
    if (stream.peek() === '"') {
      stream.next();
      while (!stream.eol()) {
        if (stream.next() === '"') break;
      }
      return "string";
    }
    if (stream.match(/^#[0-9a-fA-F]{3,8}\b/)) return "atom";
    if (stream.match(/^\d+(\.\d+)?/)) return "number";
    const arrow = stream.match(/^[<>ox|]*[-=.]+[<>ox|]*/);

    if (arrow && String(typeof arrow == "object" ? arrow[0] : "").length >= 2)
      return "operator";

    const word = stream.match(/^[A-Za-z_][A-Za-z0-9_]*/);

    if (word) {
      const w = String(typeof word == "object" ? word[0] : "").toLowerCase();

      if (PUML_KEYWORDS.has(w)) return "keyword";

      return null;
    }
    if (stream.peek() === "#") {
      stream.next();
      stream.match(/^[A-Za-z_]+/);
      return "atom";
    }
    stream.next();
    return null;
  },
  tokenTable,
};

export const dbmlLanguage = StreamLanguage.define(dbmlParser);
export const plantumlLanguage = StreamLanguage.define(plantumlParser);

export function languageFor(kind: DiagramKind) {
  return kind === "dbml" ? dbmlLanguage : plantumlLanguage;
}

const DBML_COMPLETIONS: Completion[] = [
  snippetCompletion("Table ${name} {\n\t${}\n}", {
    label: "Table",
    detail: "table block",
    type: "keyword",
  }),
  snippetCompletion("Ref: ${a} > ${b}", {
    label: "Ref",
    detail: "relationship",
    type: "keyword",
  }),
  snippetCompletion("Enum ${name} {\n\t${}\n}", {
    label: "Enum",
    detail: "enum block",
    type: "keyword",
  }),
  snippetCompletion("indexes {\n\t${}\n}", {
    label: "indexes",
    detail: "index block",
    type: "keyword",
  }),
  snippetCompletion("Note: '${text}'", {
    label: "Note",
    detail: "note",
    type: "keyword",
  }),
  { label: "Indexes", type: "keyword" },
  { label: "Records", type: "keyword" },
  { label: "TableGroup", type: "keyword" },
  { label: "Project", type: "keyword" },
  { label: "pk", type: "keyword" },
  { label: "primary key", type: "keyword" },
  { label: "not null", type: "keyword" },
  { label: "null", type: "keyword" },
  { label: "unique", type: "keyword" },
  { label: "increment", type: "keyword" },
  { label: "default", type: "keyword" },
  { label: "ref", type: "keyword" },
  { label: "note", type: "keyword" },
  { label: "headercolor", type: "keyword" },
  { label: "cascade", type: "keyword" },
  { label: "restrict", type: "keyword" },
  { label: "delete", type: "keyword" },
  { label: "update", type: "keyword" },
  ...DBML_TYPE_LIST.map((t): Completion => ({ label: t, type: "type" })),
];

const PUML_COMPLETIONS: Completion[] = [
  snippetCompletion("@startuml\n${}\n@enduml", {
    label: "@startuml",
    detail: "diagram",
    type: "keyword",
  }),
  snippetCompletion("note ${side} of ${participant}\n\t${}\nend note", {
    label: "note",
    detail: "note block",
    type: "keyword",
  }),
  snippetCompletion("loop ${label}\n\t${}\nend", {
    label: "loop",
    detail: "loop block",
    type: "keyword",
  }),
  snippetCompletion("alt ${cond}\n\t${}\nelse\n\t\nend", {
    label: "alt",
    detail: "alt/else",
    type: "keyword",
  }),
  { label: "participant", type: "keyword" },
  { label: "actor", type: "keyword" },
  { label: "database", type: "keyword" },
  { label: "entity", type: "keyword" },
  { label: "boundary", type: "keyword" },
  { label: "control", type: "keyword" },
  { label: "collections", type: "keyword" },
  { label: "queue", type: "keyword" },
  { label: "activate", type: "keyword" },
  { label: "deactivate", type: "keyword" },
  { label: "destroy", type: "keyword" },
  { label: "title", type: "keyword" },
  { label: "header", type: "keyword" },
  { label: "footer", type: "keyword" },
  { label: "legend", type: "keyword" },
  { label: "caption", type: "keyword" },
  { label: "skinparam", type: "keyword" },
  { label: "autonumber", type: "keyword" },
  { label: "end note", type: "keyword" },
  { label: "end", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "opt", type: "keyword" },
  { label: "group", type: "keyword" },
  { label: "par", type: "keyword" },
  { label: "break", type: "keyword" },
  { label: "critical", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "newpage", type: "keyword" },
  { label: "as", type: "keyword" },
  { label: "over", type: "keyword" },
  { label: "of", type: "keyword" },
  { label: "left", type: "keyword" },
  { label: "right", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "interface", type: "keyword" },
  { label: "enum", type: "keyword" },
  { label: "abstract", type: "keyword" },
  { label: "package", type: "keyword" },
  { label: "namespace", type: "keyword" },
  { label: "node", type: "keyword" },
  { label: "folder", type: "keyword" },
  { label: "cloud", type: "keyword" },
  { label: "rectangle", type: "keyword" },
  { label: "component", type: "keyword" },
  { label: "state", type: "keyword" },
  { label: "usecase", type: "keyword" },
  { label: "object", type: "keyword" },
  { label: "!include", type: "meta" },
  { label: "!define", type: "meta" },
  { label: "!theme", type: "meta" },
  { label: "!pragma", type: "meta" },
];

function declaredNames(doc: string, kind: DiagramKind): Completion[] {
  const out: Completion[] = [];
  const re =
    kind === "dbml"
      ? /\b(?:Table|Container|Schema)\s+([A-Za-z_"][\w."]*)/gi
      : /\b(?:participant|actor|database|entity|boundary|control|collections|queue|component|class|interface|enum|node|folder|cloud|rectangle|state|usecase|object)\s+([A-Za-z_"][\w"]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(doc)) !== null) {
    const name = m[1];
    if (name)
      out.push({
        label: name,
        type: kind === "dbml" ? "class" : "variable",
        detail: kind === "dbml" ? "table" : "participant",
      });
  }
  return out;
}

function dedup(options: Completion[]): Completion[] {
  const seen = new Set<string>();
  const out: Completion[] = [];
  for (const o of options) {
    const key = `${o.label}|${o.type ?? ""}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(o);
    }
  }
  return out;
}

export function completionFor(kind: DiagramKind): CompletionSource {
  return (context: CompletionContext) => {
    const word = context.matchBefore(/[@!A-Za-z_][\w]*/);
    if (!word && !context.explicit) return null;
    const prefix = (word?.text ?? "").toLowerCase();
    const all = dedup([
      ...(kind === "dbml" ? DBML_COMPLETIONS : PUML_COMPLETIONS),
      ...declaredNames(context.state.doc.toString(), kind),
    ]);
    const options = prefix
      ? all.filter((o) => o.label.toLowerCase().includes(prefix))
      : all;
    if (options.length === 0) return null;
    return {
      from: word ? word.from : context.pos,
      options,
      validFor: /^[@!A-Za-z_][\w]*$/,
    };
  };
}
