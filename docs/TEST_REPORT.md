# Acceptance report

Verified with Node 24.23.0 and headless Microsoft Edge on Windows. The commands below ran on a local copy of the network-share checkout.

| Command | Observed result |
|---|---|
| `node --test tests/contracts.test.mjs` | Six tests passed, including manifest/path validation, canonical code encoding, AES-GCM round-trip, rejection of wrong keys and tampering, idempotency, version updates, save and image validation. |
| `node tools/build.mjs demo` | Built and audited the seven-phase synthetic demo. |
| `node tools/build.mjs production` | Built and audited the locked launch candidate. |
| `node tools/build.mjs audit` | Production candidate passed the artifact allowlist and manifest audit. |
| `node tests/browser.mjs` | Passed on the Pages-style subpath at six widths from 320 to 1920 px. Verified no initial bundle fetch, malformed and bad code behaviour, final-first and duplicate redemption, all seven chapters, six insignia, wardrobe, reload, reduced motion, rejection of an invalid save, confirmed reset and validated import back to seven chapters. No unexpected origin or uncaught browser exception was observed. |

The browser suite captures desktop, mobile and finale artwork in the ignored review folder. Desktop, mobile and the return reveal were reviewed visually. The app preserves a damaged stored save until explicit reset, and app writes are atomic per browser tab. Concurrent edits in different tabs use the last committed save.

The automated suite does not cover every case in the specification. Remaining release checks include manual keyboard and zoom review, independent accessibility and contrast review, usability review with a participant, bandwidth-throttled measurements, actual approved production artwork, Pages HTTPS and eligible/ineligible Moodle test roles. No release has been performed.


The locked production artifact totalled 64,198 uncompressed bytes. An unexpected JSON file deliberately added to dist failed the audit. After removing the test file the audit passed again.
