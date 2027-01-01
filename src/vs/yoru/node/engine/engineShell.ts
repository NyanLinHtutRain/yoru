/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** One program that a command starts, with its arguments as the program gets them, without quotes. */
export interface IShellCommand {
	/** The program first. Empty for a line such as `A=1` or `> file`. */
	readonly words: readonly string[];
	/** `NAME=value` in front of the program. */
	readonly assignments: readonly string[];
	/** The files of `<` and `>`. */
	readonly files: readonly string[];
	/** Text that it gets as its input, from `<<` and `<<<`. */
	readonly input: string;
}

/** Words that only group other commands. What follows them is a command of its own. */
const GROUPING = new Set(['if', 'then', 'elif', 'else', 'fi', 'while', 'until', 'do', 'done', 'esac', 'time', '!', '{', '}']);

/**
 * Finds every program that a shell command starts, also inside `$(...)`, backticks, groups, loops and
 * the other parts of `a && b | c; d`. It follows the rules of sh, bash and zsh for quotes and here-documents.
 *
 * It does not run anything, so the value of a variable stays unknown: `$A` is kept as it is written.
 *
 * @throws if the text ends in the middle of a quote or a group
 */
export function readShellCommands(text: string): IShellCommand[] {
	const commands: IShellCommand[] = [];
	new ShellReader(text, commands).read();
	return commands.filter(({ words, assignments, files }) => words.length || assignments.length || files.length);
}

interface IHereDocument {
	readonly delimiter: string;
	/** With a quoted delimiter, the shell leaves the text as it is. */
	readonly isQuoted: boolean;
	readonly stripTabs: boolean;
	readonly command: { input: string };
}

interface IMutableCommand {
	words: string[];
	assignments: string[];
	files: string[];
	input: string;
}

class ShellReader {
	private position = 0;
	private readonly hereDocuments: IHereDocument[] = [];

	constructor(private readonly text: string, private readonly commands: IShellCommand[]) { }

	/** Reads commands up to the `)` that closes this group, or to the end of the text. */
	read(isGroup = false): void {
		let command = this.newCommand();
		while (this.position < this.text.length) {
			const char = this.text[this.position];
			if (char === '\n') {
				this.position++;
				this.readHereDocuments();
				command = this.newCommand();
			} else if (char === ' ' || char === '\t' || char === '\r') {
				this.position++;
			} else if (this.text.startsWith('\\\n', this.position)) {
				this.position += 2;
			} else if (char === '#') {
				this.skipTo('\n');
			} else if (this.text.startsWith('((', this.position) && !command.words.length) {
				this.readArithmetic(2);
			} else if (char === '(') {
				this.position++;
				this.read(true);
				command = this.newCommand();
			} else if (char === ')') {
				this.position++;
				if (isGroup) {
					return;
				}
				command = this.newCommand(); // after the pattern of a `case`
			} else if (char === ';' || char === '|' || (char === '&' && this.text[this.position + 1] !== '>')) {
				this.position++;
				command = this.newCommand();
			} else if (char === '&' || char === '<' || char === '>') {
				this.readRedirection(command);
			} else {
				this.readCommandWord(command);
			}
		}
		if (isGroup) {
			throw new Error('a "(" is not closed');
		}
	}

	private newCommand(): IMutableCommand {
		const command: IMutableCommand = { words: [], assignments: [], files: [], input: '' };
		this.commands.push(command);
		return command;
	}

	private readCommandWord(command: IMutableCommand): void {
		const start = this.position;
		const word = this.readWord();
		const next = this.text[this.position];
		if ((next === '<' || next === '>') && /^\d+$/.test(this.text.slice(start, this.position))) {
			return; // the 2 of `2>file`
		}
		if (!command.words.length) {
			if (GROUPING.has(word)) {
				return;
			}
			if (/^\w+\+?=/.test(this.text.slice(start, this.position))) {
				command.assignments.push(word);
				return;
			}
		}
		command.words.push(word);
		if (word === '{' && command.words[0] === 'function' && command.words.length === 3) {
			command.words = []; // `function name {`
		}
	}

