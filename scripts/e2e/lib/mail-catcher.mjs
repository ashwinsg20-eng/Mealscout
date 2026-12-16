// A tiny local SMTP server for tests: accepts every message and keeps it in memory. Nothing leaves this computer.
import net from 'node:net';

const decode = (raw) => {
  // each MIME part: undo quoted-printable / base64 so links can be read
  const out = [];
  for (const part of raw.split(/\r\n--[^\r\n]+/)) {
    const i = part.indexOf('\r\n\r\n');
    if (i < 0) continue;
    const head = part.slice(0, i);
    const body = part.slice(i + 4);
    if (/encoding: *base64/i.test(head)) out.push(Buffer.from(body, 'base64').toString('utf8'));
    else if (/encoding: *quoted-printable/i.test(head)) out.push(Buffer.from(body.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8'));
    else out.push(body);
  }
  return out.join('\n');
};

export async function mailCatcher() {
  const inbox = [];
  const state = { refuse: false };
  const sockets = new Set();
  const server = net.createServer((s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
    s.on('error', () => {});
    let buf = '';
    let data = false;
    let to = [];
    const say = (l) => s.write(`${l}\r\n`);
    say(state.refuse ? '421 not now' : '220 mail-catcher');
    s.on('data', (d) => {
      buf += d.toString('latin1');
      for (;;) {
        if (data) {
          const end = buf.indexOf('\r\n.\r\n');
          if (end < 0) return;
          const raw = buf.slice(0, end);
          buf = buf.slice(end + 5);
          data = false;
          inbox.push({ to, at: Date.now(), subject: raw.match(/^Subject: (.*)$/m)?.[1].trim(), text: decode(raw) });
          to = [];
          say('250 kept');
          continue;
        }
        const nl = buf.indexOf('\r\n');
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        if (/^EHLO|^HELO/i.test(line)) say('250 mail-catcher');
        else if (/^RCPT TO:/i.test(line)) (to.push(line.match(/<(.*)>/)[1]), say('250 ok'));
        else if (/^DATA/i.test(line)) ((data = true), say('354 go'));
        else if (/^QUIT/i.test(line)) (say('221 bye'), s.end());
        else say('250 ok');
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    inbox, state, port: server.address().port,
    /** The newest message to this address that came after the first `after` messages. */
    async next(to, after, ms = 10000) {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
        const m = inbox.slice(after).reverse().find((x) => x.to.includes(to));
        if (m) return m;
      }
      return null;
    },
    close: () => (sockets.forEach((s) => s.destroy()), server.close()),
  };
}
export const linkIn = (mail, page) => mail?.text.match(new RegExp(`https?://[^\\s"<]+/${page}\\?token=[\\w-]+`))?.[0];
