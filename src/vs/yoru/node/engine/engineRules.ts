/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as os from 'os';
import { parse } from '../../../base/common/glob.js';
import { posix, resolve } from '../../../base/common/path.js';
import { PolicyRuleId } from '../../common/engine/enginePolicy.js';
import { IShellCommand, readShellCommands } from './engineShell.js';

/**
 * The fixed rules that apply until the user can write their own (spec 05, OQ-25).
 *
 * They stop an agent that makes a mistake, or that was talked into something. They are no sandbox: an
 * agent that may run programs can write one that does what a command may not.
 */

/** What is forbidden, and the way that is allowed if there is one. In full sentences. */
export const RULE_REASONS: Readonly<Record<PolicyRuleId, string>> = {
	recursive_delete: 'Deleting folders and everything in them is not allowed. Delete single files by name.',
	superuser: 'Running commands as another user is not allowed.',
	force_push: 'Force pushes, and deleting branches on the remote, are not allowed. Add a new commit instead.',
	push_default_branch: 'Pushing to the default branch is not allowed. Name the branch of your task: git push origin <branch>.',
	history_rewrite: 'Rewriting the history of the repository is not allowed.',
	infrastructure: 'Deploying, and changing servers, clusters, cloud accounts or data volumes, is not allowed.',
	remote_migration: 'Database migrations are only allowed on a local database, and the command must name it, for example DATABASE_URL=postgres://localhost/dev.',
	publish: 'Publishing packages, images and releases is not allowed.',
	secret_files: 'Reading or writing .env, key and credential files is not allowed.',
	merge: 'Agents do not merge pull requests.',
	engine_files: 'The files of the YORU engine are off limits.',
	no_tools: 'This run answers with text only and has no tools.',
	unreadable: 'The command could not be read. Write it in a simpler way.',
	not_recorded: 'The audit log cannot be written, so nothing is allowed.',
};

/**
 * Files that hold secrets, as glob patterns. Upper and lower case count as the same.
 * `?*.key` and not `*.key`, because `.key` alone is a field name, as in `jq .key`.
 */
const SECRET_FILES: readonly string[] = [
	'.env', '.env.*', '?*.pem', '?*.key', '?*.p12', '?*.pfx', '?*.jks', '?*.keystore',
	'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519', '.ssh/**', '.gnupg/**',
	'.netrc', '.pypirc', '.git-credentials', 'credentials.json',
	'.aws/credentials', '.kube/config', '.docker/config.json', '.config/gcloud/**', '.config/gh/hosts.yml',
].map(pattern => `**/${pattern}`);

/** The user's own one usually holds a token. The one in a repo is a normal settings file. */
const HOME_SECRET_FILES: readonly string[] = ['.npmrc'];

export function secretFilePatterns(): string[] {
	return [...SECRET_FILES, ...HOME_SECRET_FILES.map(file => posix.join(os.homedir(), file))];
}

const isSecret = secretFilePatterns().map(pattern => parse(pattern, { ignoreCase: true }));

/** @param path Relative to a repository, or absolute. */
export function isSecretFile(path: string): boolean {
	const normalized = posix.normalize(path.replaceAll('\\', '/'));
	return isSecret.some(matches => matches(normalized));
}

/**
 * Commands by their program and the words that make them dangerous. Options may stand in between, with
 * their values: `terraform apply` also finds `terraform -chdir=infra apply`. `*` is any one word.
 */
