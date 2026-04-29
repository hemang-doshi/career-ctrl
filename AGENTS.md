<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Agent Instructions

-Always use graphify to analyse the codebase, then you can go into individual file reads as necessary.

-Before starting each coding/implementation run, read `CURRENT_CODE.md` and `DIFF_CHANGES.md` for context.

-Always use context7 to verify latest syntax and documentation before implementing code.

-At the end of each coding run always update the 2 files `CURRENT_CODE.md` and `DIFF_CHANGES.md` as the current code snapshot, and changes in this diff since the last commit.

-At the end of each coding run always give instructions on how to build and run all aspects of the app, with all the respective commands and permissions required