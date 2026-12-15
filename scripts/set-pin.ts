// Sets the 6 digit PIN for the site.
//
//   npm run set-pin          the live site (saves a Cloudflare secret named PIN_HASH)
//   npm run set-pin local    the practice copy on this computer (writes .dev.vars)
//
// Only a salted hash of the PIN is stored. The PIN itself is never written anywhere.

import { writeFileSync } from 'node:fs';
import { hashPin, isSixDigits } from '../shared/pin.ts';
import { wrangler } from './wrangler.ts';

function ask(question: string): Promise<string> {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    stdout.write(question);
    if (!stdin.isTTY) {
      let text = '';
      stdin.setEncoding('utf8');
      stdin.on('data', (chunk) => (text += chunk));
      stdin.on('end', () => resolve(text.trim().split(/\s+/)[0] ?? ''));
      return;
    }
    // Hide the digits while typing.
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let typed = '';
    const onKey = (key: string) => {
      if (key === '\r' || key === '\n') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off('data', onKey);
        stdout.write('\n');
        resolve(typed);
      } else if (key === '\u0003') {
        stdout.write('\n');
        process.exit(1);
      } else if (key === '\u007f' || key === '\b') {
        typed = typed.slice(0, -1);
      } else {
        typed += key;
      }
    };
    stdin.on('data', onKey);
  });
}

const local = process.argv[2] === 'local';
const pin = await ask('New 6 digit PIN: ');
if (!isSixDigits(pin)) {
  console.error('The PIN must be exactly 6 digits.');
  process.exit(1);
}
if (process.stdin.isTTY) {
  const again = await ask('Type it once more: ');
  if (again !== pin) {
    console.error('Those two did not match. Nothing was changed.');
    process.exit(1);
  }
}

const hash = await hashPin(pin);
if (local) {
  writeFileSync('.dev.vars', `PIN_HASH="${hash}"\n`);
  console.log('Saved to .dev.vars for the practice copy on this computer.');
} else {
  wrangler(['secret', 'put', 'PIN_HASH'], { input: hash });
  console.log('The PIN is set on the live site. Devices that are already in stay in.');
}
