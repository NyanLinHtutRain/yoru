/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const MASK = '[secret]';

/** Secrets that can be recognised by themselves. The whole match is replaced. */
const KNOWN_FORMATS: readonly RegExp[] = [
	/-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[^]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g,
	/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g, // GitHub
	/\bgl(?:pat|dt|rt|cbt|ptt|soat)-[\w-]{20,}/g, // GitLab
	/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, // AWS
	/\bAIza[\w-]{35}/g, // Google
	/\bya29\.[\w-]{20,}/g,
	/\bGOCSPX-[\w-]{20,}/g,
	/\bsk-[A-Za-z0-9][\w-]{19,}/g, // Anthropic, OpenAI, OpenRouter
	/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/g, // Stripe
	/\bwhsec_[A-Za-z0-9+/=]{20,}/g,
	/\bxox[a-z]-[A-Za-z0-9-]{10,}/g, // Slack
	/\bhooks\.slack\.com\/(?:services|workflows)\/[\w/-]{20,}/g,
	/\bnpm_[A-Za-z0-9]{30,}/g,
	/\bpypi-[\w-]{30,}/g,
	/\bhf_[A-Za-z0-9]{30,}/g, // Hugging Face
	/\bSG\.[\w-]{16,}\.[\w-]{16,}/g, // SendGrid
	/\bdo[opr]_v1_[a-f0-9]{40,}/g, // DigitalOcean
	/\bsbp_[a-f0-9]{32,}/g, // Supabase
	/\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]*/g, // JSON web tokens
];

/** Secrets that only what stands in front of them gives away. That part, the first group, stays. */
const AFTER_NAME: readonly RegExp[] = [
	/(\w:\/\/[^\s/:@"'`]*:)[^\s/@"'`]+(?=@)/g, // the password in an address
	/(\bauthorization["']?\s*[:=]\s*["']?(?:bearer|basic|token)\s+)[\w.~+/=-]{8,}/gi,
	// NAME=value as in an .env file, in capitals so that it does not hit program code
	/(\b(?:[A-Z0-9]+_)*(?:SECRET|TOKEN|PASSWORD|PASSWD|PASSPHRASE|CREDENTIALS?|API_?KEY|ACCESS_KEY|PRIVATE_KEY|SECRET_KEY|ENCRYPTION_KEY)(?:_[A-Z0-9]+)*\\?["']?[ \t]*[=:][ \t]*\\?["']?)(?!\$|\[secret\])[^\s"'`\\,;]{6,}/g,
	/(\baws_secret_access_key\s*=\s*)[A-Za-z0-9/+=]{30,}/g,
];

/**
 * Replaces the secrets of known formats, for everything that is stored or shown. It cannot know every
 * secret: one without a known form or name stays.
 */
export function maskSecrets(text: string): string {
	for (const format of KNOWN_FORMATS) {
		text = text.replace(format, MASK);
	}
	for (const format of AFTER_NAME) {
		text = text.replace(format, `$1${MASK}`);
	}
	return text;
}

/** The same for every text in an object. */
export function maskSecretsIn<T>(value: T): T {
	if (typeof value === 'string') {
		return maskSecrets(value) as T;
	}
	if (Array.isArray(value)) {
		return value.map(maskSecretsIn) as T;
	}
	if (typeof value === 'object' && value !== null) {
		return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, maskSecretsIn(entry)])) as T;
	}
	return value;
}