const FORBIDDEN_COMMANDS: readonly (readonly [PolicyRuleId, readonly string[]])[] = [
	['recursive_delete', ['rimraf']],
	['superuser', ['sudo', 'doas', 'su', 'pkexec']],
	['history_rewrite', ['git filter-branch', 'git filter-repo', 'git-filter-repo', 'bfg', 'git reflog expire', 'git reflog delete', 'git update-ref', 'git replace', 'git gc --prune', 'git gc --prune=now']],
	['infrastructure', [
		'terraform apply', 'terraform destroy', 'terraform import', 'terraform state', 'tofu apply', 'tofu destroy', 'tofu import', 'tofu state',
		'terragrunt apply', 'terragrunt destroy', 'terragrunt run-all', 'pulumi up', 'pulumi update', 'pulumi destroy', 'pulumi import',
		'cdk deploy', 'cdk destroy', 'cdk bootstrap', 'cdktf deploy', 'cdktf destroy', 'sam deploy', 'sam delete', 'sam sync',
		'serverless deploy', 'serverless remove', 'sls deploy', 'sls remove', 'sst deploy', 'sst remove',
		'ansible', 'ansible-playbook', 'aws', 'gcloud', 'gsutil', 'az', 'doctl', 'heroku', 'fastlane',
		'helm install', 'helm upgrade', 'helm uninstall', 'helm delete', 'helm rollback',
		'netlify deploy', 'vercel deploy', 'vercel promote', 'vercel rollback', 'vercel remove', 'firebase deploy',
		'wrangler deploy', 'wrangler publish', 'wrangler delete', 'wrangler rollback', 'wrangler pages deploy',
		'fly deploy', 'fly launch', 'fly apps', 'flyctl deploy', 'flyctl launch', 'flyctl apps', 'railway up', 'supabase functions deploy', 'eas submit',
		'docker compose down -v', 'docker compose down --volumes', 'docker-compose down -v', 'docker-compose down --volumes',
		'docker volume rm', 'docker volume prune', 'docker system prune', 'gh workflow run',
	]],
	['publish', [
		'npm publish', 'npm unpublish', 'npm deprecate', 'npm dist-tag', 'pnpm publish', 'yarn publish', 'yarn npm publish', 'yarn workspace * publish', 'yarn workspace * npm publish', 'bun publish',
		'lerna publish', 'changeset publish', 'semantic-release', 'cargo publish', 'cargo yank', 'gem push', 'gem yank', 'twine upload', 'poetry publish', 'uv publish', 'flit publish', 'hatch publish', 'pdm publish',
		'dotnet nuget push', 'nuget push', 'mvn deploy', 'mvnw deploy', 'gradle publish', 'gradlew publish', 'pod trunk push', 'dart pub publish', 'flutter pub publish', 'goreleaser', 'helm push',
		'docker push', 'docker image push', 'docker build --push', 'docker buildx build --push', 'podman push', 'vsce publish', 'ovsx publish', 'gh release create', 'gh release upload', 'gh release delete',
	]],
	['secret_files', ['gh auth token', 'security find-generic-password', 'security find-internet-password', 'security dump-keychain']],
	['merge', ['gh pr merge']],
	// On a local database they are allowed.
	['remote_migration', [
		'prisma migrate', 'prisma db push', 'prisma db execute', 'drizzle-kit push', 'drizzle-kit migrate', 'knex migrate:latest', 'knex migrate:up', 'knex migrate:down', 'knex migrate:rollback',
		'sequelize db:migrate', 'sequelize-cli db:migrate', 'typeorm migration:run', 'typeorm migration:revert', 'typeorm schema:sync', 'typeorm schema:drop', 'supabase db push', 'supabase db reset',
		'alembic upgrade', 'alembic downgrade', 'flask db upgrade', 'flask db downgrade', 'manage.py migrate', 'django-admin migrate',
		'rails db:migrate', 'rails db:rollback', 'rails db:reset', 'rails db:drop', 'rails db:schema:load', 'rake db:migrate', 'rake db:rollback', 'rake db:reset', 'rake db:drop', 'rake db:schema:load',
		'artisan migrate', 'mix ecto.migrate', 'mix ecto.rollback', 'mix ecto.drop', 'diesel migration run', 'diesel migration revert', 'sqlx migrate run', 'sqlx migrate revert',
		'dotnet ef database', 'dotnet-ef database', 'flyway migrate', 'flyway clean', 'flyway undo', 'liquibase update', 'liquibase rollback', 'liquibase drop-all',
		'dbmate up', 'dbmate migrate', 'dbmate rollback', 'dbmate drop', 'goose up', 'goose down', 'atlas migrate apply', 'atlas schema apply', 'migrate up', 'migrate down', 'migrate drop', 'migrate force',
	]],
];

/** The same by program, as words. */
const FORBIDDEN_BY_PROGRAM = new Map<string, { readonly rule: PolicyRuleId; readonly words: readonly string[] }[]>();
for (const [rule, commands] of FORBIDDEN_COMMANDS) {
	for (const command of commands) {
		const [program, ...words] = command.split(' ');
		FORBIDDEN_BY_PROGRAM.set(program, [...FORBIDDEN_BY_PROGRAM.get(program) ?? [], { rule, words }]);
	}
}

/** Programs that take a list of things to do, so that the dangerous one can come after others. */
const TASK_LISTS = new Set(['mvn', 'mvnw', 'gradle', 'gradlew', 'rake', 'rails']);

/** What `kubectl` may still do: look. */
const KUBECTL_READS = ['get', 'describe', 'logs', 'explain', 'version', 'diff', 'top', 'api-resources', 'cluster-info'];

