# Bundled reaction catalog

English emoji names, tags, groups and Unicode sequences are derived from the
MIT-licensed [Emojibase Data package](https://emojibase.dev/docs/datasets/),
pinned at `emojibase-data@18.0.0`. Emojibase localizes these names with
Unicode Common Locale Data Repository (CLDR) data. See the accompanying MIT
notice and [Unicode data terms](https://www.unicode.org/license.txt).

Regenerate by running `npm pack emojibase-data@18.0.0`, extracting
`package/en/compact.json`, and invoking
`python scripts/generate-emoji-catalog.py package/en/compact.json` in the
repository. The browser loads built-in catalog chunks only when needed and
uses the platform emoji font. No runtime CDN or custom emoji artwork is used.
