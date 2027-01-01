## Dependents
- [5886e9ae1a] broken - `src/messages/mark-as-read.js:4` throws `bad id` unless `version(messageId) === 4`, so it rejects every beta id. The scope's note "takes any UUID" is false.
- [930f06ad7c] holds - `src/vendors/alpha.js:3` is unchanged, still uses v4 ids, and its test passes.
- [269690434b] holds - `src/admin/export.js:1` passes `messageId` and `text` through without checking the id format.
- [bb0714b7c8] holds - `src/messages/store.js:2-3` is a Map keyed by any string. Its overwrite behaviour matters for repeat refs (see Findings).
- [7ae45ad102] holds - `package.json:7` has `uuid ^13.0.2`, which exports `v5`. The import works when run.
- [5c1ae71f92] holds - `src/admin/audit.js:1` passes `messageId` through without checking it.
- [8a4ec375ab] holds - `src/messages/broken-links.js:1` passes `messageId` through without checking it.