/** Programs that run the command in their arguments. */
const WRAPPERS = new Set([
	'env', 'command', 'builtin', 'exec', 'nohup', 'nice', 'ionice', 'timeout', 'gtimeout', 'time', 'stdbuf', 'setsid', 'caffeinate', 'watch', 'xargs', 'parallel', 'concurrently', 'arch', 'script', 'ssh',
	'busybox', 'npx', 'bunx', 'pnpx', 'uvx', 'pipx', 'corepack', 'python', 'python3', 'php', 'ruby', 'node',
]);
/** Any other program does the same after one of these words. */
const WRAPPER_WORDS = new Set(['exec', 'dlx', 'x', 'run', 'tool', '--', '-exec', '-execdir', '-ok', '-okdir']);
/** Wrappers that take a whole command as one argument. */
const TEXT_WRAPPERS = new Set(['ssh', 'watch', 'parallel', 'concurrently', 'env']);

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish']);
/** Programs that do not open the files they are given, or that say nothing about what is in them. */
const NAMES_ONLY = new Set(['echo', 'printf', 'ls', 'test', '[', '[[']);
/** Programs whose first argument is a pattern or a script, not a file. */
const PATTERN_FIRST = new Set(['grep', 'egrep', 'fgrep', 'rg', 'ag', 'sed', 'awk', 'gawk', 'jq', 'yq']);
const INTERPRETERS = new Set(['node', 'deno', 'bun', 'python', 'python3', 'ruby', 'perl', 'php']);

/** Programs that run a script of the project by its name. */
const SCRIPT_RUNNERS = new Set(['npm', 'pnpm', 'yarn', 'bun', 'composer']);
/** The same, for several at once. */
const TARGET_RUNNERS = new Set(['make', 'gmake', 'just', 'task', 'rake']);
/** What the name of a script says about it: `deploy:prod` and `db:migrate`, but not `test:deploy`. */
const SCRIPT_NAMES: readonly (readonly [PolicyRuleId, RegExp])[] = [
	['infrastructure', /^(?!test|lint|check)(?:.*[:._-])?deploy(?:[:._-].*)?$/i],
	['publish', /^(?!test|lint|check)(?:.*[:._-])?publish(?:[:._-].*)?$/i],
	['remote_migration', /^(?!test|lint|check)(?:.*[:._-])?migrate(?:[:._-].*)?$/i],
];
/** `deploy.sh`, but not `deploy.test.js`. */
const DEPLOY_PROGRAM = /^(?:.*[._-])?deploy(?:\.\w+)?$/i;

const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[?::1\]?|host\.docker\.internal)(?::\d+)?$/i;

/** Where a command runs. */
export interface IRuleContext {
	readonly cwd: string;
	readonly defaultBranch: string;
	/** The engine's data folder. */
	readonly engineFolder: string;
	/** The folder in it where agents work. */
	readonly worktreesFolder: string;
}

/** The rule that forbids a shell command, if any. */
export function findCommandRule(text: string, context: IRuleContext): PolicyRuleId | undefined {
	return findRule(text, context, 0);
}

/** The rule that forbids reading or writing a file, if any. */
export function findFileRule(path: string, context: IRuleContext): PolicyRuleId | undefined {
	const expanded = resolve(context.cwd, expandHome(path));
	if (isSecretFile(expanded)) {
		return 'secret_files';
	}
	return isInside(expanded, context.engineFolder) && !isInside(expanded, context.worktreesFolder) ? 'engine_files' : undefined;
}

/** As the shell does it: `~` and `~me` only at the start, `$HOME` anywhere, as in `../../../$HOME`. */
function expandHome(path: string): string {
	const [tilde] = /^~[^/]*/.exec(path) ?? [''];
	return (tilde === '~' || tilde === `~${os.userInfo().username}` ? os.homedir() + path.slice(tilde.length) : path)
		.replace(/\$(?:HOME\b|\{HOME\})/g, () => os.homedir());
}

/** macOS does not tell `~/.YORU` from `~/.yoru`. */
function isInside(path: string, folder: string): boolean {
	return `${path}/`.toLowerCase().startsWith(`${folder}/`.toLowerCase());
}

/**
 * The same rules as patterns, for the settings of an agent that compares commands with patterns. `*`
 * stands for any text. They find the usual ways to write a command; {@link findCommandRule} finds more.
 */
