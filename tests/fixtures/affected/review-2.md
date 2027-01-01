## Dependents
- [5886e9ae1a] broken - `src/messages/mark-as-read.js:4` rejects any id that is not version 4, so every beta id throws `bad id`
- [930f06ad7c] holds - `src/vendors/alpha.js:3` still makes its own v4 id, the store is unchanged, and the alpha test passes
- [269690434b] holds - `src/admin/export.js:1` copies `messageId` and `text` through, with no version check
- [bb0714b7c8] holds - `src/messages/store.js:2` keys a Map by any string (see the overwrite finding below)
- [7ae45ad102] holds - `package.json:7` already has `uuid` ^13.0.2, and the installed 13.0.2 exports `v5`
- [5c1ae71f92] holds - `src/admin/audit.js:1` copies `messageId` through
- [8a4ec375ab] holds - `src/messages/broken-links.js:1` copies `messageId` through