	private readRedirection(command: IMutableCommand): void {
		const [operator] = /^(?:&>>?|<<<|<<-?|<>|<&|>>|>&|>\||<|>)/.exec(this.text.slice(this.position, this.position + 3))!;
		this.position += operator.length;
		if ((operator === '<' || operator === '>') && this.text[this.position] === '(') { // `<(command)`
			this.position++;
			this.read(true);
			return;
		}
		while (this.text[this.position] === ' ' || this.text[this.position] === '\t') {
			this.position++;
		}
		const start = this.position;
		const word = this.readWord();
		if (operator === '<<<') {
			command.input += `${word}\n`;
		} else if (operator.startsWith('<<')) {
			this.hereDocuments.push({ delimiter: word, isQuoted: /['"\\]/.test(this.text.slice(start, this.position)), stripTabs: operator === '<<-', command });
		} else {
			command.files.push(word);
		}
	}

	/** The texts of the here-documents that were announced in the line that just ended. */
	private readHereDocuments(): void {
		for (const { delimiter, isQuoted, stripTabs, command } of this.hereDocuments.splice(0)) {
			const lines: string[] = [];
			while (this.position < this.text.length) {
				const end = this.text.indexOf('\n', this.position);
				const line = this.text.slice(this.position, end === -1 ? undefined : end);
				this.position = end === -1 ? this.text.length : end + 1;
				const content = stripTabs ? line.replace(/^\t+/, '') : line;
				if (content === delimiter) {
					break;
				}
				lines.push(content);
			}
			const body = lines.join('\n');
			command.input += `${body}\n`;
			if (!isQuoted) {
				new ShellReader(body, this.commands).readQuoted();
			}
		}
	}

	/** One word, without its quotes. */
	private readWord(): string {
		let word = '';
		while (this.position < this.text.length) {
			const char = this.text[this.position];
			if (' \t\r\n;&|<>()'.includes(char)) {
				break;
			}
			if (char === '\'') {
				const end = this.text.indexOf('\'', this.position + 1);
				if (end === -1) {
					throw new Error('a \' is not closed');
				}
				word += this.text.slice(this.position + 1, end);
				this.position = end + 1;
			} else if (char === '"') {
				this.position++;
				word += this.readQuoted('"');
			} else if (char === '\\') {
				const next = this.text[this.position + 1] ?? '';
				word += next === '\n' ? '' : next;
				this.position += 2;
			} else if (char === '$' && this.text[this.position + 1] === '\'') {
				this.position += 2;
				word += this.readEscaped();
			} else if (char === '$' && this.text[this.position + 1] === '"') {
				this.position++;
			} else if (char === '$' || char === '`') {
				word += this.readExpansion();
			} else {
				word += char;
				this.position++;
			}
		}
		return word;
	}

	/** Text in which only `$`, backticks and some backslashes mean something, up to `end` or to the end of the text. */
	readQuoted(end?: '"' | '}'): string {
		let result = '';
		while (this.position < this.text.length) {
			const char = this.text[this.position];
			if (char === end) {
				this.position++;
				return result;
			}
			if (char === '\\') {
				const next = this.text[this.position + 1] ?? '';
				result += next === '\n' ? '' : '$`"\\'.includes(next) ? next : char + next;
				this.position += 2;
			} else if (char === '$' || char === '`') {
				result += this.readExpansion();
			} else {
				result += char;
				this.position++;
			}
		}
		if (end) {
			throw new Error(`a ${end === '"' ? '"' : '"${"'} is not closed`);
		}
		return result;
	}

	/** The rest of `$'...'`. */
	private readEscaped(): string {
		const match = /^((?:[^'\\]|\\[^])*)'/.exec(this.text.slice(this.position));
		if (!match) {
			throw new Error('a $\' is not closed');
		}
		this.position += match[0].length;
		const named = new Map([['n', '\n'], ['t', '\t'], ['r', '\r']]);
		return match[1].replace(/\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|([0-7]{1,3})|([^]))/g, (_, hex, unicode, octal, char) =>
			char !== undefined ? named.get(char) ?? char
				: String.fromCharCode(octal ? parseInt(octal, 8) : parseInt(hex ?? unicode, 16)));
	}

	/** Something that starts with `$` or a backtick. The commands in it are found; it is kept as it is written. */
	private readExpansion(): string {
		const start = this.position;
		if (this.text[start] === '`') {
			const match = /^`((?:[^`\\]|\\[^])*)`/.exec(this.text.slice(start));
			if (!match) {
				throw new Error('a ` is not closed');
			}
			this.position += match[0].length;
			new ShellReader(match[1].replace(/\\([`\\$])/g, '$1'), this.commands).read();
		} else if (this.text.startsWith('$((', start)) {
			this.readArithmetic(3);
		} else if (this.text.startsWith('$(', start)) {
			this.position += 2;
			this.read(true);
		} else if (this.text.startsWith('${', start)) {
			this.position += 2;
			this.readQuoted('}');
		} else {
			this.position++;
		}
		return this.text.slice(start, this.position);
	}

	/** `((...))`, where `<<` is no here-document. */
	private readArithmetic(opening: number): void {
		this.position += opening;
		for (let depth = 2; depth > 0;) {
			const char = this.text[this.position];
			if (char === undefined) {
				throw new Error('a "((" is not closed');
			}
			if (char === '$' || char === '`') {
				this.readExpansion();
				continue;
			}
			depth += char === '(' ? 1 : char === ')' ? -1 : 0;
			this.position++;
		}
	}

	private skipTo(char: string): void {
		const end = this.text.indexOf(char, this.position);
		this.position = end === -1 ? this.text.length : end;
	}
}
