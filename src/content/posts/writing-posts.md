---
title: Writing a post
description: How to add a post, what the fields in the front matter mean, and how drafts work while a post is still being written.
published: 2026-12-04
---

Add a Markdown file to `src/content/posts/`. Its file name becomes the URL, so
`writing-posts.md` is published at `/posts/writing-posts/`.

## Front matter

The title and description are required. The description is used for search results and
cards, so keep it between 50 and 160 characters. Set `draft: true` to keep a post off the live
site while it's being written.

Use plain bullets rather than task lists: Markdown checkboxes render without labels.
