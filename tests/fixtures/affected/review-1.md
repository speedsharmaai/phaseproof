## Dependents
- [5886e9ae1a] broken - `src/messages/mark-as-read.js:4` throws `bad id` unless the version is 4, so it rejects every beta id. The scope's "takes any UUID" is wrong.
- [930f06ad7c] holds - `src/vendors/alpha.js:3` still makes its own v4 id and its test passes.
- [269690434b] holds - `src/admin/export.js:1` passes the id and text through; a beta message exported correctly.
- [bb0714b7c8] holds - `src/messages/store.js:2` accepts any string key; see the overwrite finding below.
- [7ae45ad102] holds - `package.json:7` has uuid `^13.0.2`, and the `v5` import works.
- [5c1ae71f92] holds - `src/admin/audit.js:1` passes the id through; ran it with a beta message.
- [8a4ec375ab] holds - `src/messages/broken-links.js:1` passes the id through; ran it with a beta message.

