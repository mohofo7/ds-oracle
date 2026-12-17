# Your own guidelines

Add `*.md` files to this folder. Split each file into sections with `##` and `###` headings; every section becomes one
searchable chunk of about 80 to 180 words. Write rules as short, concrete statements ("Confirm before deleting data").

Then run `pnpm ingest` (or `pnpm ingest --guidelines-only`) to rebuild `data/guidelines/custom/`. This README is skipped.
Repo guidelines are always used by the app, after pasted guidelines and before the built-in rules.