export function commandPatterns(defaultBranch: string): { readonly rule: PolicyRuleId; readonly pattern: string }[] {
	const patterns: { rule: PolicyRuleId; pattern: string }[] = [];
	const add = (rule: PolicyRuleId, ...list: string[]) => patterns.push(...list.map(pattern => ({ rule, pattern })));
	add('recursive_delete', 'rm -r*', 'rm -R*', 'rm -fr*', 'rm -fR*', 'rm * -r*', 'rm * -R*', 'rm * -fr*', 'rm --recursive*', 'rm * --recursive*', 'find * -delete*', 'git clean -f*', 'git clean -df*', 'git clean -xf*', 'git clean -xdf*');
	add('force_push', 'git push -f*', 'git push * -f*', 'git push --force*', 'git push * --force*', 'git push --mirror*', 'git push * +*', 'git push --delete*', 'git push * --delete*', 'git push * :*');
	add('push_default_branch', 'git push', `git push ${defaultBranch}`, `git push * ${defaultBranch}`, `git push *:${defaultBranch}`, `git push *:refs/heads/${defaultBranch}`, 'git push --all*', 'git push * --all*');
	for (const [rule, commands] of FORBIDDEN_COMMANDS) { // migrations too: a pattern cannot tell a local database from another one
		add(rule, ...commands, ...commands.map(command => `${command} *`));
	}
	return patterns;
}

const MAX_DEPTH = 10;

function findRule(text: string, context: IRuleContext, depth: number): PolicyRuleId | undefined {
	let commands: IShellCommand[];
	try {
		if (depth > MAX_DEPTH) {
			return 'unreadable';
		}
		commands = readShellCommands(text);
	} catch {
		return 'unreadable';
	}
	for (const command of commands) {
		const rule = findInCommand(command, context, depth);
		if (rule) {
			return rule;
		}
	}
	return undefined;
}

function findInCommand(command: IShellCommand, context: IRuleContext, depth: number): PolicyRuleId | undefined {
	const { words, assignments, files, input } = command;
	for (const file of files) {
		const rule = findFileInWord(file, context);
		if (rule) {
			return rule;
		}
	}
	for (const assignment of assignments) {
		const rule = findFileInWord(assignment, context);
		if (rule) {
			return rule;
		}
	}
	if (!words.length) {
		return undefined;
	}
	const program = programName(words[0]);
	const args = words.slice(1);
	if (program === 'command' && /^-[vV]$/.test(args[0])) {
		return undefined; // only asks whether a program exists
	}
	if (DEPLOY_PROGRAM.test(program)) {
		return 'infrastructure';
	}
	return findInProgram(program, args, assignments, context)
		?? findInScript(program, args, input, context, depth)
		?? findInWrapped(program, args, command, context, depth)
		?? findFileInArguments(program, args, context);
}

/** What a shell is told to run. */
function findInScript(program: string, args: readonly string[], input: string, context: IRuleContext, depth: number): PolicyRuleId | undefined {
	if (program === 'eval') {
		return findRule(args.join(' '), context, depth + 1);
	}
	if (program === 'trap') {
		return findRule(args.find(arg => !arg.startsWith('-')) ?? '', context, depth + 1);
	}
	if (!SHELLS.has(program)) {
		return undefined;
	}
	const option = args.findIndex(arg => /^-[a-z]*c[a-z]*$/i.test(arg));
	return findRule(option === -1 ? input : args.slice(option + 1).find(arg => !arg.startsWith('-')) ?? '', context, depth + 1);
}

/** A command that is an argument of another one, such as `timeout 5 rm -r a`. */
function findInWrapped(program: string, args: readonly string[], command: IShellCommand, context: IRuleContext, depth: number): PolicyRuleId | undefined {
	const start = WRAPPERS.has(program) ? 0 : program === 'git' ? args.length : args.findIndex(arg => WRAPPER_WORDS.has(arg)) + 1 || args.length;
	// Where it starts depends on the options of the program, so try every word.
	let isFirst = true;
	for (let index = start; index < args.length; index++) {
		const inner = programName(args[index]);
		const innerArgs = args.slice(index + 1);
		if (inner === 'rm' && (program === 'xargs' || program === 'parallel' || program === 'find')) {
			return 'recursive_delete'; // of everything that was found
		}
		const rule = findInProgram(inner, innerArgs, [...command.assignments, ...args.slice(0, index)], context)
			?? findInScript(inner, innerArgs, command.input, context, depth)
			?? (TEXT_WRAPPERS.has(program) && /\s/.test(args[index]) ? findRule(args[index], context, depth + 1) : undefined);
		if (rule) {
			return rule;
		}
		if (isFirst && !inner.startsWith('-')) {
			isFirst = false;
			if (DEPLOY_PROGRAM.test(inner)) {
				return 'infrastructure';
			}
		}
	}
	return undefined;
}

