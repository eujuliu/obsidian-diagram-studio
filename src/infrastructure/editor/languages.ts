import { StreamLanguage, type StreamParser } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import type { DiagramKind } from '../../domain/model';

interface LangState { block: 'comment' | 'multiline' | null }

const tokenTable = {
	keyword: tags.keyword,
	typeName: tags.typeName,
	comment: tags.comment,
	string: tags.string,
	number: tags.number,
	operator: tags.operator,
	atom: tags.atom,
	meta: tags.meta,
};

const DBML_KEYWORDS = new Set(('table project ref enum tablegroup tablepartial note indexes checks constraints records type container schema database view edge dep diagramview supertypegroup definitions use reuse from as xdbml pk primary key not null unique increment default delete update cascade restrict no action set headercolor name database_type targets partial').split(' '));
const DBML_TYPES = new Set(('int integer tinyint smallint bigint float double decimal numeric real money boolean bool bit char varchar nvarchar text ntext date time datetime datetime2 timestamp timestamptz uuid json jsonb blob binary varbinary bytea serial xml array object map list set union struct record dict dictionary').split(' '));

const PUML_KEYWORDS = new Set(('participant actor boundary control entity database collections queue class interface abstract enum annotation package namespace node folder frame cloud rectangle component state usecase object map table json yaml partition activate deactivate destroy note end group alt else opt loop par break critical title header footer legend caption skinparam hide show newpage autonumber return if then endif elseif while endwhile repeat fork split start stop kill detach as left right up down to of on is are not over ref across order bottom top scale rotate sprite together allow_mixing style theme box').split(' '));

const dbmlParser: StreamParser<LangState> = {
	startState: () => ({ block: null }),
	token(stream, state) {
		if (state.block === 'comment') {
			while (!stream.eol()) { if (stream.match('*/')) { state.block = null; break; } stream.next(); }
			return 'comment';
		}
		if (state.block === 'multiline') {
			while (!stream.eol()) { if (stream.match("'''")) { state.block = null; break; } stream.next(); }
			return 'string';
		}
		if (stream.eatSpace()) return null;
		if (stream.match('//')) { stream.skipToEnd(); return 'comment'; }
		if (stream.match('/*')) { state.block = 'comment'; return 'comment'; }
		if (stream.match("'''")) { state.block = 'multiline'; return 'string'; }
		const ch = stream.peek();
		if (ch === "'" || ch === '"' || ch === '`') {
			stream.next();
			while (!stream.eol()) {
				const c = stream.next();
				if (c === '\\') stream.next();
				else if (c === ch) break;
			}
			return 'string';
		}
		if (stream.match(/^\d+(\.\d+)?/)) return 'number';
		if (stream.match(/^[<>*-]/)) return 'operator';
		const word = stream.match(/^[A-Za-z_][A-Za-z0-9_]*/);
		if (word) {
			const w = String(word[0] ?? '').toLowerCase();
			if (w === 'true' || w === 'false') return 'atom';
			if (DBML_KEYWORDS.has(w)) return 'keyword';
			if (DBML_TYPES.has(w)) return 'typeName';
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
		if (state.block === 'comment') {
			while (!stream.eol()) { if (stream.match("'/")) { state.block = null; break; } stream.next(); }
			return 'comment';
		}
		if (stream.eatSpace()) return null;
		if (stream.sol() && stream.peek() === "'") { stream.skipToEnd(); return 'comment'; }
		if (stream.match("/'")) { state.block = 'comment'; return 'comment'; }
		if (stream.match(/^@[a-zA-Z]+/)) return 'keyword';
		if (stream.match(/^![a-zA-Z_]+/)) return 'meta';
		if (stream.match(/^<<[^>]*>>/)) return 'meta';
		if (stream.peek() === '"') {
			stream.next();
			while (!stream.eol()) { if (stream.next() === '"') break; }
			return 'string';
		}
		if (stream.match(/^#[0-9a-fA-F]{3,8}\b/)) return 'atom';
		if (stream.match(/^\d+(\.\d+)?/)) return 'number';
		const arrow = stream.match(/^[<>ox|]*[-=.]+[<>ox|]*/);
		if (arrow && String(arrow[0] ?? '').length >= 2) return 'operator';
		const word = stream.match(/^[A-Za-z_][A-Za-z0-9_]*/);
		if (word) {
			const w = String(word[0] ?? '').toLowerCase();
			if (PUML_KEYWORDS.has(w)) return 'keyword';
			return null;
		}
		if (stream.peek() === '#') { stream.next(); stream.match(/^[A-Za-z_]+/); return 'atom'; }
		stream.next();
		return null;
	},
	tokenTable,
};

export const dbmlLanguage = StreamLanguage.define(dbmlParser);
export const plantumlLanguage = StreamLanguage.define(plantumlParser);

export function languageFor(kind: DiagramKind) {
	return kind === 'dbml' ? dbmlLanguage : plantumlLanguage;
}
