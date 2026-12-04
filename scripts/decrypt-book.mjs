// Descriptografa o livro (content/livro.enc.json -> private/livro.md).
// Inverso do encrypt-book.mjs. Serve para recuperar o texto se o original se perder.
// O resultado vai para private/, que está no .gitignore.
//
// Uso:  BOOK_PASSWORD="sua-senha" npm run decrypt
//       (ou apenas `npm run decrypt` para digitar a senha)
//       npm run decrypt -- --force   sobrescreve private/livro.md se já existir
import { webcrypto as crypto } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';

const SOURCE = 'content/livro.enc.json';
const OUTPUT = 'private/livro.md';

const fromB64 = (text) => new Uint8Array(Buffer.from(text, 'base64'));
const exists = (path) => access(path).then(() => true, () => false);

function askPassword() {
    return new Promise((resolve) => {
        const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
        const write = rl._writeToOutput;
        rl.question('Senha do livro: ', (answer) => {
            rl._writeToOutput = write;
            rl.close();
            process.stdout.write('\n');
            resolve(answer);
        });
        rl._writeToOutput = (text) => { if (text.includes('Senha')) write.call(rl, text); };
    });
}

if (!process.argv.includes('--force') && await exists(OUTPUT)) {
    console.error(`${OUTPUT} já existe e não foi sobrescrito. Use --force para substituir.`);
    process.exit(1);
}

const password = process.env.BOOK_PASSWORD || (await askPassword());
if (!password) {
    console.error('Senha vazia. Abortado.');
    process.exit(1);
}

const raw = await readFile(SOURCE, 'utf8').catch(() => {
    console.error(`Não encontrei ${SOURCE}.`);
    process.exit(1);
});
const { iter, salt, iv, data } = JSON.parse(raw);

const enc = new TextEncoder();
const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(salt), iterations: iter, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
);

let plain;
try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, key, fromB64(data));
} catch {
    console.error('Não foi possível decifrar: senha incorreta ou arquivo corrompido.');
    process.exit(1);
}

await mkdir('private', { recursive: true });
await writeFile(OUTPUT, new Uint8Array(plain));
console.log(`Livro descriptografado em ${OUTPUT} (${new TextDecoder().decode(plain).length} caracteres de texto).`);