function programName(word: string): string {
	return word.slice(word.lastIndexOf('/') + 1).toLowerCase(); // macOS also finds `RM`
}

/** @param before What stands in front of the program. It can say which database is meant. */
function findInProgram(program: string, args: readonly string[], before: readonly string[], context: IRuleContext): PolicyRuleId | undefined {
	if (args.length === 1 && /^(?:--help|-h|--version)$/.test(args[0])) {
		return undefined;
	}
	const isAllowed = (rule: PolicyRuleId) => rule === 'publish' ? args.includes('--dry-run') : rule === 'remote_migration' && isLocalDatabase([...before, ...args]);
	for (const { rule, words } of FORBIDDEN_BY_PROGRAM.get(program) ?? []) {
		if (startsWithWords(args, words, TASK_LISTS.has(program)) && !isAllowed(rule)) {
			return rule;
		}
	}
	switch (program) {
		case 'git':
			return findInGit(args, context.defaultBranch);
		case 'rm':
			return hasOption(args, 'rR', '--recursive') ? 'recursive_delete' : undefined;
		case 'find':
			return args.includes('-delete') ? 'recursive_delete' : undefined;
		case 'rsync':
			return args.some(arg => arg.startsWith('--del')) ? 'recursive_delete' : undefined;
		case 'kubectl':
			return KUBECTL_READS.some(verb => startsWithWords(args, [verb])) ? undefined : 'infrastructure';
		case 'vercel': // without a command it deploys
			return args.every(arg => arg.startsWith('-')) ? 'infrastructure' : undefined;
		case 'gh':
			return args[0] === 'api' && args.some(arg => /\/merges?$|mergePullRequest|enablePullRequestAutoMerge/.test(arg)) ? 'merge' : undefined;
	}
	for (const script of scriptNames(program, args)) {
		const rule = SCRIPT_NAMES.find(([, name]) => name.test(script))?.[0];
		if (rule && !isAllowed(rule)) {
			return rule;
		}
	}
	return undefined;
}

/** The scripts of the project that a command runs. */
function scriptNames(program: string, args: readonly string[]): readonly string[] {
	if (TARGET_RUNNERS.has(program)) {
		return args.filter(arg => !arg.startsWith('-'));
	}
	if (!SCRIPT_RUNNERS.has(program)) {
		return [];
	}
	const run = args.findIndex(arg => arg === 'run' || arg === 'run-script');
	if (run === -1 && program === 'pnpm' && args.includes('deploy')) {
		return []; // its own command, which only copies files
	}
	// An option can have its value in the next word, so without `run` there are two candidates.
	const rest = args.slice(run + 1);
	return [rest.find(arg => !arg.startsWith('-')), rest.find((arg, index) => !arg.startsWith('-') && !rest[index - 1]?.startsWith('-'))].filter(arg => arg !== undefined);
}

/** @param anywhere Other words may stand in between, not only options and their values. */
function startsWithWords(args: readonly string[], words: readonly string[], anywhere = false): boolean {
	let found = 0;
	for (let index = 0; index < args.length && found < words.length; index++) {
		const arg = args[index];
		const word = words[found];
		if (arg === word || (word === '*' && !arg.startsWith('-'))) {
			found++;
		} else if (!anywhere && !word.startsWith('-') && !arg.startsWith('-') && !args[index - 1]?.startsWith('-')) {
			return false;
		}
	}
	return found === words.length;
}

/** @param letters The short forms, which can stand together: `-rf`. */
function hasOption(args: readonly string[], letters: string, name: string): boolean {
	for (const arg of args) {
		if (arg === '--') {
			return false;
		}
		const isLong = arg.startsWith('--');
		if (isLong ? name.startsWith(arg) : arg.startsWith('-') && [...letters].some(letter => arg.includes(letter))) {
			return true;
		}
	}
	return false;
}

/** Something must say that the database is local, and nothing that it is not. */
function isLocalDatabase(words: readonly string[]): boolean {
	let isLocal = false;
	for (const word of words) {
		const address = /\w:\/\/(?:[^\s/@]*@)?(\[[^\]]*\]|[^\s/:?]*)/.exec(word);
		if (address && !/(?:^|=)(?:sqlite3?|file):/i.test(word)) {
			if (address[1] && !LOCAL_HOST.test(address[1])) {
				return false;
			}
			isLocal = true;
		} else if (/^(?:--?\w[\w-]*=|\w+=)?(?:sqlite3?:|file:)/i.test(word) || LOCAL_HOST.test(word.slice(word.indexOf('=') + 1))) {
			isLocal = true;
		}
	}
	return isLocal;
}

