# PaperHaven

A free, open-source personal research library. Collect papers, organize them into projects, bookmark and tag them, then read, highlight and take notes on them.

**Use it in your browser:** https://racta-1.github.io/paperhaven/

**Or install the desktop app** for Windows, Mac or Linux from the [latest release](https://github.com/Racta-1/paperhaven/releases/latest).

Everything you add is stored privately on your own computer. Nothing is uploaded to a server and there is no account.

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
4. ✅ Desktop app for Windows, Mac and Linux, with Semantic Scholar search and one-click download of free PDFs from any publisher

## Desktop app

The desktop app is the same PaperHaven in its own window, plus two things browsers block:

- **One-click PDF downloads** from almost any publisher with a free PDF, not just arXiv
- **Semantic Scholar** as a fifth search source

### Installing

Download the file for your computer from the [latest release](https://github.com/Racta-1/paperhaven/releases/latest):

| Computer | File |
|---|---|
| Windows | `PaperHaven_x.y.z_x64-setup.exe` (or the `.msi`) |
| Mac with Apple silicon (M1 and newer) | `PaperHaven_x.y.z_aarch64.dmg` |
| Mac with Intel | `PaperHaven_x.y.z_x64.dmg` |
| Linux | `.AppImage`, `.deb` or `.rpm` |

The app isn't code-signed yet, so the first launch shows a warning:

- **Windows**: on "Windows protected your PC", click **More info**, then **Run anyway**.
- **Mac**: open the `.dmg` and drag PaperHaven to Applications. If macOS says the app "is damaged" or "can't be opened", open Terminal and run `xattr -cr /Applications/PaperHaven.app`, then open it again.

The desktop app keeps its own library, separate from the one in your browser.

### Publishing a new release

1. Change the version number in `package.json` and `src-tauri/tauri.conf.json` (for example `0.2.0`).
2. On GitHub, open **Actions → Desktop app → Run workflow**.

About 15 minutes later the installers appear on the Releases page.

## Good to know

- Your library lives in this browser on this computer. Clearing site data for this page deletes it.
- Different browsers, computers and the desktop app each have their own library.
- **Backup**: use **Save backup** at the bottom of the sidebar to save your whole library (papers, projects, PDFs, highlights and notes) to one file. **Restore** adds a backup to any library, in any browser or the desktop app, without changing papers you already have. This is also how you move your library to another computer.

## For developers

```bash
npm install
npm run dev     # start locally
npm test        # run tests
npm run build   # production build in dist/

npm run desktop:dev     # run the desktop app (needs Rust and the Tauri prerequisites)
npm run desktop:build   # build desktop installers for this computer
```

Built with React, TypeScript, Vite, Dexie (IndexedDB) and pdf.js. The desktop app uses [Tauri](https://tauri.app/).

## License

MIT
