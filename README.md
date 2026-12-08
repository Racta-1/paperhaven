# PaperHaven

A free, open-source personal research library. Collect papers, organize them into projects, bookmark and tag them, and (coming soon) read, highlight and take notes on them.

**Use it in your browser:** https://racta-1.github.io/paperhaven/

Everything you add is stored privately on your own computer, inside your browser. Nothing is uploaded to a server and there is no account.

## What it does today

- **Projects** to group papers (a paper can be in several projects)
- **Add papers** by pasting a DOI, a doi.org or publisher link (IEEE, Springer, Elsevier, Nature, ACM and most journals), or an arXiv link. Title, authors, year and journal fill in automatically.
- **Upload PDFs** you already have (drag and drop several at once)
- **Bookmarks, tags, search** and sorting

Paper details come from the free [Crossref](https://www.crossref.org/) and [DataCite](https://datacite.org/) APIs. No API keys are needed.

## Roadmap

1. ✅ Library: projects, adding papers, bookmarks and tags
2. Search across arXiv, Semantic Scholar, OpenAlex, PubMed and Crossref, with open-access PDF download
3. Built-in PDF reader with highlights, comments and notes per paper
4. Desktop app for Windows, Mac and Linux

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

Built with React, TypeScript, Vite and Dexie (IndexedDB).

## License

MIT
