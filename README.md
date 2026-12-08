# PaperHaven

A free, open-source personal research library. Collect papers, organize them into projects, bookmark and tag them, then read, highlight and take notes on them.

**Use it in your browser:** https://racta-1.github.io/paperhaven/

Everything you add is stored privately on your own computer, inside your browser. Nothing is uploaded to a server and there is no account.

## What it does today

- **Projects** to group papers (a paper can be in several projects)
- **Add papers** by pasting a DOI, a doi.org or publisher link (IEEE, Springer, Elsevier, Nature, ACM and most journals), or an arXiv link. Title, authors, year and journal fill in automatically.
- **Upload PDFs** you already have (drag and drop several at once)
- **Bookmarks, tags, search** and sorting
- **Find papers** across OpenAlex, Crossref, arXiv and PubMed at once, with duplicates merged. Filter by year or free PDFs, sort by newest or most cited, and add results to a project in one click.
- **Free PDFs**: arXiv PDFs download straight into your library. For other free PDFs the publisher usually blocks automatic downloads in the browser, so the PDF opens in a new tab: save it and drag it onto the paper.

Paper details and search results come from the free [OpenAlex](https://openalex.org/), [Crossref](https://www.crossref.org/), [DataCite](https://datacite.org/) (arXiv) and [Europe PMC](https://europepmc.org/) (PubMed) APIs. No API keys are needed. OpenAlex gives each network a small free daily allowance without a key; if it runs out, the other sources keep working.

- **Read and highlight**: a built-in PDF reader with four highlight colors, comments on highlights, zoom and page jumping. Double-click a paper (or press *Read & highlight*) to open it.
- **Notes per paper** that save automatically, with one-click quotes from your highlights, and **Export** to Markdown.

## Roadmap

1. ✅ Library: projects, adding papers, bookmarks and tags
2. ✅ Search across OpenAlex, Crossref, arXiv and PubMed, with open-access PDF download
3. ✅ Built-in PDF reader with highlights, comments and notes per paper
4. Desktop app for Windows, Mac and Linux (also adds Semantic Scholar search and one-click download of every free PDF, which browsers block)

## Good to know

- Your library lives in this browser on this computer. Clearing site data for this page deletes it. Backup and export are planned.
- Different browsers or computers have separate libraries until sync or the desktop app arrives.

## For developers

```bash
npm install
npm run dev     # start locally
npm test        # run tests
npm run build   # production build in dist/
```

Built with React, TypeScript, Vite, Dexie (IndexedDB) and pdf.js.

## License

MIT