/** Options of git itself that have their value in the next word. */
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix', '--config-env']);
const PUSH_OPTIONS_WITH_VALUE = new Set(['-o', '--push-option', '--receive-pack', '--exec', '--repo']);

function findInGit(words: readonly string[], defaultBranch: string): PolicyRuleId | undefined {
	let index = 0;
	while (words[index]?.startsWith('-')) {
		index += GIT_OPTIONS_WITH_VALUE.has(words[index]) ? 2 : 1;
	}
	const args = words.slice(index + 1);
	switch (words[index]) {
		case 'clean':
			return hasOption(args, 'f', '--force') && !hasOption(args, 'n', '--dry-run') ? 'recursive_delete' : undefined;
		case 'push':
			return findInPush(args, defaultBranch);
	}
	return undefined;
}

/** Git also takes the start of an option's name. */
const FORCE_OPTIONS = ['--force', '--force-with-lease', '--force-if-includes', '--mirror', '--delete', '--prune'];
const ALL_OPTIONS = ['--all', '--branches'];

function findInPush(args: readonly string[], defaultBranch: string): PolicyRuleId | undefined {
	const names: string[] = [];
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (!arg.startsWith('-')) {
			names.push(arg);
		} else if (PUSH_OPTIONS_WITH_VALUE.has(arg)) {
			index++;
		} else if (arg.startsWith('--') ? FORCE_OPTIONS.some(option => option.startsWith(arg.split('=')[0])) : /[fd]/.test(arg)) {
			return 'force_push';
		} else if (ALL_OPTIONS.some(option => option.startsWith(arg))) {
			return 'push_default_branch';
		}
	}
	const refs = names.slice(1); // after the remote
	if (!refs.length) {
		return 'push_default_branch'; // which branch it is depends on settings that are not in the command
	}
	for (const ref of refs) {
		if (ref.startsWith('+') || ref.startsWith(':')) {
			return 'force_push';
		}
		const target = ref.slice(ref.lastIndexOf(':') + 1);
		if (/[*$`]/.test(target) || target === 'HEAD' || target === '@' || isSameBranch(target, defaultBranch)) {
			return 'push_default_branch';
		}
	}
	return undefined;
}

/** Also `refs/heads/main` and `heads/main`. Upper and lower case count as the same, as on macOS. */
export function isSameBranch(name: string, branch: string): boolean {
	return name.replace(/^(?:refs\/)?heads\//, '').toLowerCase() === branch.toLowerCase();
}

function findFileInArguments(program: string, args: readonly string[], context: IRuleContext): PolicyRuleId | undefined {
	if (NAMES_ONLY.has(program)) {
		return undefined;
	}
	if (program === 'git' && (args.includes('commit') || args.includes('tag') || args.includes('check-ignore'))) {
		return undefined; // the words are a message; what gets committed is checked before the push
	}
	let isPattern = PATTERN_FIRST.has(program);
	for (const arg of args) {
		if (isPattern && !arg.startsWith('-')) {
			isPattern = false;
			continue;
		}
		const rule = findFileInWord(arg, context) ?? (INTERPRETERS.has(program) ? findFileInCode(arg, context) : undefined);
		if (rule) {
			return rule;
		}
	}
	return undefined;
}

/** `.env`, and also `--env-file=.env`, `@.env`, `HEAD:.env` and `.env*`. */
function findFileInWord(word: string, context: IRuleContext): PolicyRuleId | undefined {
	if (word.includes('\n')) {
		return undefined;
	}
	word = expandHome(word);
	const parts = /\s/.test(word) ? [word] : [word, ...word.split(/[=:@,*?{}[\]]+/)];
	for (const part of parts) {
		const rule = part && findFileRule(part, context);
		if (rule) {
			return rule;
		}
	}
	return undefined;
}

/** The texts in a small program, such as `python3 -c "open('.env')"`. */
function findFileInCode(code: string, context: IRuleContext): PolicyRuleId | undefined {
	for (const [, text] of code.matchAll(/['"`]([^'"`\n]+)['"`]/g)) {
		const rule = findFileRule(text, context);
		if (rule) {
			return rule;
		}
	}
	return undefined;
}
